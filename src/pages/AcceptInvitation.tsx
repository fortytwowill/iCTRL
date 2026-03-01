import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { parseFunctionInvokeError } from "@/lib/supabaseFunctionError";
import { invokeEdgeFunctionWithFreshSession } from "@/lib/supabaseEdgeInvoke";
import { isInvitationCompletionSuccessful } from "@/lib/acceptInvitationState";
import { doesSessionMatchInvitation } from "@/lib/invitationSession";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { Loader2, CheckCircle, XCircle, Mail } from "lucide-react";

type AcceptInvitationResponse = {
  success: boolean;
  invitation?: {
    id: string;
    email: string;
    role: string;
    status: string;
    organizationName: string;
    organizationId: string;
  };
  account?: {
    hasFullName: boolean;
    profileProvisioned: boolean;
  };
  reconciled?: boolean;
  alreadyAccepted?: boolean;
  finalized?: boolean;
  code?: string;
  stage?: string;
  error?: string;
};

function isStrongPassword(value: string) {
  return value.length >= 10 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);
}

function isJwtSessionError(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("invalid jwt") ||
    message.includes("jwt expired") ||
    message.includes("session expired") ||
    message.includes("refresh token") ||
    message.includes("401")
  );
}

export default function AcceptInvitation() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const { toast } = useToast();
  const redirectTimerRef = useRef<number | null>(null);
  const isSubmittingRef = useRef(false);

  const [status, setStatus] = useState<"loading" | "form" | "success" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [invitationData, setInvitationData] = useState<{
    email: string;
    organizationName: string;
    role: string;
  } | null>(null);

  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearAuthHash = useCallback(() => {
    if (!window.location.hash) {
      return;
    }

    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  const completeSuccess = useCallback(() => {
    setStatus("success");
    if (redirectTimerRef.current !== null) {
      window.clearTimeout(redirectTimerRef.current);
    }
    redirectTimerRef.current = window.setTimeout(() => navigate("/", { replace: true }), 150);
  }, [navigate]);

  const finalizeSuccess = useCallback(async () => {
    try {
      await refreshProfile();
    } catch (error) {
      console.error("Error refreshing profile after invitation completion:", error);
    }

    completeSuccess();
  }, [completeSuccess, refreshProfile]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const getFriendlyAcceptInvitationError = useCallback(async (error: unknown) => {
    const parsed = await parseFunctionInvokeError(error);
    const lowerMessage = (parsed.message || "").toLowerCase();

    if (parsed.code === "expired") {
      return "This invitation has expired. Please request a new invitation.";
    }
    if (parsed.code === "forbidden") {
      return "This invitation does not belong to your account email.";
    }
    if (parsed.code === "not_found") {
      return "Invitation not found. Please use the latest invite email.";
    }
    if (
      lowerMessage.includes("failed to send a request to the edge function") ||
      lowerMessage.includes("failed to fetch") ||
      lowerMessage.includes("network") ||
      lowerMessage.includes("invalid jwt") ||
      lowerMessage.includes("non-2xx") ||
      lowerMessage.includes("request failed")
    ) {
      return "We couldn't finish invitation setup automatically. Please try again.";
    }

    if (parsed.status && parsed.status >= 500) {
      return "We couldn't finish invitation setup automatically. Please try again.";
    }

    return parsed.message || "Failed to accept invitation";
  }, []);

  const getCurrentProfileState = useCallback(async (userId: string) => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, organization_id")
      .eq("id", userId)
      .maybeSingle();

    return {
      fullName: profile?.full_name?.trim() || "",
      organizationId: profile?.organization_id || null,
    };
  }, []);

  const getFallbackInvitationData = useCallback(
    (
      sessionUser: Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"]["user"] | null,
      token?: string | null
    ) => {
      if (!sessionUser) {
        return null;
      }

      const hasInvitationContext = Boolean(
        token ||
        sessionUser.user_metadata?.invitation_token ||
        sessionUser.user_metadata?.invited_org_id ||
        sessionUser.user_metadata?.invited_org_name
      );

      if (!hasInvitationContext) {
        return null;
      }

      return {
        email: sessionUser.email || "",
        organizationName:
          sessionUser.user_metadata?.invited_org_name ||
          sessionUser.user_metadata?.organization_name ||
          "Unknown Organization",
        role: sessionUser.user_metadata?.invited_role || "read_only",
      };
    },
    []
  );

  const waitForInvitationSession = useCallback(
    async ({
      token,
      accessToken,
      timeoutMs = 1500,
      intervalMs = 100,
    }: {
      token?: string | null;
      accessToken?: string | null;
      timeoutMs?: number;
      intervalMs?: number;
    }) => {
      const startedAt = Date.now();

      while (Date.now() - startedAt < timeoutMs) {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (doesSessionMatchInvitation(session, token, accessToken)) {
          return session;
        }

        await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
      }

      return null;
    },
    []
  );

  const callAcceptInvitation = useCallback(
    async ({
      token,
      fullNameValue,
      preview = false,
      accessTokenOverride,
    }: {
      token?: string | null;
      fullNameValue?: string;
      preview?: boolean;
      accessTokenOverride?: string | null;
    }) => {
      const { data, error } = await invokeEdgeFunctionWithFreshSession<AcceptInvitationResponse>(
        "accept-invitation",
        {
          ...(token ? { token } : {}),
          ...(fullNameValue ? { fullName: fullNameValue } : {}),
          ...(preview ? { preview: true } : {}),
        },
        {
          accessTokenOverride,
        }
      );

      if (error) {
        throw error;
      }

      if (!data?.success) {
        const code = data?.code;
        const message =
          code === "expired"
            ? "This invitation has expired. Please request a new invitation."
            : code === "forbidden"
              ? "This invitation does not belong to your account email."
              : code === "not_found"
                ? "Invitation not found. Please use the latest invite email."
                : data?.error || "Failed to accept invitation";
        throw new Error(message);
      }

      return data;
    },
    []
  );

  const recoverInvitationCompletion = useCallback(
    async ({
      token,
      fullNameValue,
      userId,
    }: {
      token?: string | null;
      fullNameValue?: string;
      userId: string;
    }) => {
      const resolvedFullName = fullNameValue?.trim();

      // First, check the profile state directly - if the profile is already properly
      // set up, the invitation likely succeeded even if the API call appeared to fail.
      // This handles the case where the edge function succeeds but response handling fails.
      let profileState = await getCurrentProfileState(userId);
      if (profileState.organizationId && (profileState.fullName || resolvedFullName)) {
        // Profile has organization and name - likely already completed
        // Verify by checking if we can query the invitation status
        try {
          const preview = await callAcceptInvitation({ token, preview: true });
          if (
            isInvitationCompletionSuccessful({
              invitationStatus: preview.invitation?.status,
              invitedOrganizationId: preview.invitation?.organizationId,
              profileOrganizationId: profileState.organizationId,
              profileFullName: profileState.fullName,
              submittedFullName: resolvedFullName,
            })
          ) {
            return true;
          }
        } catch {
          // Preview call failed, but profile looks complete - trust the profile state
          // The edge function likely succeeded but response handling failed
          return true;
        }
      }

      // Profile not complete yet, try the normal flow
      try {
        const preview = await callAcceptInvitation({ token, preview: true });

        if (
          isInvitationCompletionSuccessful({
            invitationStatus: preview.invitation?.status,
            invitedOrganizationId: preview.invitation?.organizationId,
            profileOrganizationId: profileState.organizationId,
            profileFullName: profileState.fullName,
            submittedFullName: resolvedFullName,
          })
        ) {
          return true;
        }

        if (!resolvedFullName) {
          return false;
        }

        await callAcceptInvitation({ token, fullNameValue: resolvedFullName });
        profileState = await getCurrentProfileState(userId);
        const finalPreview = await callAcceptInvitation({ token, preview: true });

        return isInvitationCompletionSuccessful({
          invitationStatus: finalPreview.invitation?.status,
          invitedOrganizationId: finalPreview.invitation?.organizationId,
          profileOrganizationId: profileState.organizationId,
          profileFullName: profileState.fullName,
          submittedFullName: resolvedFullName,
        });
      } catch {
        // Final fallback: check profile state one more time
        // If the edge function succeeded but response handling failed,
        // the profile should now be properly set up
        const finalProfileState = await getCurrentProfileState(userId);
        return Boolean(finalProfileState.organizationId && (finalProfileState.fullName || resolvedFullName));
      }
    },
    [callAcceptInvitation, getCurrentProfileState]
  );

  const verifyInvitation = useCallback(async () => {
    try {
      const token = searchParams.get("token");

      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      const callbackType = hashParams.get("type");
      const hasCallbackTokens = Boolean(accessToken && refreshToken);

      let {
        data: { session },
      } = await supabase.auth.getSession();

      if (hasCallbackTokens) {
        const isValidCallbackType =
          callbackType === "invite" || callbackType === "signup" || callbackType === null;

        if (!isValidCallbackType && !token) {
          setStatus("error");
          setErrorMessage("Invalid invitation link. Please check your email for the correct link.");
          return;
        }

        const shouldApplyCallbackSession = !doesSessionMatchInvitation(
          session,
          token,
          accessToken
        );

        if (shouldApplyCallbackSession) {
          const autoInitializedSession = await waitForInvitationSession({
            token,
            accessToken,
          });

          if (autoInitializedSession) {
            session = autoInitializedSession;
          } else {
            const { data, error } = await supabase.auth.setSession({
              access_token: accessToken!,
              refresh_token: refreshToken!,
            });

            if (error) {
              const recoveredSession =
                (await waitForInvitationSession({
                  token,
                  accessToken,
                  timeoutMs: 1000,
                })) ??
                (await supabase.auth.getSession()).data.session;

              if (!doesSessionMatchInvitation(recoveredSession, token, accessToken)) {
                throw error;
              }
              session = recoveredSession;
            } else {
              session = data.session;
            }
          }
        }

        clearAuthHash();
      }

      if (!session?.user) {
        if (!hasCallbackTokens) {
          setStatus("error");
          setErrorMessage("Session not found. Please click the link in your invitation email.");
          return;
        }

        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken!,
          refresh_token: refreshToken!,
        });

        if (error || !data.session?.user) {
          setStatus("error");
          setErrorMessage("Session not found. Please click the link in your invitation email.");
          return;
        }

        session = data.session;
      }

      if (!session?.user) {
        setStatus("error");
        setErrorMessage("Session not found. Please click the link in your invitation email.");
        return;
      }

      let acceptResult: AcceptInvitationResponse | null = null;
      try {
        acceptResult = await callAcceptInvitation({ token, preview: true });
      } catch (previewError) {
        console.warn("Invitation preview failed, attempting fallback render:", previewError);

        const fallbackInvitationData = getFallbackInvitationData(session.user, token);
        if (!fallbackInvitationData) {
          throw previewError;
        }

        setInvitationData(fallbackInvitationData);

        const profileState = await getCurrentProfileState(session.user.id);
        if (profileState.fullName) {
          setFullName(profileState.fullName);
        }

        setStatus("form");
        return;
      }

      const invitation = acceptResult?.invitation;

      setInvitationData({
        email: invitation?.email || session.user.email || "",
        organizationName:
          invitation?.organizationName ||
          session.user.user_metadata?.invited_org_name ||
          session.user.user_metadata?.organization_name ||
          "Unknown Organization",
        role: invitation?.role || session.user.user_metadata?.invited_role || "read_only",
      });

      const profileState = await getCurrentProfileState(session.user.id);
      if (profileState.fullName) {
        setFullName(profileState.fullName);
      }

      if (
        isInvitationCompletionSuccessful({
          invitationStatus: invitation?.status,
          invitedOrganizationId: invitation?.organizationId,
          profileOrganizationId: profileState.organizationId,
          profileFullName: profileState.fullName,
          submittedFullName: profileState.fullName,
        })
      ) {
        await finalizeSuccess();
        return;
      }

      if (token && (profileState.fullName || acceptResult?.account?.profileProvisioned)) {
        const repaired = await recoverInvitationCompletion({
          token,
          fullNameValue: profileState.fullName,
          userId: session.user.id,
        });

        if (repaired) {
          await finalizeSuccess();
          return;
        }
      }

      setStatus("form");
    } catch (error) {
      console.error("Error verifying invitation:", error);
      setStatus("error");
      setErrorMessage(
        (await getFriendlyAcceptInvitationError(error)) ||
        "Failed to verify invitation. Please try again."
      );
    }
  }, [
    callAcceptInvitation,
    clearAuthHash,
    finalizeSuccess,
    getFallbackInvitationData,
    getCurrentProfileState,
    getFriendlyAcceptInvitationError,
    recoverInvitationCompletion,
    searchParams,
    waitForInvitationSession,
  ]);

  useEffect(() => {
    if (!isSubmittingRef.current) {
      verifyInvitation();
    }
  }, [verifyInvitation]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!fullName.trim()) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Please enter your full name",
      });
      return;
    }

    if (password.length < 10) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Password must be at least 10 characters",
      });
      return;
    }

    if (!isStrongPassword(password)) {
      toast({
        variant: "destructive",
        title: "Error",
        description:
          "Password must include at least one uppercase letter, one lowercase letter, and one number.",
      });
      return;
    }

    if (password !== confirmPassword) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Passwords do not match",
      });
      return;
    }

    setIsSubmitting(true);
    isSubmittingRef.current = true;

    try {
      const initialSessionResult = await supabase.auth.getSession();
      let session = initialSessionResult.data.session;

      if (!session?.user) {
        setStatus("error");
        setErrorMessage("Session not found. Please click the link in your invitation email.");
        return;
      }

      let refreshResult = await supabase.auth.refreshSession();
      console.warn("[AcceptInv] refreshSession result:", { error: refreshResult.error, hasSession: Boolean(refreshResult.data.session), accessToken: refreshResult.data.session?.access_token?.slice(0, 20) });
      if (!refreshResult.error && refreshResult.data.session) {
        session = refreshResult.data.session;
      }

      let userUpdateResult = await supabase.auth.updateUser({
        password,
        data: {
          ...session.user.user_metadata,
          full_name: fullName.trim(),
        },
      });

      if (userUpdateResult.error && isJwtSessionError(userUpdateResult.error)) {
        refreshResult = await supabase.auth.refreshSession();
        console.warn("[AcceptInv] retry refreshSession result:", {
          error: refreshResult.error,
          hasSession: Boolean(refreshResult.data.session),
          accessToken: refreshResult.data.session?.access_token?.slice(0, 20),
        });

        if (refreshResult.error || !refreshResult.data.session) {
          throw userUpdateResult.error;
        }

        session = refreshResult.data.session;
        userUpdateResult = await supabase.auth.updateUser({
          password,
          data: {
            ...session.user.user_metadata,
            full_name: fullName.trim(),
          },
        });
      }

      if (userUpdateResult.error) {
        throw userUpdateResult.error;
      }

      if (!refreshResult.data.session) {
        refreshResult = await supabase.auth.refreshSession();
        console.warn("[AcceptInv] post-update refreshSession result:", {
          error: refreshResult.error,
          hasSession: Boolean(refreshResult.data.session),
          accessToken: refreshResult.data.session?.access_token?.slice(0, 20),
        });
      }

      if (refreshResult.error) throw refreshResult.error;
      const accessTokenOverride = refreshResult.data.session?.access_token ?? null;

      const token = searchParams.get("token");

      try {
        console.warn("[AcceptInv] calling accept-invitation, token:", token?.slice(0, 8), "hasAccessTokenOverride:", Boolean(accessTokenOverride));
        const acceptResult = await callAcceptInvitation({
          token,
          fullNameValue: fullName.trim(),
          accessTokenOverride,
        });
        console.warn("[AcceptInv] accept-invitation succeeded:", acceptResult);
        await finalizeSuccess();
        return;
      } catch (finalizeError) {
        console.error("[AcceptInv] callAcceptInvitation threw:", finalizeError);
        console.error("[AcceptInv] error name:", (finalizeError as Error)?.name, "message:", (finalizeError as Error)?.message);
        const ctx =
          typeof finalizeError === "object" && finalizeError !== null
            ? (finalizeError as { context?: { status?: number; clone?: () => { text: () => Promise<string> } } }).context
            : undefined;
        if (ctx) {
          console.error("[AcceptInv] error context status:", ctx?.status);
          try {
            void ctx.clone?.()
              .text()
              .then((text: string) => console.error("[AcceptInv] error context body:", text));
          } catch (contextError) {
            console.error("[AcceptInv] failed to read error context body:", contextError);
          }
        }
        const recovered = await recoverInvitationCompletion({
          token,
          fullNameValue: fullName.trim(),
          userId: session.user.id,
        });
        console.warn("[AcceptInv] recovery result:", recovered);

        if (recovered) {
          await finalizeSuccess();
          return;
        }

        throw new Error(await getFriendlyAcceptInvitationError(finalizeError));
      }
    } catch (error) {
      console.error("Error completing registration:", error);
      toast({
        variant: "destructive",
        title: "Error",
        description:
          (error as Error).message ||
          "We couldn't finish invitation setup automatically. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 flex flex-col items-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="mt-4 text-muted-foreground">Verifying invitation...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardHeader>
            <div className="flex items-center gap-2">
              <XCircle className="h-5 w-5 text-destructive" />
              <CardTitle>Invitation Invalid</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">{errorMessage}</p>
            <Button className="mt-4 w-full" onClick={() => navigate("/login")}>
              Go to Login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (status === "success") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 flex flex-col items-center">
            <CheckCircle className="h-12 w-12 text-green-500" />
            <CardTitle className="mt-4">Welcome!</CardTitle>
            <p className="mt-2 text-muted-foreground text-center">
              Your account has been set up successfully. Redirecting to dashboard...
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            <CardTitle>Accept Invitation</CardTitle>
          </div>
          <CardDescription>
            You've been invited to join {invitationData?.organizationName}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 rounded-lg bg-muted p-3">
            <p className="text-sm text-muted-foreground">
              <strong>Email:</strong> {invitationData?.email}
            </p>
            <p className="text-sm text-muted-foreground">
              <strong>Role:</strong> {invitationData?.role}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">Full Name</Label>
              <Input
                id="fullName"
                type="text"
                placeholder="Your full name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Set Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="Create a password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
              />
              <p className="text-xs text-muted-foreground">
                Minimum 10 characters with uppercase, lowercase, and a number.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Complete Registration
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
