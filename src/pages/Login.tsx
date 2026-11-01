import { useState, useEffect, useCallback } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { Package, ArrowLeft, ShieldAlert, Timer, KeyRound, Mail, Building2, UserCircle2, CheckCircle2, Check, X, PartyPopper } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { getAuthCallbackType } from "@/lib/authUrls";
import { Button, TextInput, PasswordInput, Text, Card, Stack, Group, Box } from "@mantine/core";

// ─── CAPTCHA helpers ──────────────────────────────────────────────────────────
type CaptchaChallenge = { a: number; b: number; op: "+" | "-" | "×"; answer: number };

function generateCaptcha(): CaptchaChallenge {
  const ops: Array<"+" | "-" | "×"> = ["+", "-", "×"];
  const op = ops[Math.floor(Math.random() * ops.length)];
  const a = Math.floor(Math.random() * 9) + 1;
  const b = Math.floor(Math.random() * 9) + 1;
  let answer: number;
  if (op === "+") answer = a + b;
  else if (op === "-") answer = a - b;
  else answer = a * b;
  return { a, b, op, answer };
}

// ─── Constants ────────────────────────────────────────────────────────────────
const MAX_ATTEMPTS_BEFORE_CAPTCHA = 3;
const MAX_ATTEMPTS_BEFORE_LOCKOUT = 5;
const LOCKOUT_SECONDS = 30;

type View = "signIn" | "signUp" | "forgotPassword" | "resetSent" | "setNewPassword" | "passwordChanged";

