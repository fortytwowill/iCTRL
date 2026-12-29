import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Building2, Lock, User as UserIcon } from "lucide-react";
import { Card, TextInput, Text, Title, Stack, Group, Skeleton } from "@mantine/core";
import { SaveButton } from "@/components/settings/SettingsCard";
import { useSavedFlash } from "@/hooks/useSavedFlash";
import { useAuth } from "@/contexts/AuthContext";
import { notifyError } from "@/lib/notify";
import { TEXT_LIMITS } from "@shared/limits";
import { passwordProblem } from "@shared/password";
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
    passwordProblem(newPassword) === null;

  const [nameSaved, flashName] = useSavedFlash();
  const [passwordSaved, flashPassword] = useSavedFlash();

  const handleSaveName = async () => {
    if (!canSaveName) return;

    setIsSavingName(true);
    try {
      const { error } = await updateProfileName(trimmedName);
      if (error) {
        notifyError(error.message);
        return;
      }
      flashName();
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
        notifyError(error.message);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      flashPassword();
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <Stack gap="xl">
      <Title order={1} size="h2">{t("profile.title")}</Title>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <Building2 size={20} />
            <Title order={2} size="h4">{t("profile.organization")}</Title>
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
            <Title order={2} size="h4">{t("profile.sectionProfile")}</Title>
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
                maxLength={TEXT_LIMITS.name}
                onChange={(event) => setNameValue(event.currentTarget.value)}
                placeholder={t("profile.yourName")}
              />
              <Group justify="flex-end">
                <SaveButton saved={nameSaved} onClick={handleSaveName} loading={isSavingName} disabled={!canSaveName}>
                  {t("profile.saveChanges")}
                </SaveButton>
              </Group>
            </>
          )}
        </Stack>
      </Card>

      <Card withBorder>
        <Card.Section withBorder p="md">
          <Group gap="xs">
            <Lock size={20} />
            <Title order={2} size="h4">{t("profile.security")}</Title>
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
            <SaveButton
              saved={passwordSaved}
              onClick={handleChangePassword}
              loading={isChangingPassword}
              disabled={!canChangePassword}
              icon={<Lock size={16} />}
            >
              {t("profile.updatePassword")}
            </SaveButton>
          </Group>
        </Stack>
      </Card>

      <LabelFormatSettings />
    </Stack>
  );
}
