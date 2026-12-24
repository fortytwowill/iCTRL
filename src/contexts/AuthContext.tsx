import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { z } from "zod";
import { authClient } from "@/lib/authClient";
import i18n from "@/i18n";
import {
  api,
  type InviteResult,
  type MeResponse,
  type OrganizationInvitation,
  type OrganizationMember,
  expireSessionOn401,
} from "@/lib/api";

export type UserRole = "admin" | "user" | "master_admin" | "read_only";

/**
 * Sheet-label geometry, used by the QR/label print path in Dashboard.tsx and
 * edited in LabelFormatSettings.tsx. The migration left a five-field stub here
 * ({paperSize, orientation, fontSize, includeLogo, includeBarcode}) that no
 * caller ever used; this shape is recovered from PREDEFINED_FORMATS and the
 * print code that consumes it.
 */
export interface LabelFormatConfig {
  id: string;
  name: string;
  unit: "in" | "mm";
  sheet: { width: number; height: number };
  label: { width: number; height: number };
  grid: { columns: number; rows: number };
  margins: { top: number; bottom: number; left: number; right: number };
  gap: { horizontal: number; vertical: number };
}

export interface Profile {
  id: string;
  userId: string;
  displayName: string | null;
  labelFormat: LabelFormatConfig | null;
  isPlatformAdmin: boolean;
}

const orgRoleSchema = z.enum(["admin", "user", "master_admin", "read_only"]);

/**
 * A stored role as the interface knows it. The browser cannot import
 * server/lib/org-roles.ts, so keep this in lockstep with it: spelling is
 * normalised the same way, and a role the server gives no write access to is
 * shown as read-only.
 */
export function toUserRole(stored: string): UserRole {
  const role = stored
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (role === "owner") return "admin";
  const known = orgRoleSchema.safeParse(role);
  return known.success ? known.data : "read_only";
}

/**
 * Geometry is coerced rather than required to be a number, because the
 * custom-format form writes its text inputs straight through: a saved
 * format arrives as `{"sheet":{"width":"10","height":11}}`, mixing
 * strings and numbers in one object. Requiring `z.number()` rejected
 * those rows, and because the print path falls back to the first
 * predefined format, a saved custom layout printed as Avery 5160.
 * Coercion also heals the rows already stored that way.
 *
 * `z.number()` rejects NaN, so a non-numeric string still fails. A
 * sheet, a label or a grid of zero cannot be printed, hence
 * `positive()`; a margin or a gap of zero is ordinary, hence
 * `nonnegative()`.
 */
const dimension = z.coerce.number().positive();
const offset = z.coerce.number().nonnegative();

const labelFormatSchema = z.object({
  id: z.string(),
  name: z.string(),
  unit: z.enum(["in", "mm"]),
  sheet: z.object({ width: dimension, height: dimension }),
  label: z.object({ width: dimension, height: dimension }),
  grid: z.object({ columns: dimension, rows: dimension }),
  margins: z.object({
    top: offset,
    bottom: offset,
    left: offset,
    right: offset,
  }),
  gap: z.object({ horizontal: offset, vertical: offset }),
});

function isLabelFormatConfig(value: unknown): value is LabelFormatConfig {
  return labelFormatSchema.safeParse(value).success;
}

export interface OrganizationUser {
  id: string;
  organizationId: string;
  userId: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthContextType {
  user: any | null;
  session: any | null;
  profile: Profile | null;
  currentOrg: any | null;
  currentOrgUser: OrganizationUser | null;
  isLoading: boolean;
  sessionLoadFailed: boolean;
  retrySession: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  /** `verificationSent` means no session yet: the address has to be confirmed first. */
  signUp: (
    email: string,
    password: string,
    name: string,
    callbackURL?: string,
  ) => Promise<{ error: Error | null; verificationSent?: boolean }>;
  signOut: () => Promise<void>;
  updateProfile: (updates: Partial<Profile>) => Promise<{ error: Error | null }>;
  acceptInvitation: (token: string) => Promise<{ error: Error | null }>;
  /** Forgets the invitation in this tab without answering it. */
  dismissInvitation: () => void;
  createOrganization: (name: string, slug: string) => Promise<{ error: Error | null }>;
  canWrite: boolean;
  isReadOnly: boolean;
  isAdmin: boolean;
  organizationName: string | null;
  updateProfileName: (name: string) => Promise<{ error: Error | null }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ error: Error | null }>;
  requiresInvitationCompletion: boolean;
  pendingInvitationToken: string | null;

