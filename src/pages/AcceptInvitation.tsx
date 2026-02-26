import { useCallback, useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { parseFunctionInvokeError } from "@/lib/supabaseFunctionError";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { Loader2, CheckCircle, XCircle, Mail } from "lucide-react";

export default function AcceptInvitation() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  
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

  const callAcceptInvitation = useCallback(async ({
    token,
    fullNameValue,
    preview = false,
  }: {
    token?: string | null;
    fullNameValue?: string;
    preview?: boolean;
  }) => {
    const { data, error } = await supabase.functions.invoke("accept-invitation", {
      body: {
        ...(token ? { token } : {}),
        ...(fullNameValue ? { fullName: fullNameValue } : {}),
        ...(preview ? { preview: true } : {}),
      },
    });

    if (error) {
      const parsed = await parseFunctionInvokeError(error);
      const errorMessage =
        parsed.code === "expired"
          ? "This invitation has expired. Please request a new invitation."
          : parsed.code === "email_unconfirmed"
            ? "Please confirm your email before completing account setup."
          : parsed.code === "forbidden"
            ? "This invitation does not belong to your account email."
            : parsed.code === "not_found"
              ? "Invitation not found. Please use the latest invite email."
              : parsed.message || "Failed to accept invitation";
      throw new Error(errorMessage);
    }

    if (!data?.success) {
      const code = data?.code;
      const errorMessage =
        code === "expired"
          ? "This invitation has expired. Please request a new invitation."
          : code === "email_unconfirmed"
            ? "Please confirm your email before completing account setup."
          : code === "forbidden"
            ? "This invitation does not belong to your account email."
            : code === "not_found"
              ? "Invitation not found. Please use the latest invite email."
              : data?.error || "Failed to accept invitation";
      throw new Error(errorMessage);
    }

    return data;
  }, []);

  const verifyInvitation = useCallback(async () => {
    try {
      const token = searchParams.get("token");

      // If we have access/refresh tokens in hash, this is a Supabase email callback.
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      const callbackType = hashParams.get("type");

      if (accessToken && refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (error) throw error;

        if (!data.user) {
          setStatus("error");
          setErrorMessage("Session not found. Please click the link in your invitation email.");
          return;
        }

        if (callbackType !== "invite" && callbackType !== "signup" && !token) {
          setStatus("error");
          setErrorMessage("Invalid invitation link. Please check your email for the correct link.");
          return;
        }

      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        setStatus("error");
        setErrorMessage("Session not found. Please click the link in your invitation email.");
        return;
      }

      const acceptResult = await callAcceptInvitation({ token, preview: true });
      const invitation = acceptResult?.invitation;

      setInvitationData({
        email: invitation?.email || session.user.email || "",
        organizationName:
          invitation?.organizationName
          || session.user.user_metadata?.invited_org_name
          || session.user.user_metadata?.organization_name
          || "Unknown Organization",
        role: invitation?.role || session.user.user_metadata?.invited_role || "read_only",
      });

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", session.user.id)
        .maybeSingle();

      const profileHasName = Boolean(profile?.full_name?.trim());
      const invitationAccepted = invitation?.status === "accepted";

      if (invitationAccepted && profileHasName) {
        setStatus("success");
        setTimeout(() => navigate("/"), 2000);
      } else {
        setStatus("form");
      }
    } catch (error) {
      console.error("Error verifying invitation:", error);
      setStatus("error");
      setErrorMessage((error as Error).message || "Failed to verify invitation. Please try again.");
    }
  }, [callAcceptInvitation, navigate, searchParams]);

  useEffect(() => {
    verifyInvitation();
  }, [verifyInvitation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!fullName.trim()) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Please enter your full name",
      });
      return;
    }
    
    if (password.length < 6) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Password must be at least 6 characters",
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
    
    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.user) {
        setStatus("error");
        setErrorMessage("Session not found. Please click the link in your invitation email.");
        return;
      }

      const { error: userUpdateError } = await supabase.auth.updateUser({
        password,
        data: {
          ...session.user.user_metadata,
          full_name: fullName,
        },
      });
      if (userUpdateError) throw userUpdateError;

      const token = searchParams.get("token");
      await callAcceptInvitation({ token, fullNameValue: fullName });

      setStatus("success");
      setTimeout(() => navigate("/"), 2000);
    } catch (error) {
      console.error("Error completing registration:", error);
      toast({
        variant: "destructive",
        title: "Error",
        description: (error as Error).message || "Failed to complete registration. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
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
          <div className="mb-4 p-3 bg-muted rounded-lg">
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
                onChange={(e) => setFullName(e.target.value)}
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
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
            
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Complete Registration
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
