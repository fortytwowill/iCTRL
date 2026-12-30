import { Button, PasswordInput, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PasswordRules } from "@/components/auth/PasswordRules";
import { TEXT_LIMITS } from "@shared/limits";
import { passwordPolicyBreach, signInPasswordBreach } from "@/lib/passwordPolicy";

const EMAIL_SHAPE = /^\S+@\S+$/;

export interface SignInValues {
  email: string;
  password: string;
}

export interface SignUpValues extends SignInValues {
  name: string;
}

export function useSignInForm() {
  const { t } = useTranslation();
  return useForm({
    initialValues: { email: "", password: "" },
    validate: {
      email: (value) => (EMAIL_SHAPE.test(value) ? null : t("auth.invalidEmail")),
      password: signInPasswordBreach,
    },
  });
}

interface SignInFormProps {
  form: ReturnType<typeof useSignInForm>;
  submitLabel: string;
  loading: boolean;
  onSubmit: (values: SignInValues) => void;
  children?: ReactNode;
}

/** The form state comes from the caller, which may reuse the typed address for another request. */
export function SignInForm({ form, submitLabel, loading, onSubmit, children }: SignInFormProps) {
  const { t } = useTranslation();
  return (
    <form onSubmit={form.onSubmit(onSubmit)}>
      <Stack>
        <TextInput
          label={t("auth.emailLabel")}
          placeholder={t("auth.emailPlaceholder")}
          {...form.getInputProps("email")}
        />
        <PasswordInput
          label={t("auth.passwordLabel")}
          placeholder={t("auth.passwordPlaceholder")}
          {...form.getInputProps("password")}
        />
        <Button type="submit" loading={loading}>
          {submitLabel}
        </Button>
        {children}
      </Stack>
    </form>
  );
}

export function useSignUpForm() {
  const { t } = useTranslation();
  return useForm({
    initialValues: { name: "", email: "", password: "" },
    validate: {
      name: (value) => (value.length > 0 ? null : t("auth.nameRequired")),
      email: (value) => (EMAIL_SHAPE.test(value) ? null : t("auth.invalidEmail")),
      password: passwordPolicyBreach,
    },
  });
}

interface SignUpFormProps {
  form: ReturnType<typeof useSignUpForm>;
  submitLabel: string;
  loading: boolean;
  onSubmit: (values: SignUpValues) => void;
}

export function SignUpForm({ form, submitLabel, loading, onSubmit }: SignUpFormProps) {
  const { t } = useTranslation();
  return (
    <form onSubmit={form.onSubmit(onSubmit)}>
      <Stack>
        <TextInput
          label={t("auth.nameLabel")}
          placeholder={t("auth.namePlaceholder")}
          maxLength={TEXT_LIMITS.name}
          {...form.getInputProps("name")}
        />
        <TextInput
          label={t("auth.emailLabel")}
          placeholder={t("auth.emailPlaceholder")}
          {...form.getInputProps("email")}
        />
        <PasswordInput
          label={t("auth.passwordLabel")}
          placeholder={t("auth.createPasswordPlaceholder")}
          {...form.getInputProps("password")}
          description={<PasswordRules value={form.values.password} />}
          inputWrapperOrder={["label", "input", "description", "error"]}
        />
        <Button type="submit" loading={loading}>
          {submitLabel}
        </Button>
      </Stack>
    </form>
  );
}