  // --- Organisation administration (consumed by UserManagement) ---
  /** True only for the organisation owner; the role cannot be reassigned. */
  isMasterAdmin: boolean;
  fetchOrganizationUsers: () => Promise<OrganizationMember[]>;
  fetchOrganizationInvitations: () => Promise<OrganizationInvitation[]>;
  inviteUser: (
    email: string,
    role: UserRole,
  ) => Promise<{ error: Error | null; code?: InviteResult["code"] }>;
  deleteInvitation: (invitationId: string) => Promise<{ error: Error | null }>;
  updateUserRole: (userId: string, role: UserRole) => Promise<{ error: Error | null }>;
  removeUser: (userId: string) => Promise<{ error: Error | null }>;
  updateLabelFormat: (labelFormat: LabelFormatConfig) => Promise<{ error: Error | null }>;
}

/**
 * Every admin call funnels through this so one failed request cannot take the
 * screen down: the caller gets a typed error to show, not an exception.
 */
async function guard(run: () => Promise<unknown>): Promise<{ error: Error | null }> {
  try {
    await run();
    return { error: null };
  } catch (e) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }
}

/**
 * Where the invitation link parks its token until the user finishes signing in.
 * Session-scoped so a stale token cannot strand a later visitor on the
 * accept-invitation screen.
 */
const PENDING_INVITATION_KEY = "ictrl.pendingInvitationToken";

/**
 * The invitation email links to /accept-invitation?invitation=<id>. Capture
 * that id into session storage on the way past, because the user usually has
 * to sign in or sign up first and the query string does not survive the round
 * trip. Nothing read this parameter before, so an emailed invitation could
 * never actually be accepted.
 */
function captureInvitationFromUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("invitation");
    if (fromUrl) window.sessionStorage.setItem(PENDING_INVITATION_KEY, fromUrl);
  } catch {
    // A blocked sessionStorage must not stop the page rendering.
  }
}

function readPendingInvitationToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    captureInvitationFromUrl();
    return window.sessionStorage.getItem(PENDING_INVITATION_KEY);
  } catch {
    return null;
  }
}

export function clearPendingInvitationToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PENDING_INVITATION_KEY);
  } catch {
    // Nothing to do; a stale token only costs one extra redirect.
  }
}

function toProfile(user: MeResponse["user"]): Profile | null {
  if (!user) return null;
  return {
    id: user.id,
    userId: user.id,
    displayName: user.name ?? null,
    /**
     * GET /api/auth/me does return this (server/routes/auth.ts), and this
     * mapper hardcoded null with a comment claiming it did not. Every
     * consumer therefore read null: LabelFormatSettings highlighted the
     * first predefined card whatever had been saved, and the dashboard's
     * QR print used Avery 5160 for everyone. Validated rather than cast,
     * because the column holds JSON written by an earlier form.
     */
    labelFormat: isLabelFormatConfig(user.labelFormat) ? user.labelFormat : null,
    isPlatformAdmin: false,
  };
}

