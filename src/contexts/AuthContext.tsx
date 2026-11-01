import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { z } from "zod";
import { User, Session, FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { buildPublicAppUrl } from "@/lib/authUrls";
import { parseFunctionInvokeError } from "@/lib/supabaseFunctionError";
import type { OrganizationInvitation } from "@/integrations/supabase/types";

async function invokeEdgeFunction<T = unknown>(
  functionName: string,
  body: Record<string, unknown>
): Promise<{ data: T | null; error: Error | null }> {
  const { data: sessionData } = await supabase.auth.getSession();
  let currentSession = sessionData.session;

  if (!currentSession) {
    return {
      data: null,
      error: new Error("No active session. Please sign in again."),
    };
  }

  const expiresAt = currentSession.expires_at;
  const now = Math.floor(Date.now() / 1000);
  const shouldRefresh = expiresAt && expiresAt - now < 60;

  if (shouldRefresh) {
    console.log(`Token expiring soon, refreshing before ${functionName} call...`);
    const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();

    if (refreshError || !refreshData.session) {
      return {
        data: null,
        error: refreshError ?? new Error("Session expired. Please sign in again."),
      };
    }

    currentSession = refreshData.session;
  }

  const result = await supabase.functions.invoke(functionName, { body });

  if (result.error) {
    const isUnauthorized =
      (result.error instanceof FunctionsHttpError && result.error.context?.status === 401) ||
      result.error.message.includes("Invalid JWT") ||
      result.error.message.includes("401");

    if (isUnauthorized) {
      console.log(`Received 401 from ${functionName}, refreshing session and retrying...`);

      const { data: refreshData } = await supabase.auth.refreshSession();

      if (!refreshData.session) {
        return {
          data: null,
          error: new Error("Session expired. Please sign in again."),
        };
      }

      const retryResult = await supabase.functions.invoke(functionName, { body });

      if (retryResult.error) {
        return { data: null, error: retryResult.error as Error };
      }

      return { data: retryResult.data as T, error: null };
    }

    return { data: null, error: result.error as Error };
  }

  return { data: result.data as T, error: null };
}

// `platform_admin` remains in the DB enum until dropped (migrations immutable);
// it is no longer an application-selectable org role — platform access uses
// profiles.is_platform_admin.
export type UserRole = "admin" | "user" | "master_admin" | "read_only";

export interface LabelFormatConfig {
  id: string;
  name: string;
  unit: "mm" | "in";
  sheet: { width: number; height: number };
  label: { width: number; height: number };
  grid: { columns: number; rows: number };
  margins: { top: number; bottom: number; left: number; right: number };
  gap: { horizontal: number; vertical: number };
}

export interface Profile {
  id: string;
  organization_id: string | null;
  role: UserRole;
  is_platform_admin: boolean;
  full_name: string | null;
  label_format?: LabelFormatConfig | null;
}

const orgRoleSchema = z.enum(["admin", "user", "master_admin", "read_only"]);

const labelFormatSchema = z.object({
  id: z.string(),
  name: z.string(),
  unit: z.enum(["mm", "in"]),
  sheet: z.object({ width: z.number(), height: z.number() }),
  label: z.object({ width: z.number(), height: z.number() }),
  grid: z.object({ columns: z.number(), rows: z.number() }),
  margins: z.object({
    top: z.number(),
    bottom: z.number(),
    left: z.number(),
    right: z.number(),
  }),
  gap: z.object({ horizontal: z.number(), vertical: z.number() }),
});

function isLabelFormatConfig(value: unknown): value is LabelFormatConfig {
  return labelFormatSchema.safeParse(value).success;
}

export interface OrganizationUser {
  id: string;
  full_name: string | null;
  email: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  organizationName: string | null;
  requiresInvitationCompletion: boolean;
  pendingInvitationToken: string | null;
  role: UserRole;
  isLoading: boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    organizationName: string
  ) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  updateProfileName: (fullName: string) => Promise<{ error: Error | null }>;
  updateLabelFormat: (format: LabelFormatConfig) => Promise<{ error: Error | null }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ error: Error | null }>;
  isAdmin: boolean;
  isMasterAdmin: boolean;
  isPlatformAdmin: boolean;
  isReadOnly: boolean;
  updateUserRole: (userId: string, newRole: UserRole) => Promise<{ error: Error | null }>;
  removeUser: (userId: string) => Promise<{ error: Error | null }>;
  fetchOrganizationUsers: () => Promise<OrganizationUser[]>;
  inviteUser: (
    email: string,
    role: UserRole
  ) => Promise<{
    error: Error | null;
    code?: string;
    status?: number;
    message?: string;
    invitationId?: string;
  }>;
  fetchOrganizationInvitations: () => Promise<OrganizationInvitation[]>;
  deleteInvitation: (invitationId: string) => Promise<{ error: Error | null }>;
  checkOrganizationNameExists: (name: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [organizationName, setOrganizationName] = useState<string | null>(null);
  const [requiresInvitationCompletion, setRequiresInvitationCompletion] = useState(false);
  const [pendingInvitationToken, setPendingInvitationToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);

      const nextUser = nextSession?.user ?? null;
      setUser((currentUser) => {
        if (
          event === "TOKEN_REFRESHED" &&
          currentUser &&
          nextUser &&
          currentUser.id === nextUser.id
        ) {
          return currentUser;
        }
        return nextUser;
      });

      if (nextUser) {
        if (event === "TOKEN_REFRESHED") {
          setIsLoading(false);
          return;
        }
        fetchProfile(nextUser.id, nextUser.email ?? null);
      } else {
        setProfile(null);
        setOrganizationName(null);
        setRequiresInvitationCompletion(false);
        setPendingInvitationToken(null);
        setIsLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const syncInvitationCompletionState = async (
    organizationId: string | null | undefined,
    userEmail?: string | null
  ) => {
    const normalizedEmail = userEmail?.trim().toLowerCase() ?? "";

    if (!organizationId || !normalizedEmail) {
      setRequiresInvitationCompletion(false);
      setPendingInvitationToken(null);
      return;
    }

    try {
      const { data: pendingInvitation, error: pendingInvitationError } = await supabase
        .from("organization_invitations")
        .select("token")
        .eq("organization_id", organizationId)
        .eq("email", normalizedEmail)
        .eq("status", "pending")
        .limit(1)
        .maybeSingle();

      if (pendingInvitationError) {
        throw pendingInvitationError;
      }

      setRequiresInvitationCompletion(Boolean(pendingInvitation));
      setPendingInvitationToken(pendingInvitation?.token ?? null);
    } catch (error) {
      console.error("Error checking invitation completion state:", error);
      setRequiresInvitationCompletion(false);
      setPendingInvitationToken(null);
    }
  };

  const fetchProfile = async (userId: string, userEmail?: string | null) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

      if (error || !data) throw error ?? new Error("Profile not found.");

      const roleResult = orgRoleSchema.safeParse(data.role);
      if (!roleResult.success) {
        throw new Error(`Profile has unrecognized org role "${String(data.role)}".`);
      }

      const labelFormat = isLabelFormatConfig(data.label_format) ? data.label_format : null;
      if (labelFormat === null && data.label_format != null) {
        console.warn("Ignoring invalid stored label_format.");
      }

      const nextProfile: Profile = {
        id: data.id,
        organization_id: data.organization_id,
        role: roleResult.data,
        is_platform_admin: data.is_platform_admin,
        full_name: data.full_name,
        label_format: labelFormat,
      };
      setProfile(nextProfile);

      if (nextProfile.organization_id) {
        const { data: organizationData, error: organizationError } = await supabase
          .from("organizations")
          .select("name")
          .eq("id", nextProfile.organization_id)
          .single();

        if (organizationError) throw organizationError;
        setOrganizationName(organizationData?.name || null);
      } else {
        setOrganizationName(null);
      }

      await syncInvitationCompletionState(
        nextProfile.organization_id,
        userEmail ?? user?.email ?? null
      );
    } catch (error) {
      console.error("Error fetching profile:", error);
      setOrganizationName(null);
      setRequiresInvitationCompletion(false);
      setPendingInvitationToken(null);
    } finally {
      setIsLoading(false);
    }
  };

  const refreshProfile = useCallback(async () => {
    if (!user) {
      return;
    }

    await fetchProfile(user.id, user.email ?? null);
  }, [user]);

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    organizationName: string
  ) => {
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            organization_name: organizationName,
          },
        },
      });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setOrganizationName(null);
    setRequiresInvitationCompletion(false);
    setPendingInvitationToken(null);
    setUser(null);
  };

  const resetPassword = async (email: string) => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: buildPublicAppUrl("/login"),
      });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const updatePassword = async (newPassword: string) => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();

      if (!sessionData.session) {
        return { error: new Error("Session expired. Please sign in again.") };
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const updateProfileName = async (fullName: string) => {
    try {
      if (!user) {
        return { error: new Error("No active user session.") };
      }

      const trimmedName = fullName.trim();
      if (!trimmedName) {
        return { error: new Error("User name is required.") };
      }

      const { error } = await supabase
        .from("profiles")
        .update({ full_name: trimmedName })
        .eq("id", user.id);

      if (error) throw error;

      await fetchProfile(user.id, user.email ?? null);
      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const updateLabelFormat = async (format: LabelFormatConfig) => {
    try {
      if (!user) {
        return { error: new Error("No active user session.") };
      }

      const { error } = await supabase
        .from("profiles")
        .update({ label_format: { ...format } })
        .eq("id", user.id);

      if (error) throw error;

      await fetchProfile(user.id, user.email ?? null);
      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    try {
      const current = currentPassword.trim();
      if (!user?.email) {
        return { error: new Error("No active user session.") };
      }
      if (!current) {
        return { error: new Error("Current password is required.") };
      }
      if (newPassword.length < 10) {
        return { error: new Error("Password must be at least 10 characters.") };
      }
      if (
        !/[a-z]/.test(newPassword) ||
        !/[A-Z]/.test(newPassword) ||
        !/\d/.test(newPassword)
      ) {
        return {
          error: new Error(
            "Password must include at least one uppercase letter, one lowercase letter, and one number."
          ),
        };
      }
      if (currentPassword === newPassword) {
        return { error: new Error("New password must be different from current password.") };
      }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });

      if (verifyError) {
        return { error: new Error("Current password is incorrect.") };
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const updateUserRole = async (userId: string, newRole: UserRole) => {
    try {
      const { data, error } = await invokeEdgeFunction<{
        success: boolean;
        error?: string;
      }>("update-user-role", {
        targetUserId: userId,
        newRole,
      });

      if (error) {
        throw error;
      }
      if (!data?.success) {
        throw new Error(data?.error || "Failed to update user role");
      }

      if (user) {
        await fetchProfile(user.id, user.email ?? null);
      }

      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const removeUser = async (userId: string) => {
    try {
      const { data, error } = await invokeEdgeFunction<{
        success: boolean;
        error?: string;
        code?: string;
      }>("delete-user", {
        targetUserId: userId,
      });

      if (error) {
        const parsed = await parseFunctionInvokeError(error);
        const normalizedMessage = (parsed.message || "").toLowerCase();
        const userMessage =
          parsed.code === "unauthorized" ||
          normalizedMessage.includes("unauthorized") ||
          normalizedMessage.includes("invalid jwt")
            ? "Your session expired. Please sign in again."
            : parsed.message || "Failed to remove user";
        throw new Error(userMessage);
      }

      if (!data?.success) {
        const userMessage =
          data?.code === "unauthorized"
            ? "Your session expired. Please sign in again."
            : data?.error || "Failed to remove user";
        throw new Error(userMessage);
      }

      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const fetchOrganizationUsers = async (): Promise<OrganizationUser[]> => {
    try {
      const [{ data, error }, { data: invitationData, error: invitationError }] =
        await Promise.all([
          supabase.rpc("get_organization_users"),
          supabase.rpc("get_organization_invitations"),
        ]);

      if (error) throw error;

      const users = (data || []) as OrganizationUser[];

      if (invitationError) {
        return users;
      }

      const pendingEmails = new Set(
        (invitationData || [])
          .filter(
            (invitation) =>
              (invitation.status || "").trim().toLowerCase() === "pending"
          )
          .map((invitation) =>
            (invitation.email || "").trim().toLowerCase()
          )
          .filter(Boolean)
      );

      return users.filter(
        (orgUser) =>
          !pendingEmails.has((orgUser.email || "").trim().toLowerCase())
      );
    } catch (error) {
      console.error("Error fetching organization users:", error);
      return [];
    }
  };

  const inviteUser = async (email: string, role: UserRole = "read_only") => {
    try {
      if (!profile?.organization_id) {
        return { error: new Error("No organization found") };
      }

      const { data, error } = await invokeEdgeFunction<{
        success: boolean;
        code?: string;
        message?: string;
        error?: string;
        invitationId?: string;
      }>("invite-user", { email, role });

      if (error) {
        const parsed = await parseFunctionInvokeError(error);
        const normalizedMessage = (parsed.message || "").toLowerCase();
        const userMessage =
          parsed.code === "already_exists" ||
          normalizedMessage.includes("already exists")
            ? "A user with this email already exists."
            : parsed.code === "plan_limit_reached" ||
                normalizedMessage.includes("plan user limit reached")
              ? "You have reached your user limit for this plan. Upgrade to invite more users."
              : parsed.code === "forbidden" ||
                  normalizedMessage.includes("only master admins can invite users")
                ? "Only master admins can send invitations."
                : parsed.code === "unauthorized"
                  ? "Your session expired. Please sign in again."
                  : parsed.message || "Failed to send invitation";
        return {
          error: new Error(userMessage),
          code: parsed.code,
          status: parsed.status,
          message: parsed.message,
        };
      }

      if (!data?.success) {
        const code = data?.code as string | undefined;
        const userMessage =
          code === "already_pending"
            ? "This email already has a pending invitation."
            : data?.error || data?.message || "Failed to send invitation";
        return {
          error: new Error(userMessage),
          code,
          message: data?.message || data?.error,
          invitationId: data?.invitationId,
        };
      }

      if (data?.code === "email_failed") {
        return {
          error: null,
          code: "email_failed",
          message: data?.message,
          invitationId: data?.invitationId,
        };
      }

      return {
        error: null,
        code: data?.code,
        message: data?.message,
        invitationId: data?.invitationId,
      };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const fetchOrganizationInvitations = async (): Promise<
    OrganizationInvitation[]
  > => {
    try {
      const { data, error } = await supabase.rpc("get_organization_invitations");
      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error("Error fetching invitations:", error);
      return [];
    }
  };

  const deleteInvitation = async (invitationId: string) => {
    try {
      const { data, error } = await invokeEdgeFunction<{
        success: boolean;
        error?: string;
      }>("cancel-invitation", {
        invitationId,
      });

      if (error) {
        throw error;
      }
      if (!data?.success) {
        throw new Error(data?.error || "Failed to cancel invitation");
      }

      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const checkOrganizationNameExists = async (name: string) => {
    try {
      const { data, error } = await supabase.rpc("check_organization_name_exists", {
        p_org_name: name,
      });
      if (error) throw error;
      return data?.[0]?.org_exists || false;
    } catch (error) {
      console.error("Error checking organization name:", error);
      return false;
    }
  };

  const isMasterAdmin = profile?.role === "master_admin";
  const isAdmin = profile?.role === "admin" || profile?.role === "master_admin";
  const isReadOnly = profile?.role === "read_only";
  const isPlatformAdmin = profile?.is_platform_admin === true;

  const value: AuthContextType = {
    user,
    session,
    profile,
    organizationName,
    requiresInvitationCompletion,
    pendingInvitationToken,
    role: profile?.role || "user",
    isLoading,
    refreshProfile,
    signIn,
    signUp,
    signOut,
    resetPassword,
    updatePassword,
    updateProfileName,
    updateLabelFormat,
    changePassword,
    isAdmin,
    isMasterAdmin,
    isPlatformAdmin,
    isReadOnly,
    updateUserRole,
    removeUser,
    fetchOrganizationUsers,
    inviteUser,
    fetchOrganizationInvitations,
    deleteInvitation,
    checkOrganizationNameExists,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}