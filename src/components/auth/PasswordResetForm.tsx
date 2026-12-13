import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { passwordPolicyBreach } from "@/lib/passwordPolicy";
import { Alert, Button, PasswordInput, Stack, Text } from '@mantine/core';
import { useForm } from '@mantine/form';
import { PasswordRules } from '@/components/auth/PasswordRules';
import { authClient } from '@/lib/authClient';

/** Mirrors the floor the sign-in and sign-up forms already enforce. */

interface PasswordResetFormProps {
  /** The token better-auth put in `?token=` when it redirected the reset link. */
  token: string;
  /** Called once the new password is stored, so the caller can clear the token. */
  onComplete: () => void;
}

/**
 * The screen the emailed reset link lands on.
 *
 * This did not exist: the link resolved to `/login?token=<token>` and Login
 * rendered the plain sign-in form, so there was no field to type a new
 * password into and the token sat unused in the address bar. The endpoint
 * behind it, POST /api/auth/reset-password, worked the whole time.
 */
export function PasswordResetForm({ token, onComplete }: PasswordResetFormProps) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm({
    initialValues: { newPassword: '', confirmPassword: '' },
    validate: {
      newPassword: (value) =>
        passwordPolicyBreach(value),
      // Typing a new password blind is the one place a typo locks the account
      // out of the very credential that was being repaired.
      confirmPassword: (value, values) =>
        value === values.newPassword ? null : t('auth.passwordsDontMatch'),
    },
  });

  const handleSubmit = async (values: typeof form.values) => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await authClient.resetPassword({
        newPassword: values.newPassword,
        token,
      });
      if (res.error) {
        setError(res.error.message || t('auth.resetFailed'));
        return;
      }
      onComplete();
    } catch (e) {
      const message = e instanceof Error ? e.message : t('auth.unexpectedError');
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={form.onSubmit(handleSubmit)}>
      <Stack>
        {error && <Alert color="red">{error}</Alert>}
        <PasswordInput
          label={t("auth.newPasswordLabel")}
          placeholder={t("auth.newPasswordPlaceholder")}
          {...form.getInputProps('newPassword')}
          description={<PasswordRules value={form.values.newPassword} />}
          inputWrapperOrder={["label", "input", "description", "error"]}
        />
        <PasswordInput
          label={t("auth.confirmPasswordLabel")}
          placeholder={t("auth.confirmPasswordPlaceholder")}
          {...form.getInputProps('confirmPassword')}
        />
        <Button type="submit" loading={isSubmitting}>
          {t("auth.resetTitle")}
        </Button>
      </Stack>
    </form>
  );
}
