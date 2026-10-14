import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { invokeEdgeFunctionWithFreshSession } from "@/lib/supabaseEdgeInvoke";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import {
  Loader2,
  CheckCircle,
  XCircle,
  Mail,
  UserCircle,
  Building2,
  Shield,
} from "lucide-react";
import { trackInvitationAccepted } from "@/lib/analytics";

type InvitationPreview = {
  id: string;
  email: string;
  role: string;
  status: string;
  organizationName: string;
  organizationId: string;
  invitedByName: string;
};

type AcceptInvitationResponse = {
  success: boolean;
  invitation?: InvitationPreview;
  code?: string;
  error?: string;
};

function isStrongPassword(value: string) {
  return (
    value.length >= 10 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /\d/.test(value)
  );
}

const roleDisplayNames: Record<string, string> = {
  admin: "Admin",
  user: "User",
  read_only: "Read Only",
  master_admin: "Master Admin",
};

export default function AcceptInvitation() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const { toast } = useToast();
  const redirectTimerRef = useRef<number | null>(null);

  const [status, setStatus] = useState<
    "loading" | "form" | "submitting" | "success" | "error"
  >("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [invitationData, setInvitationData] =
    useState<InvitationPreview | null>(null);

  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Cleanup redirect timer on unmount
  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const callAcceptInvitation = useCallback(
    async (body: Record<string, unknown>) => {
      const { data, error } =
        await invokeEdgeFunctionWithFreshSession<AcceptInvitationResponse>(
          "accept-invitation",
          body,
        );

      if (error) throw error;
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
    [],
  );

  // On mount: establish session and load invitation preview
  useEffect(() => {
    let cancelled = false;

    const verifyInvitation = async () => {
      try {
        const token = searchParams.get("token");

        // Handle Supabase auth callback hash (from email link)
        const hashParams = new URLSearchParams(
          window.location.hash.substring(1),
        );
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) {
            console.warn("Failed to set session from hash tokens:", error);
          }
          // Clean the hash from URL
          window.history.replaceState(
            null,
            "",
            window.location.pathname + window.location.search,
          );
        }

        // Get current session
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.user) {
          setStatus("error");
          setErrorMessage(
            "Session not found. Please click the link in your invitation email.",
          );
          return;
        }

        if (cancelled) return;

        // Load invitation preview from edge function
        const preview = await callAcceptInvitation({
          ...(token ? { token } : {}),
          preview: true,
        });

        if (cancelled) return;

        if (preview.invitation) {
          setInvitationData(preview.invitation);
        }

        // If already accepted, redirect straight to dashboard
        if (preview.invitation?.status === "accepted") {
          try {
            await refreshProfile();
          } catch {
            // ignore
          }
          setStatus("success");
          redirectTimerRef.current = window.setTimeout(
            () => navigate("/", { replace: true }),
            150,
          );
          return;
        }

        setStatus("form");
      } catch (error) {
        console.error("Error verifying invitation:", error);
        if (!cancelled) {
          setStatus("error");
          setErrorMessage(
            (error as Error).message ||
            "Failed to verify invitation. Please try again.",
          );
        }
      }
    };

    verifyInvitation();
    return () => {
      cancelled = true;
    };
  }, [searchParams, callAcceptInvitation, refreshProfile, navigate]);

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

    if (!isStrongPassword(password)) {
      toast({
        variant: "destructive",
        title: "Error",
        description:
          "Password must be at least 10 characters with uppercase, lowercase, and a number.",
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

    setStatus("submitting");

    try {
      // 1. Refresh session to ensure fresh token
      const { data: refreshData } = await supabase.auth.refreshSession();
      if (!refreshData.session?.user) {
        throw new Error(
          "Session not found. Please click the link in your invitation email.",
        );
      }

      // 2. Set the user's password
      const { error: updateError } = await supabase.auth.updateUser({
        password,
        data: {
          ...refreshData.session.user.user_metadata,
          full_name: fullName.trim(),
        },
      });

      if (updateError) throw updateError;

      // 3. Accept the invitation via edge function
      const token = searchParams.get("token");
      const acceptanceResult = await callAcceptInvitation({
        ...(token ? { token } : {}),
        fullName: fullName.trim(),
      });
      trackInvitationAccepted({
        invitationId: acceptanceResult.invitation?.id ?? invitationData?.id,
        role: (acceptanceResult.invitation?.role ?? invitationData?.role) as
          | "master_admin"
          | "admin"
          | "user"
          | "read_only"
          | undefined,
      });

      // 4. Refresh profile and redirect to dashboard
      try {
        await refreshProfile();
      } catch {
        // ignore
      }
 // 4b. Assign default location if none exists for the org
 try {
 const { data: existingLocs } = await supabase
 .from("locations")
 .select("id")
 .limit(1);

 if (!existingLocs || existingLocs.length === 0) {
 await supabase.from("locations").insert({
 name: "Main Warehouse",
 is_active: true,
 });
 }
 } catch {
 // Ignore location creation errors during onboarding
 }

      setStatus("success");
      redirectTimerRef.current = window.setTimeout(
        () => navigate("/", { replace: true }),
        150,
      );
    } catch (error) {
      console.error("Error completing registration:", error);
      setStatus("form");
      toast({
        variant: "destructive",
        title: "Error",
        description:
          (error as Error).message ||
          "Failed to complete registration. Please try again.",
      });
    }
  };

  // Password match indicator
  const showMatchIndicator = confirmPassword.length > 0;
  const passwordsMatch = password === confirmPassword;

  // ─── Loading ───────────────────────────────────────────────────────────
  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 flex flex-col items-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="mt-4 text-muted-foreground">
              Verifying invitation...
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ─── Error ─────────────────────────────────────────────────────────────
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
            <Button
              className="mt-4 w-full"
              onClick={() => navigate("/login")}
            >
              Go to Login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ─── Success ───────────────────────────────────────────────────────────
  if (status === "success") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6 flex flex-col items-center">
            <CheckCircle className="h-12 w-12 text-green-500" />
            <CardTitle className="mt-4">Welcome!</CardTitle>
            <p className="mt-2 text-muted-foreground text-center">
              Your account has been set up successfully. Redirecting to
              dashboard...
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ─── Form (status === "form" or "submitting") ──────────────────────────
  const isSubmitting = status === "submitting";

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            <CardTitle>Create Your Account</CardTitle>
          </div>
          <CardDescription>
            You've been invited to join an organization
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Read-only invitation info */}
          <div className="mb-6 rounded-lg bg-muted p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm">
              <UserCircle className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-muted-foreground">Invited by:</span>
              <span className="font-medium">
                {invitationData?.invitedByName || "Organization Admin"}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-muted-foreground">Organization:</span>
              <span className="font-medium">
                {invitationData?.organizationName || "Unknown"}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Shield className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-muted-foreground">Role:</span>
              <span className="font-medium">
                {roleDisplayNames[invitationData?.role || ""] ||
                  invitationData?.role ||
                  "Unknown"}
              </span>
            </div>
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
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="Create a password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
              />
              <p className="text-xs text-muted-foreground">
                Minimum 10 characters with at least one uppercase, one
                lowercase, and one number.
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
              {showMatchIndicator && (
                <div
                  className={`flex items-center gap-1.5 text-xs ${passwordsMatch ? "text-green-600" : "text-destructive"
                    }`}
                >
                  {passwordsMatch ? (
                    <>
                      <CheckCircle className="h-3 w-3" />
                      <span>Passwords match</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3 w-3" />
                      <span>Passwords do not match</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Complete Registration
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
