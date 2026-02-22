import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type UserRole = "admin" | "user" | "master_admin" | "read_only";

export interface Profile {
  id: string;
  organization_id: string;
  role: UserRole;
  full_name: string | null;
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
  role: UserRole;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, fullName: string, organizationName: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  isAdmin: boolean;
  isMasterAdmin: boolean;
  isReadOnly: boolean;
  updateUserRole: (userId: string, newRole: UserRole) => Promise<{ error: Error | null }>;
  fetchOrganizationUsers: () => Promise<OrganizationUser[]>;
  inviteUser: (email: string, role: UserRole) => Promise<{ error: Error | null; token?: string }>;
  fetchOrganizationInvitations: () => Promise<any[]>;
  deleteInvitation: (invitationId: string) => Promise<{ error: Error | null }>;
  checkOrganizationNameExists: (name: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // onAuthStateChange fires the INITIAL_SESSION event on mount with the
    // current session — this replaces the separate getSession() call and
    // prevents the double fetchProfile() that was happening on every page load.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
      } else {
        setProfile(null);
        setIsLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

      if (error) throw error;
      setProfile(data as Profile);
    } catch (error) {
      console.error("Error fetching profile:", error);
    } finally {
      setIsLoading(false);
    }
  };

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

  const signUp = async (email: string, password: string, fullName: string, organizationName: string) => {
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
    setUser(null);
  };

  const resetPassword = async (email: string) => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/login`,
      });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const updatePassword = async (newPassword: string) => {
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const updateUserRole = async (userId: string, newRole: UserRole) => {
    try {
      const { error } = await supabase.rpc("update_user_role", {
        target_user_id: userId,
        new_role: newRole,
      });

      if (error) throw error;

      // Refresh current user's profile to get updated role
      if (user) {
        await fetchProfile(user.id);
      }

      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const fetchOrganizationUsers = async (): Promise<OrganizationUser[]> => {
    try {
      const { data, error } = await supabase.rpc("get_organization_users");

      if (error) throw error;

      return data as OrganizationUser[];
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

      // Call the Edge Function to send the invitation email
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        return { error: new Error("No active session") };
      }

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-invitation`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ email, role }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        return { error: new Error(result.error || "Failed to send invitation") };
      }

      return { error: null, token: result.token };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const fetchOrganizationInvitations = async () => {
    try {
      const { data, error } = await (supabase.rpc as any)("get_organization_invitations");
      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error("Error fetching invitations:", error);
      return [];
    }
  };

  const deleteInvitation = async (invitationId: string) => {
    try {
      const { error } = await (supabase.rpc as any)("delete_invitation", {
        p_invitation_id: invitationId,
      });
      if (error) throw error;
      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const checkOrganizationNameExists = async (name: string) => {
    try {
      const { data, error } = await (supabase.rpc as any)("check_organization_name_exists", {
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

  const value: AuthContextType = {
    user,
    session,
    profile,
    role: profile?.role || "user",
    isLoading,
    signIn,
    signUp,
    signOut,
    resetPassword,
    updatePassword,
    isAdmin,
    isMasterAdmin,
    isReadOnly,
    updateUserRole,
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
