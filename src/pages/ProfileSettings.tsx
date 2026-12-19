import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Building2, Lock, Save, User as UserIcon } from "lucide-react";
import { Card, Button, TextInput, Text, Title, Stack, Group, Skeleton } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useAuth } from "@/contexts/AuthContext";
import { meetsPasswordPolicy as meetsPasswordRequirements } from "@/lib/passwordPolicy";
import { PasswordRules } from "@/components/auth/PasswordRules";
import LabelFormatSettings from "@/components/profile/LabelFormatSettings";

export default function ProfileSettings() {
  const { t } = useTranslation();
  const { profile, organizationName, isLoading, updateProfileName, changePassword } = useAuth();

  const [nameValue, setNameValue] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  useEffect(() => {
    setNameValue(profile?.displayName || "");
  }, [profile?.displayName]);

  const trimmedName = nameValue.trim();
  const canSaveName =
    !isLoading &&
    !isSavingName &&
    trimmedName.length > 0 &&
    trimmedName !== (profile?.displayName || "").trim();

  const passwordValidationMessage = useMemo(() => {
    if (!newPassword) return "";
    if (currentPassword && currentPassword === newPassword) {
      return t("profile.passwordsDifferent");
    }
    if (confirmPassword && confirmPassword !== newPassword) {
      return t("profile.passwordsDoNotMatch");
    }
    return "";
  }, [confirmPassword, currentPassword, newPassword, t]);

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
        notifications.show({ color: "red", title: t("nav.error"), message: error.message });
        return;
      }
      notifications.show({ color: "green", title: t("nav.success"), message: t("profile.profileUpdated") });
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
        notifications.show({ color: "red", title: t("nav.error"), message: error.message });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      notifications.show({ color: "green", title: t("nav.success"), message: t("profile.passwordUpdated") });
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <Stack gap="xl">
      <Title order={2}>{t("profile.title")}</Title>

      {/* A "Notification Preferences" card used to sit here with two switches,
          "Low Stock Alerts" and "Scheduled Reports". Both were
          `<Switch defaultChecked />` with no handler, no state and no request:
          they flipped, and the old value came back on reload. Nothing in the
          product stores a notification preference — no column, no scheduler, no
          consumer — so the card advertised two features that do not exist. It
          was removed rather than disabled, because a disabled switch would still
          promise them. Restore it with the preference and its sender, not
          before. */}

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <Building2 size={20} />
            <Text fw={600}>{t("profile.organization")}</Text>
          </Group>
        </Card.Section>
        <Stack gap="md" p="md">
          {isLoading ? (
            <Skeleton height={36} />
          ) : (
            <TextInput
              label={t("profile.organizationName")}
              value={organizationName || t("profile.noOrganization")}
              readOnly
              disabled
            />
          )}
        </Stack>
      </Card>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <UserIcon size={20} />
            <Text fw={600}>{t("profile.sectionProfile")}</Text>
          </Group>
        </Card.Section>
        <Stack gap="md" p="md">
          {isLoading ? (
            <Skeleton height={36} />
          ) : (
            <>
              <TextInput
                label={t("profile.userName")}
                value={nameValue}
                onChange={(event) => setNameValue(event.currentTarget.value)}
                placeholder={t("profile.yourName")}
              />
              <Group justify="flex-end">
                <Button
                  onClick={handleSaveName}
                  loading={isSavingName}
                  disabled={!canSaveName}
                  leftSection={<Save size={16} />}
                >
                  {t("profile.saveChanges")}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      </Card>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <Lock size={20} />
            <Text fw={600}>{t("profile.security")}</Text>
          </Group>
        </Card.Section>
        <Stack gap="md" p="md">
          <TextInput
            label={t("profile.currentPassword")}
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.currentTarget.value)}
            placeholder={t("profile.enterCurrentPassword")}
          />
          <TextInput
            label={t("profile.newPassword")}
            type="password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.currentTarget.value)}
            placeholder={t("profile.enterNewPassword")}
            description={<PasswordRules value={newPassword} />}
            inputWrapperOrder={["label", "input", "description", "error"]}
          />
          <TextInput
            label={t("profile.confirmNewPassword")}
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.currentTarget.value)}
            placeholder={t("profile.confirmYourNewPassword")}
          />

          {passwordValidationMessage && (
            <Text size="sm" c="red">
              {passwordValidationMessage}
            </Text>
          )}

          <Group justify="flex-end">
            <Button
              onClick={handleChangePassword}
              loading={isChangingPassword}
              disabled={!canChangePassword}
              leftSection={<Lock size={16} />}
            >
              {t("profile.updatePassword")}
            </Button>
          </Group>
        </Stack>
      </Card>

      <LabelFormatSettings />
    </Stack>
  );
}
