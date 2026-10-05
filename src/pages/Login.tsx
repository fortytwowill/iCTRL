import { useState, useEffect, useCallback } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { Package, Loader2, ArrowLeft, ShieldAlert, Timer, KeyRound, Mail, Building2, UserCircle2, CheckCircle2, Check, X, PartyPopper } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { getAuthCallbackType } from "@/lib/authUrls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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
  const trialExpiredParam = searchParams.get("trial") === "expired";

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
    <div className="min-h-screen flex items-center justify-center bg-background industrial-grid p-4">
      <Card className="w-full max-w-md glass-card">
        <CardHeader className="space-y-4 text-center">
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary">
              <Package className="h-8 w-8 text-primary-foreground" />
            </div>
          </div>
          <div>
            <CardTitle className="text-2xl font-bold gradient-text">
              InventoryCTRL
            </CardTitle>
            <CardDescription className="mt-2">
              {descriptions[view]}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          {view === "signIn" && trialExpiredParam && (
            <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive space-y-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>Your free trial has expired. Your account is locked until you subscribe.</span>
              </div>
              <Link to="/subscribe" className="inline-flex text-sm font-semibold underline">
                Go to Subscription Page
              </Link>
            </div>
          )}

          {/* ── Back button for sub-views */}
          {(view === "forgotPassword" || view === "signUp") && (
            <button
              type="button"
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
              onClick={() => switchView("signIn")}
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Sign In
            </button>
          )}

          {/* ── Reset-sent confirmation */}
          {view === "resetSent" && (
            <div className="space-y-4 text-center">
              <div className="text-sm text-muted-foreground bg-muted p-4 rounded-md">
                <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400 mx-auto mb-2" />
                A password reset link has been sent to <strong>{email}</strong>. Please check your inbox (and spam folder).
              </div>
              <Button variant="outline" className="w-full" onClick={() => switchView("signIn")}>
                Back to Sign In
              </Button>
            </div>
          )}

          {/* ── Password changed confirmation */}
          {view === "passwordChanged" && (
            <div className="space-y-4 text-center">
              <div className="text-sm text-green-700 bg-green-100 dark:bg-green-900/30 dark:text-green-400 p-4 rounded-md">
                <PartyPopper className="h-5 w-5 mx-auto mb-2" />
                Your password has been updated successfully! You can now sign in with your new password.
              </div>
              <Button className="w-full" onClick={() => switchView("signIn")}>
                Sign In
              </Button>
            </div>
          )}

          {/* ── Main form (all other views) */}
          {view !== "resetSent" && view !== "passwordChanged" && (
            <form onSubmit={handleSubmit} className="space-y-4">

              {/* Full name & Organization name – sign up only */}
              {view === "signUp" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Full Name</Label>
                    <Input
                      id="fullName"
                      type="text"
                      placeholder="John Doe"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      disabled={isLoading}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="organizationName">Organization Name</Label>
                    <Input
                      id="organizationName"
                      type="text"
                      placeholder="Acme Corp"
                      value={organizationName}
                      onChange={(e) => {
                        setOrganizationName(e.target.value);
                        setOrgNameError(null);
                      }}
                      required
                      disabled={isLoading || orgNameChecking}
                    />
                    {orgNameChecking && (
                      <p className="text-xs text-muted-foreground">
                        Checking if organization name is available...
                      </p>
                    )}
                    {orgNameError && (
                      <p className="text-xs text-destructive">
                        {orgNameError}
                      </p>
                    )}
                    {!orgNameError && !orgNameChecking && (
                      <p className="text-xs text-muted-foreground">
                        This will be your company's workspace name.
                      </p>
                    )}
                  </div>
                </>
              )}

              {/* Email – all views except setNewPassword and invitation setup */}
              {view !== "setNewPassword" && view !== "acceptInvitation" && (
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={isLoading || isLockedOut}
                  />
                </div>
              )}

              {/* Password – sign in & sign up only */}
              {(view === "signIn" || view === "signUp") && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    {view === "signIn" && (
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-sm"
                        onClick={() => switchView("forgotPassword")}
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <Input
                    id="password"
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={isLoading || isLockedOut}
                    minLength={6}
                  />
                </div>
              )}

              {/* Confirm Password – sign up only */}
              {view === "signUp" && (
                <div className="space-y-2">
                  <Label htmlFor="confirmPasswordSignUp">Confirm Password</Label>
                  <Input
                    id="confirmPasswordSignUp"
                    type="password"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    minLength={6}
                  />
                  {/* Live match indicator */}
                  {confirmPassword && (
                    <p className={`text-xs flex items-center gap-1 ${password === confirmPassword ? "text-green-600 dark:text-green-400" : "text-destructive"}`}>
                      {password === confirmPassword ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                      {password === confirmPassword ? "Passwords match" : "Passwords do not match"}
                    </p>
                  )}
                </div>
              )}

              {/* New password fields – setNewPassword view */}
              {view === "setNewPassword" && (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 mb-1">
                      <KeyRound className="h-4 w-4 text-primary" />
                      <Label htmlFor="newPassword">New Password</Label>
                    </div>
                    <Input
                      id="newPassword"
                      type="password"
                      placeholder="••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      disabled={isLoading}
                      minLength={6}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirmPassword">Confirm New Password</Label>
                    <Input
                      id="confirmPassword"
                      type="password"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      disabled={isLoading}
                      minLength={6}
                    />
                    {/* Live match indicator */}
                    {confirmPassword && (
                      <p className={`text-xs flex items-center gap-1 ${newPassword === confirmPassword ? "text-green-600 dark:text-green-400" : "text-destructive"}`}>
                        {newPassword === confirmPassword ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                        {newPassword === confirmPassword ? "Passwords match" : "Passwords do not match"}
                      </p>
                    )}
                  </div>
                </>
              )}

              {/* Invitation setup fields */}
              {view === "acceptInvitation" && (
                <>
                  <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <Mail className="h-4 w-4 text-primary" />
                      <span>{invitationEmail || email || "Invited account"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Building2 className="h-4 w-4" />
                      <span>Organization: {invitationOrgName || "Your Organization"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <UserCircle2 className="h-4 w-4" />
                      <span>Invited by: {invitedByName || "Organization Admin"}</span>
                    </div>
                    {invitedRole && (
                      <p className="text-xs text-muted-foreground">
                        Assigned role: <strong>{invitedRole.replace("_", " ")}</strong>
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="inviteFullName">Full Name</Label>
                    <Input
                      id="inviteFullName"
                      type="text"
                      placeholder="Your full name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      disabled={isLoading || isInviteContextLoading}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invitePassword">Create Password</Label>
                    <Input
                      id="invitePassword"
                      type="password"
                      placeholder="••••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      disabled={isLoading || isInviteContextLoading}
                      minLength={10}
                    />
                    <p className="text-xs text-muted-foreground">Minimum 10 characters.</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="inviteConfirmPassword">Confirm Password</Label>
                    <Input
                      id="inviteConfirmPassword"
                      type="password"
                      placeholder="••••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      disabled={isLoading || isInviteContextLoading}
                      minLength={10}
                    />
                    {confirmPassword && (
                      <p className={`text-xs ${newPassword === confirmPassword ? "text-green-600 dark:text-green-400" : "text-destructive"}`}>
                        {newPassword === confirmPassword ? "✓ Passwords match" : "✗ Passwords do not match"}
                      </p>
                    )}
                  </div>
                  {isInviteContextLoading && (
                    <div className="text-xs text-muted-foreground">Loading invitation details...</div>
                  )}
                </>
              )}

              {/* ── CAPTCHA (appears after 3 failed login attempts) */}
              {showCaptcha && !isLockedOut && (
                <div className="space-y-2 rounded-md border border-border bg-muted/50 p-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <ShieldAlert className="h-4 w-4 text-yellow-500" />
                    Security Check
                  </div>
                  <p className="text-sm">
                    What is{" "}
                    <strong>
                      {captcha.a} {captcha.op} {captcha.b}
                    </strong>
                    ?
                  </p>
                  <Input
                    type="number"
                    placeholder="Your answer"
                    value={captchaInput}
                    onChange={(e) => {
                      setCaptchaInput(e.target.value);
                      setCaptchaError(false);
                    }}
                    disabled={isLoading}
                    required
                  />
                  {captchaError && (
                    <p className="text-xs text-destructive">
                      Incorrect answer. A new challenge has been generated.
                    </p>
                  )}
                </div>
              )}

              {/* ── Lockout banner */}
              {isLockedOut && (
                <div className="flex items-center gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                  <Timer className="h-4 w-4 shrink-0" />
                  <span>
                    Account temporarily locked. Try again in{" "}
                    <strong>{lockoutRemaining}s</strong>.
                  </span>
                </div>
              )}

              {/* Success message */}
              {successMessage && (
                <div className="text-sm text-green-700 bg-green-100 dark:bg-green-900/30 dark:text-green-400 p-3 rounded-md">
                  {successMessage}
                </div>
              )}

              {/* Error message */}
              {error && !isLockedOut && (
                <div className="text-sm text-destructive bg-destructive/10 p-3 rounded-md">
                  {error}
                </div>
              )}

              {/* Submit button */}
              <Button
                type="submit"
                className="w-full"
                disabled={isLoading || isLockedOut || isInviteContextLoading}
              >
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {titles[view]}
              </Button>
            </form>
          )}

          {/* ── Footer links */}
          {view === "signIn" && !isInvitationSession && !isInviteContextLoading && (
            <div className="mt-6 text-center text-sm">
              <span className="text-muted-foreground">Don't have an account?</span>{" "}
              <button
                type="button"
                className="text-primary hover:underline font-medium cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-sm"
                onClick={() => switchView("signUp")}
                disabled={isLoading}
              >
                Sign Up
              </button>
            </div>
          )}

          {view === "signUp" && (
            <div className="mt-6 text-center text-sm">
              <span className="text-muted-foreground">Already have an account?</span>{" "}
              <button
                type="button"
                className="text-primary hover:underline font-medium cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-sm"
                onClick={() => switchView("signIn")}
                disabled={isLoading}
              >
                Sign In
              </button>
            </div>
          )}

          {/* ── Legal links */}
          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Link to="/legal/terms" className="hover:text-foreground transition-colors">
              Terms and Conditions
            </Link>
            <span aria-hidden="true">&middot;</span>
            <Link to="/legal/privacy" className="hover:text-foreground transition-colors">
              Privacy Policy
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
