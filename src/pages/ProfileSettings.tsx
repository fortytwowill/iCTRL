import { useEffect, useMemo, useState } from "react";
import { Building2, Lock, Save, User as UserIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { trackPasswordChanged, trackProfileNameUpdated } from "@/lib/analytics";
import LabelFormatSettings from "@/components/profile/LabelFormatSettings";
 import { Switch } from "@/components/ui/switch";

function meetsPasswordRequirements(value: string) {
  return (
    value.length >= 10 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /\d/.test(value)
  );
}

export default function ProfileSettings() {
  const {
    profile,
    organizationName,
    isLoading,
    updateProfileName,
    changePassword,
  } = useAuth();

  const [nameValue, setNameValue] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  useEffect(() => {
    setNameValue(profile?.full_name || "");
  }, [profile?.full_name]);

  const trimmedName = nameValue.trim();
  const canSaveName =
    !isLoading &&
    !isSavingName &&
    trimmedName.length > 0 &&
    trimmedName !== (profile?.full_name || "").trim();

  const passwordValidationMessage = useMemo(() => {
    if (!newPassword) return "";
    if (newPassword.length < 10) return "Password must be at least 10 characters.";
    if (!meetsPasswordRequirements(newPassword)) {
      return "Password must include at least one uppercase letter, one lowercase letter, and one number.";
    }
    if (currentPassword && currentPassword === newPassword) {
      return "New password must be different from current password.";
    }
    if (confirmPassword && confirmPassword !== newPassword) {
      return "Passwords do not match.";
    }
    return "";
  }, [confirmPassword, currentPassword, newPassword]);

  const canChangePassword =
    !isChangingPassword &&
    currentPassword.length > 0 &&
    confirmPassword.length > 0 &&
    newPassword.length > 0 &&
    newPassword === confirmPassword &&
    currentPassword !== newPassword &&
    meetsPasswordRequirements(newPassword);

  const handleSaveName = async () => {
    if (!canSaveName) return;

    setIsSavingName(true);
    try {
      const { error } = await updateProfileName(trimmedName);
      if (error) {
        toast.error(error.message);
        return;
      }
      trackProfileNameUpdated();
      toast.success("Profile updated successfully.");
    } finally {
      setIsSavingName(false);
    }
  };

  const handleChangePassword = async () => {
    if (!canChangePassword) return;

    setIsChangingPassword(true);
    try {
      const { error } = await changePassword(currentPassword, newPassword);
      if (error) {
        toast.error(error.message);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      trackPasswordChanged();
      toast.success("Password updated successfully.");
    } finally {
      setIsChangingPassword(false);
    }
  };
 {/* Notification Preferences */}
 <Card className="glass-card">
 <CardHeader>
 <CardTitle className="flex items-center gap-2">
 <UserIcon className="h-5 w-5" />
 Notification Preferences
 </CardTitle>
 <CardDescription>
 Configure how you receive inventory alerts and reports
 </CardDescription>
 </CardHeader>
 <CardContent className="space-y-4">
 <div className="flex items-center justify-between">
 <div className="space-y-0.5">
 <Label htmlFor="low-stock-alerts">Low Stock Alerts</Label>
 <p className="text-xs text-muted-foreground">
 Receive notifications when items fall below reorder point
 </p>
 </div>
 <Switch id="low-stock-alerts" defaultChecked />
 </div>
 <div className="flex items-center justify-between">
 <div className="space-y-0.5">
 <Label htmlFor="scheduled-reports">Scheduled Reports</Label>
 <p className="text-xs text-muted-foreground">
 Receive automated inventory summaries via email
 </p>
 </div>
 <Switch id="scheduled-reports" defaultChecked />
 </div>
 </CardContent>
 </Card>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold gradient-text">Profile Settings</h1>
        <p className="text-muted-foreground">
          Manage your account profile and security settings.
        </p>
      </div>

      <Card className="glass-card">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            <CardTitle>Organization</CardTitle>
          </div>
          <CardDescription>Your organization details</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <div className="space-y-2">
              <Label htmlFor="organization-name">Organization Name</Label>
              <Input
                id="organization-name"
                value={organizationName || "No organization assigned"}
                readOnly
                disabled
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="glass-card">
        <CardHeader>
          <div className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-primary" />
            <CardTitle>Profile</CardTitle>
          </div>
          <CardDescription>Update your display name</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="full-name">User Name</Label>
                <Input
                  id="full-name"
                  value={nameValue}
                  onChange={(event) => setNameValue(event.target.value)}
                  placeholder="Your name"
                />
              </div>

              <div className="flex justify-end">
                <Button onClick={handleSaveName} disabled={!canSaveName}>
                  <Save className="h-4 w-4 mr-2" />
                  {isSavingName ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="glass-card">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-primary" />
            <CardTitle>Security</CardTitle>
          </div>
          <CardDescription>
            Passwords must be at least 10 characters and include at least one uppercase letter,
            one lowercase letter, and one number.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="current-password">Current Password</Label>
            <Input
              id="current-password"
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              placeholder="Enter your current password"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-password">New Password</Label>
            <Input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Enter a new password"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirm New Password</Label>
            <Input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Confirm your new password"
            />
          </div>

          {passwordValidationMessage ? (
            <p className="text-sm text-destructive">{passwordValidationMessage}</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Enter your current password before setting a new one.
            </p>
          )}

          <div className="flex justify-end">
            <Button onClick={handleChangePassword} disabled={!canChangePassword}>
              <Lock className="h-4 w-4 mr-2" />
              {isChangingPassword ? "Updating..." : "Update Password"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <LabelFormatSettings />
    </div>
  );
}
