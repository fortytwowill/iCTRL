import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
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

  useEffect(() => {
    verifyInvitation();
  }, []);

  const verifyInvitation = async () => {
    try {
      // Check if this is a Supabase auth callback (from invite email)
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      
      // If we have an access_token in the URL, this is an email callback
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      
      if (accessToken && refreshToken) {
        // Set the session from the URL tokens
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        
        if (error) throw error;
        
        if (data.user) {
          // User has successfully authenticated via the invite link
          // Check if they need to complete their profile
          const { data: profile } = await supabase
            .from("profiles")
            .select("full_name")
            .eq("id", data.user.id)
            .single();
          
          if (profile?.full_name) {
            // Profile complete, redirect to dashboard
            setStatus("success");
            setTimeout(() => navigate("/"), 2000);
          } else {
            // Need to complete profile
            const metadata = data.user.user_metadata;
            setInvitationData({
              email: data.user.email || "",
              organizationName: metadata?.organization_name || "Unknown Organization",
              role: metadata?.invited_role || "read_only",
            });
            setStatus("form");
          }
        }
        return;
      }
      
      // Check for our custom token parameter
      const token = searchParams.get("token");
      const organizationId = searchParams.get("organization");
      const role = searchParams.get("role");
      
      if (!token || !organizationId) {
        setStatus("error");
        setErrorMessage("Invalid invitation link. Please check your email for the correct link.");
        return;
      }
      
      // Verify the invitation token
      const { data, error } = await supabase
        .from("organization_invitations")
        .select("email, expires_at, status, organizations(name)")
        .eq("token", token)
        .eq("organization_id", organizationId)
        .single();
      
      if (error || !data) {
        setStatus("error");
        setErrorMessage("Invitation not found or has expired.");
        return;
      }
      
      if (data.status === "accepted") {
        setStatus("error");
        setErrorMessage("This invitation has already been used.");
        return;
      }
      
      if (new Date(data.expires_at) < new Date()) {
        setStatus("error");
        setErrorMessage("This invitation has expired. Please request a new invitation.");
        return;
      }
      
      setInvitationData({
        email: data.email,
        organizationName: (data.organizations as any)?.name || "Unknown Organization",
        role: role || "read_only",
      });
      setStatus("form");
      
    } catch (error) {
      console.error("Error verifying invitation:", error);
      setStatus("error");
      setErrorMessage("Failed to verify invitation. Please try again.");
    }
  };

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
      
      if (session?.user) {
        // User already has a session from invite link, just update profile
        const { error: updateError } = await supabase
          .from("profiles")
          .update({ full_name: fullName })
          .eq("id", session.user.id);
        
        if (updateError) throw updateError;
        
        setStatus("success");
        setTimeout(() => navigate("/"), 2000);
      } else {
        // Need to check if this is a Supabase invite flow
        // The user should have clicked the email link which creates a session
        setStatus("error");
        setErrorMessage("Session not found. Please click the link in your invitation email.");
      }
    } catch (error) {
      console.error("Error completing registration:", error);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to complete registration. Please try again.",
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