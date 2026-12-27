import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { labelFormatSchema, type LabelFormat } from "@shared/label-format";
import {
  canWriteOrgData,
  isOrgAdminRole,
  isOrgCreatorRole,
  toOrgRole,
  type OrgRole,
} from "@shared/org-roles";
import { useQueryClient } from "@tanstack/react-query";
import i18n from "@/i18n";
import { api, errorMessage, expireSessionOn401, type MeResponse } from "@/lib/api";
import { authClient } from "@/lib/authClient";
import { unwrapAuth } from "@/lib/authResult";
import { notifyError } from "@/lib/notify";

export interface Profile {
  id: string;
  displayName: string | null;
  labelFormat: LabelFormat | null;
}

interface Account {
  user: { id: string; email?: string } | null;
  profile: Profile | null;
  currentOrg: { id: string; name?: string | null } | null;
  currentOrgUser: { role: OrgRole } | null;
}

type Outcome = { error: Error | null };

interface AuthContextType extends Account {
  isLoading: boolean;
  sessionLoadFailed: boolean;
  retrySession: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<Outcome>;
  /** `verificationSent` means no session yet: the address has to be confirmed first. */
  signUp: (
    email: string,
    password: string,
    name: string,
    callbackURL?: string,
  ) => Promise<Outcome & { verificationSent?: boolean }>;
  /** False when the server refused: the session still works, and a toast has said so. */
  signOut: () => Promise<boolean>;
  acceptInvitation: (token: string) => Promise<Outcome>;
  dismissInvitation: () => void;
  createOrganization: (name: string, slug: string) => Promise<Outcome>;
  /** The server decides; these only shape the screens. */
  canWrite: boolean;
  isAdmin: boolean;
  /** True only for the organisation owner; the role cannot be reassigned. */
  isMasterAdmin: boolean;
  organizationName: string | null;
  updateProfileName: (name: string) => Promise<Outcome>;
  updateLabelFormat: (labelFormat: LabelFormat) => Promise<Outcome>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<Outcome>;
  requiresInvitationCompletion: boolean;
  pendingInvitationToken: string | null;
}

const SIGNED_OUT: Account = { user: null, profile: null, currentOrg: null, currentOrgUser: null };

async function outcomeOf(run: () => Promise<unknown>): Promise<Outcome> {
  try {
    await run();
    return { error: null };
  } catch (e) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }
}

/** Session-scoped, so a stale token cannot strand a later visitor on the accept-invitation screen. */
const PENDING_INVITATION_KEY = "ictrl.pendingInvitationToken";

/**
 * The invitation email links to /accept-invitation?invitation=<id>. The id is parked in session
 * storage, because the query string does not survive signing in or signing up on the way.
 */
function readPendingInvitationToken(): string | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("invitation");
    if (fromUrl) window.sessionStorage.setItem(PENDING_INVITATION_KEY, fromUrl);
    return window.sessionStorage.getItem(PENDING_INVITATION_KEY);
  } catch {
    // A blocked sessionStorage must not stop the page rendering.
    return null;
  }
}

function forgetPendingInvitationToken(): void {
  try {
    window.sessionStorage.removeItem(PENDING_INVITATION_KEY);
  } catch {
    // A stale token only costs one extra redirect.
  }
}

