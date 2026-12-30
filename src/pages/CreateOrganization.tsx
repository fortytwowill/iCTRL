import { useState } from "react";
import { Alert, Anchor, Button, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { AuthPage } from "@/components/auth/AuthPage";
import { SessionGate } from "@/components/ProtectedRoute";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage } from "@/lib/api";
import { ORGANIZATION_NAME_MAX, ORGANIZATION_SLUG_MAX, ORGANIZATION_SLUG_PATTERN } from "@shared/limits";

/** `fallback` serves names without a single Latin letter or digit. */
function slugFromName(name: string, fallback: string): string {
  if (name.trim() === "") return "";
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 48)
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

function randomSlug(): string {
  const digits = crypto.getRandomValues(new Uint32Array(8));
  return `org-${Array.from(digits, (n) => (n % 36).toString(36)).join("")}`;
}

/**
 * First sign-in lands here when the account has no membership yet: without one, every
 * organisation endpoint answers 403.
 */
export default function CreateOrganization() {
  return (
    <SessionGate>
      <CreateOrganizationForm />
    </SessionGate>
  );
}

function CreateOrganizationForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { currentOrgUser, requiresInvitationCompletion, createOrganization, signOut } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  // One for the whole visit, so it does not change with every key press.
  const [fallbackSlug] = useState(randomSlug);

  const form = useForm({
    initialValues: { name: "", slug: "" },
    validate: {
      name: (value) => (value.trim().length > 0 ? null : t("auth.orgNameRequired")),
      slug: (value) => (ORGANIZATION_SLUG_PATTERN.test(value.trim()) ? null : t("auth.orgSlugInvalid")),
    },
  });

  if (requiresInvitationCompletion) {
    return <Navigate to="/accept-invitation" replace />;
  }

  if (currentOrgUser) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = form.onSubmit(async (values) => {
    setIsSubmitting(true);
    setFormError(null);
    try {
      const { error } = await createOrganization(values.name.trim(), values.slug.trim());
      if (error) {
        setFormError(error.message || t("auth.orgCreateFailed"));
        return;
      }
      navigate("/", { replace: true });
    } catch (error) {
      setFormError(errorMessage(error) || t("auth.orgCreateFailed"));
    } finally {
      setIsSubmitting(false);
    }
  });

  return (
    <AuthPage
      title={t("auth.orgCreateTitle")}
      description={t("auth.orgCreateDescription")}
      topLeft={
        <Anchor component="button" type="button" size="sm" c="dimmed" onClick={() => void signOut()}>
          {t("nav.signOut")}
        </Anchor>
      }
    >
      {formError && (
        <Alert color="red" mb="md">
          {formError}
        </Alert>
      )}

      <form onSubmit={handleSubmit}>
        <Stack>
          <TextInput
            label={t("auth.orgNameLabel")}
            placeholder={t("auth.orgNamePlaceholder")}
            maxLength={ORGANIZATION_NAME_MAX}
            value={form.values.name}
            error={form.errors.name}
            onChange={(event) => {
              const name = event.currentTarget.value;
              form.setFieldValue("name", name);
              if (!slugEdited) form.setFieldValue("slug", slugFromName(name, fallbackSlug));
            }}
            onBlur={() => void form.validateField("name")}
            required
          />
          <TextInput
            label={t("auth.orgSlugLabel")}
            placeholder={t("auth.orgSlugPlaceholder")}
            description={t("auth.orgSlugHelp")}
            maxLength={ORGANIZATION_SLUG_MAX}
            value={form.values.slug}
            error={form.errors.slug}
            onChange={(event) => {
              setSlugEdited(true);
              form.setFieldValue("slug", event.currentTarget.value.toLowerCase());
            }}
            onBlur={() => void form.validateField("slug")}
            required
          />
          <Button type="submit" loading={isSubmitting}>
            {t("auth.orgCreateButton")}
          </Button>
        </Stack>
      </form>
    </AuthPage>
  );
}