function toOrganizationUser(membership: MeResponse["membership"]): OrganizationUser | null {
  if (!membership) return null;
  return {
    id: membership.id,
    organizationId: membership.organization_id,
    userId: membership.user_id,
    role: toUserRole(membership.role),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

/** Best effort: the switch already applies in this browser, so a failed save only logs. */
async function saveLanguage(language: string): Promise<void> {
  try {
    await api.auth.updateProfile({ language });
  } catch (e) {
    console.error("Failed to save language", e);
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<any | null>(null);
  const [session, setSession] = useState<any | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [currentOrg, setCurrentOrg] = useState<any | null>(null);
  const [currentOrgUser, setCurrentOrgUser] = useState<OrganizationUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionLoadFailed, setSessionLoadFailed] = useState(false);

  const loadSession = useCallback(async () => {
    try {
      const { data, error } = await authClient.getSession({ query: {} });
      // A refusal arrives as `error` instead of a throw. Only a null `data` with no error means signed out.
      if (error) throw new Error(error.message || `HTTP ${error.status}`);
      if (data?.session) {
        setSession(data.session);
        setUser(data.user);
        try {
          const me = await api.auth.me();
          // The account's language wins over this browser's; an account without one adopts it.
          const language = me.user?.language;
          if (!language) void saveLanguage(i18n.language);
          else if (language !== i18n.language) await i18n.changeLanguage(language);
          setProfile(toProfile(me.user));
          setCurrentOrg(me.organization ?? null);
          setCurrentOrgUser(toOrganizationUser(me.membership));
          setSessionLoadFailed(false);
        } catch (e) {
          console.error("Failed to fetch user details", e);
          setSessionLoadFailed(true);
        }
      } else {
        setSession(null);
        setUser(null);
        setProfile(null);
        setCurrentOrg(null);
        setCurrentOrgUser(null);
        setSessionLoadFailed(false);
      }
    } catch (e) {
      console.error("Failed to load session", e);
      setSessionLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // While signed in, every language switch is saved to the account.
  const profileId = profile?.id;
  useEffect(() => {
    if (!profileId) return;
    i18n.on("languageChanged", saveLanguage);
    return () => i18n.off("languageChanged", saveLanguage);
  }, [profileId]);

  const retrySession = useCallback(async () => {
    setIsLoading(true);
    await loadSession();
  }, [loadSession]);

  /**
   * better-auth answers refused credentials with an `error` object rather than
   * throwing, so both of these used to report `{ error: null }` after a failed
   * attempt: the caller had nothing to show and the form sat there looking as
   * if the submit had never happened. The thrown case is still caught, for a
   * network failure.
   */
  const signIn = useCallback(
    async (email: string, password: string) => {
      try {
        const { error } = await authClient.signIn.email({ email, password });
        if (error) {
          const message =
            error.code === "EMAIL_NOT_VERIFIED"
              ? i18n.t("auth.emailNotVerified")
              : error.message || "Sign in failed";
          return { error: new Error(message) };
        }
        await loadSession();
        return { error: null };
      } catch (e: any) {
        return { error: e };
      }
    },
    [loadSession],
  );

  const signUp = useCallback(
    async (email: string, password: string, name: string, callbackURL?: string) => {
      try {
        const { data, error } = await authClient.signUp.email({ email, password, name, callbackURL });
        if (error) {
          return { error: new Error(error.message || "Sign up failed") };
        }
        if (data && !data.token) return { error: null, verificationSent: true };
        await loadSession();
        return { error: null };
      } catch (e: any) {
        return { error: e };
      }
    },
    [loadSession],
  );

  const signOut = useCallback(async () => {
    await authClient.signOut({});
    setUser(null);
    setSession(null);
    setProfile(null);
    setCurrentOrg(null);
    setCurrentOrgUser(null);
    setSessionLoadFailed(false);
  }, []);

  const updateProfile = useCallback(async (updates: Partial<Profile>) => {
    try {
      // The endpoint accepts `name` / `image`; displayName is our name for it.
      const updated = await api.auth.updateProfile({
        ...(updates.displayName !== undefined ? { name: updates.displayName } : {}),
      });
      setProfile((current) => toProfile(updated.user) ?? current);
      return { error: null };
    } catch (e: any) {
      return { error: e };
    }
  }, []);

  const updateProfileName = useCallback(
    (name: string) => updateProfile({ displayName: name }),
    [updateProfile],
  );

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    try {
      // The better-auth client resolves with { data, error } and does not
      // throw, so the catch below never ran and this returned success for
      // every failure: a wrong current password, the server's own policy
      // refusal, everything. ProfileSettings then announced "Password
      // updated successfully." signIn and signUp above read `error` the same
      // way.
      const { error } = await authClient.changePassword({ currentPassword, newPassword });
      if (error) {
        expireSessionOn401(error.status);
        return { error: new Error(error.message || "Password change failed") };
      }
      return { error: null };
    } catch (e: any) {
      return { error: e };
    }
  }, []);

  const acceptInvitation = useCallback(
    async (token: string) => {
      try {
        await api.auth.acceptInvitation(token);
        // Drop the stored id before reloading: the membership now exists, and a
        // leftover token would keep requiresInvitationCompletion true and bounce
        // the user straight back to the accept screen.
        clearPendingInvitationToken();
        setPendingInvitationToken(null);
        await loadSession();
        return { error: null };
      } catch (e: any) {
        return { error: e };
      }
    },
    [loadSession],
  );

  const dismissInvitation = useCallback(() => {
    clearPendingInvitationToken();
    setPendingInvitationToken(null);
  }, []);

  const createOrganization = useCallback(
    async (name: string, slug: string) => {
      try {
        await api.auth.createOrganization({ name, slug });
        await loadSession();
        return { error: null };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [loadSession],
  );

  // These reject on failure. They used to answer [], which UserManagement showed as
  // "No users found in your organization" while the API was down.
  const fetchOrganizationUsers = useCallback(() => api.users.list(), []);
  const fetchOrganizationInvitations = useCallback(() => api.invitations.list(), []);

  const inviteUser = useCallback(async (email: string, role: UserRole) => {
    try {
      const result = await api.invitations.create(email, role);
      // The invitation may be stored and still undelivered; the caller needs
      // the code to tell those two outcomes apart.
      return { error: null, code: result.code };
    } catch (e) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, []);

  const deleteInvitation = useCallback(
    (invitationId: string) => guard(() => api.invitations.remove(invitationId)),
    [],
  );

  const updateUserRole = useCallback(
    (userId: string, role: UserRole) => guard(() => api.users.updateRole(userId, role)),
    [],
  );

  const removeUser = useCallback((userId: string) => guard(() => api.users.remove(userId)), []);

  const updateLabelFormat = useCallback(async (labelFormat: LabelFormatConfig) => {
    const result = await guard(() => api.auth.updateProfile({ labelFormat }));
    if (!result.error) {
      setProfile((prev) => (prev ? { ...prev, labelFormat } : prev));
    }
    return result;
  }, []);

  const canWrite = currentOrgUser?.role !== "read_only";
  const isReadOnly = !canWrite;
  const isAdmin = currentOrgUser?.role === "admin" || currentOrgUser?.role === "master_admin";
  const isMasterAdmin = currentOrgUser?.role === "master_admin";
  const organizationName = typeof currentOrg?.name === "string" ? currentOrg.name : null;
  /**
   * Captured once, when the provider mounts: an invitation link is always a
   * full page load, so the query string is there to read. This used to be
   * re-read on every render, and because reading also captures from the URL it
   * quietly re-stored the id that acceptInvitation had just cleared — a spent
   * token then survived in the tab and bounced the next person who signed in
   * without a membership to the accept screen.
   */
  const [pendingInvitationToken, setPendingInvitationToken] = useState<string | null>(
    readPendingInvitationToken,
  );
  // Only a signed-in user who holds an invitation token but has no membership
  // yet is mid-flow. Without the token check an ordinary org-less user would be
  // redirected to accept-invitation forever.
  const requiresInvitationCompletion = Boolean(user) && !currentOrgUser && pendingInvitationToken !== null;

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        currentOrg,
        currentOrgUser,
        isLoading,
        sessionLoadFailed,
        retrySession,
        signIn,
        signUp,
        signOut,
        updateProfile,
        acceptInvitation,
        dismissInvitation,
        createOrganization,
        canWrite,
        isReadOnly,
        isAdmin,
        organizationName,
        updateProfileName,
        changePassword,
        requiresInvitationCompletion,
        pendingInvitationToken,
        isMasterAdmin,
        fetchOrganizationUsers,
        fetchOrganizationInvitations,
        inviteUser,
        deleteInvitation,
        updateUserRole,
        removeUser,
        updateLabelFormat,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