function readMetadataString(
  metadata: Record<string, unknown>,
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteTokenParam = searchParams.get("invite_token");
  const recoveryParam = searchParams.get("recovery") === "1";
  const { signIn, signUp, resetPassword, updatePassword, checkOrganizationNameExists } = useAuth();

  // ── View state - extended for invitation
  type FullView = View | "acceptInvitation";
  const [view, setView] = useState<FullView>("signIn");

  // ── Form fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");

  // ── Organization name validation
  const [orgNameChecking, setOrgNameChecking] = useState(false);
  const [orgNameError, setOrgNameError] = useState<string | null>(null);

  // ── Invitation state
  const [invitationEmail, setInvitationEmail] = useState<string | null>(null);
  const [invitationOrgName, setInvitationOrgName] = useState<string | null>(null);
  const [invitedByName, setInvitedByName] = useState<string | null>(null);
  const [invitedRole, setInvitedRole] = useState<string | null>(null);
  const [isInviteContextLoading, setIsInviteContextLoading] = useState(false);
  const [isInvitationSession, setIsInvitationSession] = useState(false);

  // ── UI state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // ── Brute-force protection state
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [isLockedOut, setIsLockedOut] = useState(false);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);

  // ── CAPTCHA state
  const [captcha, setCaptcha] = useState<CaptchaChallenge>(generateCaptcha);
  const [captchaInput, setCaptchaInput] = useState("");
  const [captchaError, setCaptchaError] = useState(false);

  const showCaptcha = failedAttempts >= MAX_ATTEMPTS_BEFORE_CAPTCHA && view === "signIn";

  const clearAuthCallbackState = useCallback(() => {
    const nextSearchParams = new URLSearchParams(location.search);
    const hadRecoveryParam = nextSearchParams.has("recovery");
    nextSearchParams.delete("recovery");

    if (!location.hash && !hadRecoveryParam) {
      return;
    }

    const nextSearch = nextSearchParams.toString();

    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : "",
        hash: "",
      },
      { replace: true },
    );
  }, [location.hash, location.pathname, location.search, navigate]);

  const establishRecoverySession = useCallback(async () => {
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
    const accessToken = hashParams.get("access_token");
    const refreshToken = hashParams.get("refresh_token");

    if (accessToken && refreshToken) {
      const { error: setSessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (setSessionError) {
        throw new Error("Recovery session could not be established. Please open the reset link again.");
      }
    }

    const {
      data: { session: activeSession },
    } = await supabase.auth.getSession();

    if (!activeSession) {
      throw new Error("Recovery session could not be established. Please open the reset link again.");
    }
  }, [location.hash]);

  const hydrateInviteContext = useCallback(
    async (userFromSession?: User | null) => {
      setIsInviteContextLoading(true);

      try {
        const fallbackUser = userFromSession ?? (await supabase.auth.getUser()).data.user;
        if (!fallbackUser) {
          return false;
        }

        const metadata = (fallbackUser.user_metadata ?? {}) as Record<string, unknown>;
        const metadataFullName = readMetadataString(metadata, "full_name") ?? "";
        const metadataOrgName = readMetadataString(metadata, "invited_org_name", "organization_name");
        const metadataRole = readMetadataString(metadata, "invited_role", "role");
        const inviterId = readMetadataString(metadata, "invited_by_user_id");
        const metadataInvitedBy = readMetadataString(metadata, "invited_by_name");
        const hasInvitationContext = Boolean(
          metadataOrgName
          || metadataRole
          || readMetadataString(metadata, "invited_org_id", "organization_id", "invitation_token")
        );
        if (!hasInvitationContext) {
          return false;
        }

        let inviterName = metadataInvitedBy;
        if (!inviterName && inviterId) {
          const { data: inviterProfile } = await supabase
            .from("profiles")
            .select("full_name")
            .eq("id", inviterId)
            .maybeSingle();
          inviterName = inviterProfile?.full_name || null;
        }

        setInvitationEmail(fallbackUser.email ?? null);
        setInvitationOrgName(metadataOrgName);
        setInvitedByName(inviterName);
        setInvitedRole(metadataRole);
        setIsInvitationSession(true);
        setEmail(fallbackUser.email ?? "");
        if (metadataOrgName) {
          setOrganizationName(metadataOrgName);
        }
        if (metadataFullName) {
          setFullName(metadataFullName);
        }
        return true;
      } finally {
        setIsInviteContextLoading(false);
      }
    },
    []
  );

  // ── Detect password recovery or invitation callbacks on mount
  useEffect(() => {
    let cancelled = false;
    const hashType = getAuthCallbackType(location.hash);
    const isRecoveryCallback = hashType === "recovery" || recoveryParam;

    if (isRecoveryCallback) {
      void (async () => {
        try {
          await establishRecoverySession();
          if (cancelled) {
            return;
          }
          setError(null);
          setView("setNewPassword");
          clearAuthCallbackState();
        } catch (recoveryError) {
          if (cancelled) {
            return;
          }
          setView("signIn");
          setError((recoveryError as Error).message);
        }
      })();
    }

    const isInviteCallback =
      !isRecoveryCallback && (hashType === "invite" || hashType === "signup");

    if (isInviteCallback && inviteTokenParam) {
      setIsInvitationSession(true);
      setView("acceptInvitation");
    }
    if (isInviteCallback) {
      void (async () => {
        const hasInviteContext = await hydrateInviteContext();
        if (hasInviteContext) {
          setView("acceptInvitation");
        }
      })();
    }

    // Also listen via onAuthStateChange for PASSWORD_RECOVERY and invite event
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setView("setNewPassword");
        clearAuthCallbackState();
      }
      if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && isInviteCallback && session?.user) {
        void (async () => {
          const hasInviteContext = await hydrateInviteContext(session.user);
          if (hasInviteContext) {
            setView("acceptInvitation");
          }
          clearAuthCallbackState();
        })();
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [clearAuthCallbackState, establishRecoverySession, hydrateInviteContext, inviteTokenParam, location.hash, recoveryParam]);

  // ── Lockout countdown
  useEffect(() => {
    if (!isLockedOut) return;
    const interval = setInterval(() => {
      setLockoutRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setIsLockedOut(false);
          setFailedAttempts(0);
          setCaptcha(generateCaptcha());
          setCaptchaInput("");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isLockedOut]);

  const refreshCaptcha = useCallback(() => {
    setCaptcha(generateCaptcha());
    setCaptchaInput("");
    setCaptchaError(false);
  }, []);

  const handleSignIn = async () => {
    if (view !== "signIn") return;
    // CAPTCHA check
    if (showCaptcha) {
      if (parseInt(captchaInput, 10) !== captcha.answer) {
        setCaptchaError(true);
        refreshCaptcha();
        return;
      }
      setCaptchaError(false);
    }

    const { error } = await signIn(email, password);
    if (error) {
      const newAttempts = failedAttempts + 1;
      setFailedAttempts(newAttempts);
      refreshCaptcha();

      if (newAttempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT) {
        setIsLockedOut(true);
        setLockoutRemaining(LOCKOUT_SECONDS);
        setError(`Too many failed attempts. Please wait ${LOCKOUT_SECONDS} seconds before trying again.`);
      } else {
        setError(error.message);
      }
    } else {
      navigate("/");
    }
  };

  const handleSignUp = async () => {
    if (isInvitationSession) {
      setError("Please complete your invitation setup. Organization access is pre-assigned from your invite.");
      return;
    }

    if (!organizationName.trim()) {
      setError("Please enter your organization name.");
      return;
    }
    
    // Check if organization name already exists
    setOrgNameChecking(true);
    const orgExists = await checkOrganizationNameExists(organizationName.trim());
    setOrgNameChecking(false);
    
    if (orgExists) {
      setOrgNameError("This organization name is already taken. Please choose a different name.");
      return;
    }
    setOrgNameError(null);
    
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    const { error } = await signUp(email, password, fullName, organizationName.trim());
    if (error) {
      setError(error.message);
    } else {
      setConfirmPassword("");
      setSuccessMessage("Check your email to confirm your account, then sign in.");
      setView("signIn");
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      setError("Please enter your email address.");
      return;
    }
    const { error } = await resetPassword(email);
    if (error) {
      setError(error.message);
    } else {
      setView("resetSent");
    }
  };

  const handleSetNewPassword = async () => {
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    const { error } = await updatePassword(newPassword);
    if (error) {
      setError(error.message);
    } else {
      setView("passwordChanged");
      setNewPassword("");
      setConfirmPassword("");
    }
  };

  const handleAcceptInvitation = async () => {
    if (!fullName.trim()) {
      setError("Please enter your full name.");
      return;
    }

    if (newPassword.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    const { data: userData } = await supabase.auth.getUser();
    const currentUser = userData.user;
    if (!currentUser) {
      setError("Invitation session expired. Please open the invitation link again.");
      return;
    }

    const { error: updateAuthError } = await supabase.auth.updateUser({
      password: newPassword,
      data: {
        full_name: fullName.trim(),
      },
    });

    if (updateAuthError) {
      setError(updateAuthError.message);
      return;
    }

    const { data: acceptData, error: acceptError } = await supabase.functions.invoke("accept-invitation", {
      body: {
        ...(inviteTokenParam ? { token: inviteTokenParam } : {}),
        fullName: fullName.trim(),
      },
    });

    if (acceptError || !acceptData?.success) {
      setError(acceptError?.message || acceptData?.error || "Failed to confirm invitation organization.");
      return;
    }

    setSuccessMessage("Invitation confirmed. Redirecting to your dashboard...");
    setNewPassword("");
    setConfirmPassword("");
    navigate("/");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsLoading(true);
    try {
      if (view === "signIn") await handleSignIn();
      else if (view === "signUp") await handleSignUp();
      else if (view === "forgotPassword") await handleForgotPassword();
      else if (view === "setNewPassword") await handleSetNewPassword();
      else if (view === "acceptInvitation") await handleAcceptInvitation();
    } catch {
      setError("An unexpected error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  const switchView = (next: View) => {
    if (isInvitationSession && next === "signUp") {
      return;
    }
    setView(next);
    setError(null);
    setSuccessMessage(null);
    setConfirmPassword("");
  };

  // ── Titles & descriptions per view
  const titles: Record<FullView, string> = {
    signIn: "Sign In",
    signUp: "Create Account",
    forgotPassword: "Send Reset Link",
    resetSent: "Email Sent",
    setNewPassword: "Set New Password",
    passwordChanged: "Password Updated",
    acceptInvitation: "Complete Invitation",
  };

  const descriptions: Record<FullView, string> = {
    signIn: "Sign in to your inventory management system",
    signUp: "Create your account to get started",
    forgotPassword: "Enter your email and we'll send you a reset link",
    resetSent: "Check your inbox",
    setNewPassword: "Choose a strong new password for your account",
    passwordChanged: "Your password has been updated",
    acceptInvitation: "Set your access details to join your organization workspace",
  };

  return (
    <Box className="industrial-grid" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "var(--mantine-spacing-md)", backgroundColor: "var(--mantine-color-body)" }}>
      <Card w="100%" maw={448} padding="xl" radius="md" withBorder className="glass-card">
        <Card.Section p="xl" ta="center">
          <Group justify="center" mb="md">
            <Box w={64} h={64} style={{ display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "var(--mantine-radius-xl)", backgroundColor: "var(--mantine-color-blue-filled)" }}>
              <Package className="h-8 w-8 text-primary-foreground" />
            </Box>
          </Group>
          <Text size="xl" fw={700} className="gradient-text">
            InventoryCTRL
          </Text>
          <Text size="sm" c="dimmed" mt="xs">
            {descriptions[view]}
          </Text>
        </Card.Section>

        <Card.Section px="xl" pb="xl">

          {/* ── Back button for sub-views */}
          {(view === "forgotPassword" || view === "signUp") && (
            <Group gap={4} mb="md">
              <Text
                component="button"
                type="button"
                size="sm"
                c="dimmed"
                style={{ cursor: "pointer", background: "none", border: "none", padding: 0, display: "flex", alignItems: "center", gap: 4 }}
                onClick={() => switchView("signIn")}
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Sign In
              </Text>
            </Group>
          )}

          {/* ── Reset-sent confirmation */}
          {view === "resetSent" && (
            <Stack align="center" gap="md">
              <Box p="md" style={{ borderRadius: "var(--mantine-radius-md)", backgroundColor: "var(--mantine-color-default-hover)" }}>
                <Text ta="center" size="sm" c="dimmed">
                  <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400 mx-auto mb-2" />
                  A password reset link has been sent to <strong>{email}</strong>. Please check your inbox (and spam folder).
                </Text>
              </Box>
              <Button variant="outline" fullWidth onClick={() => switchView("signIn")}>
                Back to Sign In
              </Button>
            </Stack>
          )}

          {/* ── Password changed confirmation */}
          {view === "passwordChanged" && (
            <Stack align="center" gap="md">
              <Box p="md" style={{ borderRadius: "var(--mantine-radius-md)", backgroundColor: "var(--mantine-color-green-light)", color: "var(--mantine-color-green-text)" }}>
                <Text ta="center" size="sm">
                  <PartyPopper className="h-5 w-5 mx-auto mb-2" />
                  Your password has been updated successfully! You can now sign in with your new password.
                </Text>
              </Box>
              <Button fullWidth onClick={() => switchView("signIn")}>
                Sign In
              </Button>
            </Stack>
          )}

          {/* ── Main form (all other views) */}
          {view !== "resetSent" && view !== "passwordChanged" && (
            <Stack component="form" onSubmit={handleSubmit} gap="md">

              {/* Full name & Organization name – sign up only */}
              {view === "signUp" && (
                <>
                  <TextInput
                    label="Full Name"
                    placeholder="John Doe"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    disabled={isLoading}
                    mb="md"
                  />
                  <TextInput
                    label="Organization Name"
                    placeholder="Acme Corp"
                    value={organizationName}
                    onChange={(e) => {
                      setOrganizationName(e.target.value);
                      setOrgNameError(null);
                    }}
                    required
                    disabled={isLoading || orgNameChecking}
                    error={orgNameError}
                    description={
                      orgNameChecking
                        ? "Checking if organization name is available..."
                        : !orgNameError
                          ? "This will be your company's workspace name."
                          : undefined
                    }
                    mb="md"
                  />
                </>
              )}

              {/* Email – all views except setNewPassword and invitation setup */}
              {view !== "setNewPassword" && view !== "acceptInvitation" && (
                <TextInput
                  label="Email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={isLoading || isLockedOut}
                  mb="md"
                />
              )}

              {/* Password – sign in & sign up only */}
              {(view === "signIn" || view === "signUp") && (
                <PasswordInput
                  label="Password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={isLoading || isLockedOut}
                  minLength={6}
                  mb="md"
                  rightSection={
                    view === "signIn" ? (
                      <Text
                        component="button"
                        type="button"
                        size="xs"
                        c="blue"
                        style={{ cursor: "pointer", background: "none", border: "none", padding: 0 }}
                        onClick={() => switchView("forgotPassword")}
                      >
                        Forgot?
                      </Text>
                    ) : undefined
                  }
                  rightSectionWidth="auto"
                />
              )}

              {/* Confirm Password – sign up only */}
              {view === "signUp" && (
                <Box mb="md">
                  <PasswordInput
                    label="Confirm Password"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    minLength={6}
                  />
                  {confirmPassword && (
                    <Text size="xs" mt={4} c={password === confirmPassword ? "green" : "red"} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      {password === confirmPassword ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                      {password === confirmPassword ? "Passwords match" : "Passwords do not match"}
                    </Text>
                  )}
                </Box>
              )}

              {/* New password fields – setNewPassword view */}
              {view === "setNewPassword" && (
                <>
                  <PasswordInput
                    label="New Password"
                    placeholder="••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    minLength={6}
                    mb="md"
                    leftSection={<KeyRound className="h-4 w-4 text-blue-600" />}
                  />
                  <Box mb="md">
                    <PasswordInput
                      label="Confirm New Password"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      disabled={isLoading}
                      minLength={6}
                    />
                    {confirmPassword && (
                      <Text size="xs" mt={4} c={newPassword === confirmPassword ? "green" : "red"} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        {newPassword === confirmPassword ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                        {newPassword === confirmPassword ? "Passwords match" : "Passwords do not match"}
                      </Text>
                    )}
                  </Box>
                </>
              )}

              {/* Invitation setup fields */}
              {view === "acceptInvitation" && (
                <>
                  <Box p="sm" mb="md" style={{ borderRadius: "var(--mantine-radius-md)", border: "1px solid var(--mantine-color-default-border)", backgroundColor: "var(--mantine-color-default-hover)" }}>
                    <Stack gap="xs">
                      <Group gap="xs">
                        <Mail className="h-4 w-4 text-blue-600" />
                        <Text size="sm" fw={500}>{invitationEmail || email || "Invited account"}</Text>
                      </Group>
                      <Group gap="xs">
                        <Building2 className="h-4 w-4" />
                        <Text size="sm" c="dimmed">Organization: {invitationOrgName || "Your Organization"}</Text>
                      </Group>
                      <Group gap="xs">
                        <UserCircle2 className="h-4 w-4" />
                        <Text size="sm" c="dimmed">Invited by: {invitedByName || "Organization Admin"}</Text>
                      </Group>
                      {invitedRole && (
                        <Text size="xs" c="dimmed">
                          Assigned role: <strong>{invitedRole.replace("_", " ")}</strong>
                        </Text>
                      )}
                    </Stack>
                  </Box>

                  <TextInput
                    label="Full Name"
                    placeholder="Your full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    disabled={isLoading || isInviteContextLoading}
                    mb="md"
                  />
                  <PasswordInput
                    label="Create Password"
                    placeholder="••••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    disabled={isLoading || isInviteContextLoading}
                    minLength={10}
                    description="Minimum 10 characters."
                    mb="md"
                  />
                  <Box mb="md">
                    <PasswordInput
                      label="Confirm Password"
                      placeholder="••••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      disabled={isLoading || isInviteContextLoading}
                      minLength={10}
                    />
                    {confirmPassword && (
                      <Text size="xs" mt={4} c={newPassword === confirmPassword ? "green" : "red"}>
                        {newPassword === confirmPassword ? "✓ Passwords match" : "✗ Passwords do not match"}
                      </Text>
                    )}
                  </Box>
                  {isInviteContextLoading && (
                    <Text size="xs" c="dimmed">Loading invitation details...</Text>
                  )}
                </>
              )}

              {/* ── CAPTCHA (appears after 3 failed login attempts) */}
              {showCaptcha && !isLockedOut && (
                <Box p="sm" mb="md" style={{ borderRadius: "var(--mantine-radius-md)", border: "1px solid var(--mantine-color-default-border)", backgroundColor: "var(--mantine-color-default-hover)" }}>
                  <Group gap="xs" mb="xs">
                    <ShieldAlert className="h-4 w-4 text-yellow-500" />
                    <Text size="sm" fw={500} c="dimmed">Security Check</Text>
                  </Group>
                  <Text size="sm" mb="sm">
                    What is <strong>{captcha.a} {captcha.op} {captcha.b}</strong>?
                  </Text>
                  <TextInput
                    type="number"
                    placeholder="Your answer"
                    value={captchaInput}
                    onChange={(e) => {
                      setCaptchaInput(e.target.value);
                      setCaptchaError(false);
                    }}
                    disabled={isLoading}
                    required
                    error={captchaError ? "Incorrect answer. A new challenge has been generated." : undefined}
                  />
                </Box>
              )}

              {/* ── Lockout banner */}
              {isLockedOut && (
                <Box p="sm" mb="md" style={{ borderRadius: "var(--mantine-radius-md)", backgroundColor: "var(--mantine-color-red-light)", color: "var(--mantine-color-red-text)" }}>
                  <Group gap="xs">
                    <Timer className="h-4 w-4 shrink-0" />
                    <Text size="sm">
                      Account temporarily locked. Try again in <strong>{lockoutRemaining}s</strong>.
                    </Text>
                  </Group>
                </Box>
              )}

              {/* Success message */}
              {successMessage && (
                <Box p="sm" mb="md" style={{ borderRadius: "var(--mantine-radius-md)", backgroundColor: "var(--mantine-color-green-light)", color: "var(--mantine-color-green-text)" }}>
                  <Text size="sm">{successMessage}</Text>
                </Box>
              )}

              {/* Error message */}
              {error && !isLockedOut && (
                <Box p="sm" mb="md" style={{ borderRadius: "var(--mantine-radius-md)", backgroundColor: "var(--mantine-color-red-light)", color: "var(--mantine-color-red-text)" }}>
                  <Text size="sm">{error}</Text>
                </Box>
              )}

              {/* Submit button */}
              <Button
                type="submit"
                fullWidth
                disabled={isLoading || isLockedOut || isInviteContextLoading}
                loading={isLoading}
              >
                {titles[view]}
              </Button>
            </Stack>
          )}

          {/* ── Footer links */}
          {view === "signIn" && !isInvitationSession && !isInviteContextLoading && (
            <Text ta="center" size="sm" mt="xl">
              <Text span c="dimmed">Don't have an account?</Text>{" "}
              <Text
                component="button"
                type="button"
                size="sm"
                c="blue"
                fw={500}
                style={{ cursor: "pointer", background: "none", border: "none", padding: 0 }}
                onClick={() => switchView("signUp")}
                disabled={isLoading}
              >
                Sign Up
              </Text>
            </Text>
          )}

          {view === "signUp" && (
            <Text ta="center" size="sm" mt="xl">
              <Text span c="dimmed">Already have an account?</Text>{" "}
              <Text
                component="button"
                type="button"
                size="sm"
                c="blue"
                fw={500}
                style={{ cursor: "pointer", background: "none", border: "none", padding: 0 }}
                onClick={() => switchView("signIn")}
                disabled={isLoading}
              >
                Sign In
              </Text>
            </Text>
          )}

          {/* ── Legal links */}
          <Group justify="center" gap="xs" mt="md">
            <Link to="/legal/terms" style={{ fontSize: "var(--mantine-font-size-xs)", color: "var(--mantine-color-dimmed)" }}>
              Terms and Conditions
            </Link>
            <span aria-hidden="true" style={{ fontSize: "var(--mantine-font-size-xs)", color: "var(--mantine-color-dimmed)" }}>&middot;</span>
            <Link to="/legal/privacy" style={{ fontSize: "var(--mantine-font-size-xs)", color: "var(--mantine-color-dimmed)" }}>
              Privacy Policy
            </Link>
          </Group>
        </Card.Section>
      </Card>
    </Box>
  );
}