function toProfile(user: MeResponse["user"]): Profile | null {
  if (!user) return null;
  // Parsed, not cast: the column holds JSON written by earlier versions of the form.
  const labelFormat = labelFormatSchema.safeParse(user.labelFormat);
  return {
    id: user.id,
    displayName: user.name ?? null,
    labelFormat: labelFormat.success ? labelFormat.data : null,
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
  const queryClient = useQueryClient();
  const [account, setAccount] = useState<Account>(SIGNED_OUT);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionLoadFailed, setSessionLoadFailed] = useState(false);
  // Read once, on mount: an invitation link is always a full page load, and reading again
  // would store a token that was just spent.
  const [pendingInvitationToken, setPendingInvitationToken] = useState(readPendingInvitationToken);
  const { user, profile, currentOrg, currentOrgUser } = account;

  const loadSession = useCallback(async () => {
    try {
      const { data, error } = await authClient.getSession({ query: {} });
      // Only a null `data` with no error means signed out.
      if (error) throw new Error(error.message || `HTTP ${error.status}`);
      if (data?.session) {
        setAccount((current) => ({ ...current, user: data.user }));
        const me = await api.auth.me();
        // The account's language wins over this browser's; an account without one adopts it.
        const language = me.user?.language;
        if (!language) void saveLanguage(i18n.language);
        else if (language !== i18n.language) await i18n.changeLanguage(language);
        setAccount({
          user: data.user,
          profile: toProfile(me.user),
          currentOrg: me.organization ?? null,
          currentOrgUser: me.membership ? { role: toOrgRole(me.membership.role) } : null,
        });
      } else {
        setAccount(SIGNED_OUT);
      }
      setSessionLoadFailed(false);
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

  const signIn = useCallback(
    (email: string, password: string) =>
      outcomeOf(async () => {
        unwrapAuth(await authClient.signIn.email({ email, password }), i18n.t("auth.signInFailed"));
        await loadSession();
      }),
    [loadSession],
  );

  const signUp = useCallback(
    async (email: string, password: string, name: string, callbackURL?: string) => {
      let verificationSent = false;
      const { error } = await outcomeOf(async () => {
        const data = unwrapAuth(
          await authClient.signUp.email({ email, password, name, callbackURL }),
          i18n.t("auth.signUpFailed"),
        );
        verificationSent = Boolean(data && !data.token);
        if (!verificationSent) await loadSession();
      });
      return { error, verificationSent };
    },
    [loadSession],
  );

  const signOut = useCallback(async () => {
    try {
      unwrapAuth(await authClient.signOut({}), i18n.t("nav.signOutFailed"));
    } catch (e) {
      notifyError(errorMessage(e));
      return false;
    }
    setAccount(SIGNED_OUT);
    setSessionLoadFailed(false);
    // The next person at this browser must not see the last one's data.
    queryClient.clear();
    return true;
  }, [queryClient]);

  const updateProfileName = useCallback(
    (name: string) =>
      outcomeOf(async () => {
        const updated = toProfile((await api.auth.updateProfile({ name })).user);
        if (updated) setAccount((current) => ({ ...current, profile: updated }));
      }),
    [],
  );

  const updateLabelFormat = useCallback(
    (labelFormat: LabelFormat) =>
      outcomeOf(async () => {
        await api.auth.updateProfile({ labelFormat });
        setAccount((current) => ({
          ...current,
          profile: current.profile && { ...current.profile, labelFormat },
        }));
      }),
    [],
  );

  const changePassword = useCallback(
    (currentPassword: string, newPassword: string) =>
      outcomeOf(async () => {
        const result = await authClient.changePassword({ currentPassword, newPassword });
        if (result.error) expireSessionOn401(result.error.status);
        unwrapAuth(result, i18n.t("profile.passwordChangeFailed"));
      }),
    [],
  );

  const dismissInvitation = useCallback(() => {
    forgetPendingInvitationToken();
    setPendingInvitationToken(null);
  }, []);

  const acceptInvitation = useCallback(
    (token: string) =>
      outcomeOf(async () => {
        await api.auth.acceptInvitation(token);
        // Before the reload: a leftover token would send the new member back to the accept screen.
        dismissInvitation();
        await loadSession();
      }),
    [dismissInvitation, loadSession],
  );

  const createOrganization = useCallback(
    (name: string, slug: string) =>
      outcomeOf(async () => {
        await api.auth.createOrganization({ name, slug });
        await loadSession();
      }),
    [loadSession],
  );

  const role = currentOrgUser?.role ?? "";

  return (
    <AuthContext.Provider
      value={{
        ...account,
        isLoading,
        sessionLoadFailed,
        retrySession,
        signIn,
        signUp,
        signOut,
        acceptInvitation,
        dismissInvitation,
        createOrganization,
        canWrite: canWriteOrgData(role),
        isAdmin: isOrgAdminRole(role),
        isMasterAdmin: isOrgCreatorRole(role),
        organizationName: currentOrg?.name ?? null,
        updateProfileName,
        updateLabelFormat,
        changePassword,
        // Without the token check, a user who simply has no organisation would be sent to
        // the accept screen for ever.
        requiresInvitationCompletion: Boolean(user) && !currentOrgUser && pendingInvitationToken !== null,
        pendingInvitationToken,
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
