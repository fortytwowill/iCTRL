import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { invokeEdgeFunctionWithFreshSession } from "@/lib/supabaseEdgeInvoke";
import { Button, Card, TextInput, PasswordInput, Text, Stack, Flex, Box, Loader } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  Loader2,
  CheckCircle,
  XCircle,
  Mail,
  UserCircle,
  Building2,
  Shield,
} from "lucide-react";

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
      notifications.show({
        color: "red",
        title: "Error",
        message: "Please enter your full name",
      });
      return;
    }

    if (!isStrongPassword(password)) {
      notifications.show({
        color: "red",
        title: "Error",
        message:
          "Password must be at least 10 characters with uppercase, lowercase, and a number.",
      });
      return;
    }

    if (password !== confirmPassword) {
      notifications.show({
        color: "red",
        title: "Error",
        message: "Passwords do not match",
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

      // TODO: missing callee for invitation data - original code had dangling fragment
      // {
      //   invitationId: acceptanceResult.invitation?.id ?? invitationData?.id,
      //   role: (acceptanceResult.invitation?.role ?? invitationData?.role) as
      //     | "master_admin"
      //     | "admin"
      //     | "user"
      //     | "read_only"
      //     | undefined,
      // }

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
      notifications.show({
        color: "red",
        title: "Error",
        message:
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
      <Flex align="center" justify="center" className="min-h-screen bg-background">
        <Card className="w-full max-w-md" p="xl">
          <Stack align="center" gap="md">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <Text c="dimmed">Verifying invitation...</Text>
          </Stack>
        </Card>
      </Flex>
    );
  }

  // ─── Error ─────────────────────────────────────────────────────────────
  if (status === "error") {
    return (
      <Flex align="center" justify="center" className="min-h-screen bg-background">
        <Card className="w-full max-w-md" p="xl">
          <Stack gap="md">
            <Flex align="center" gap="xs">
              <XCircle className="h-5 w-5 text-red-500" />
              <Text size="xl" fw={600}>Invitation Invalid</Text>
            </Flex>
            <Text c="dimmed">{errorMessage}</Text>
            <Button fullWidth onClick={() => navigate("/login")}>
              Go to Login
            </Button>
          </Stack>
        </Card>
      </Flex>
    );
  }

  // ─── Success ───────────────────────────────────────────────────────────
  if (status === "success") {
    return (
      <Flex align="center" justify="center" className="min-h-screen bg-background">
        <Card className="w-full max-w-md" p="xl">
          <Stack align="center" gap="md">
            <CheckCircle className="h-12 w-12 text-green-500" />
            <Text size="xl" fw={600}>Welcome!</Text>
            <Text c="dimmed" ta="center">
              Your account has been set up successfully. Redirecting to
              dashboard...
            </Text>
          </Stack>
        </Card>
      </Flex>
    );
  }

  // ─── Form (status === "form" or "submitting") ──────────────────────────
  const isSubmitting = status === "submitting";

  return (
    <Flex align="center" justify="center" className="min-h-screen bg-background p-4">
      <Card className="w-full max-w-md" p="xl">
        <Stack gap="md">
          <Flex align="center" gap="xs">
            <Mail className="h-5 w-5 text-primary" />
            <Text size="xl" fw={600}>Create Your Account</Text>
          </Flex>
          <Text size="sm" c="dimmed">
            You've been invited to join an organization
          </Text>

          {/* Read-only invitation info */}
          <Box className="rounded-lg bg-muted p-4">
            <Stack gap="xs">
              <Flex align="center" gap="xs">
                <UserCircle className="h-4 w-4 text-muted-foreground shrink-0" />
                <Text size="sm" c="dimmed">Invited by:</Text>
                <Text size="sm" fw={500}>
                  {invitationData?.invitedByName || "Organization Admin"}
                </Text>
              </Flex>
              <Flex align="center" gap="xs">
                <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <Text size="sm" c="dimmed">Organization:</Text>
                <Text size="sm" fw={500}>
                  {invitationData?.organizationName || "Unknown"}
                </Text>
              </Flex>
              <Flex align="center" gap="xs">
                <Shield className="h-4 w-4 text-muted-foreground shrink-0" />
                <Text size="sm" c="dimmed">Role:</Text>
                <Text size="sm" fw={500}>
                  {roleDisplayNames[invitationData?.role || ""] ||
                    invitationData?.role ||
                    "Unknown"}
                </Text>
              </Flex>
            </Stack>
          </Box>

          <form onSubmit={handleSubmit}>
            <Stack gap="md">
              <TextInput
                label="Full Name"
                placeholder="Your full name"
                value={fullName}
                onChange={(event) => setFullName(event.currentTarget.value)}
                disabled={isSubmitting}
              />

              <PasswordInput
                label="Password"
                placeholder="Create a password"
                value={password}
                onChange={(event) => setPassword(event.currentTarget.value)}
                disabled={isSubmitting}
                description="Minimum 10 characters with at least one uppercase, one lowercase, and one number."
              />

              <PasswordInput
                label="Confirm Password"
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.currentTarget.value)}
                disabled={isSubmitting}
              />
              {showMatchIndicator && (
                <Flex align="center" gap={6}>
                  {passwordsMatch ? (
                    <>
                      <CheckCircle className="h-3 w-3 text-green-600" />
                      <Text size="xs" c="green.6">Passwords match</Text>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3 w-3 text-red-500" />
                      <Text size="xs" c="red">Passwords do not match</Text>
                    </>
                  )}
                </Flex>
              )}

              <Button type="submit" fullWidth disabled={isSubmitting} leftSection={isSubmitting ? <Loader size="xs" /> : undefined}>
                Complete Registration
              </Button>
            </Stack>
          </form>
        </Stack>
      </Card>
    </Flex>
  );
}