import { useState } from "react";
import { Alert, Anchor, Box, Button, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { BrandMark } from "@/components/common/BrandMark";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { SessionLoadError } from "@/components/SessionLoadError";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage } from "@/lib/api";
import { useTranslation } from "react-i18next";

/** Keep equal to ORGANIZATION_SLUG_PATTERN in server/routes/auth.ts. */
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const SLUG_MAX = 64;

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
 * First sign-in lands here when the account has no membership yet. Creating
 * the organisation also creates the caller's master_admin membership, so the
 * dashboard is usable straight away instead of every org-scoped API answering
 * 403.
 */
export default function CreateOrganization() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    isLoading,
    sessionLoadFailed,
    currentOrgUser,
    requiresInvitationCompletion,
    pendingInvitationToken,
    createOrganization,
    signOut,
  } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  // One for the whole visit, so it does not change with every key press.
  const [fallbackSlug] = useState(randomSlug);

  const form = useForm({
    initialValues: { name: "", slug: "" },
    validate: {
      name: (value) => (value.trim().length > 0 ? null : t("auth.orgNameRequired")),
      slug: (value) => (SLUG_PATTERN.test(value.trim()) ? null : t("auth.orgSlugInvalid")),
    },
  });

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (sessionLoadFailed) {
    return <SessionLoadError />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiresInvitationCompletion) {
    const redirectSearch = pendingInvitationToken
      ? `?token=${encodeURIComponent(pendingInvitationToken)}`
      : "";
    return <Navigate to={`/accept-invitation${redirectSearch}`} replace />;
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
    <Box maw={400} mx="auto" px="md" mt={{ base: 48, sm: 100 }}>
      <Group justify="space-between">
        <Anchor component="button" type="button" size="sm" c="dimmed" onClick={() => void signOut()}>
          {t("nav.signOut")}
        </Anchor>
        <ThemeToggle />
      </Group>
      <Stack align="center" gap="sm" mb="lg">
        <BrandMark size={48} />
        <Title order={2} ta="center">
          {t("auth.orgCreateTitle")}
        </Title>
        <Text size="sm" c="dimmed" ta="center">
          {t("auth.orgCreateDescription")}
        </Text>
      </Stack>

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
            maxLength={100}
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
            maxLength={SLUG_MAX}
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

      <Group justify="center" gap={0} mt="lg">
        <Anchor component={Link} to="/legal/terms" size="sm" c="dimmed" p="xs">
          {t("common.terms")}
        </Anchor>
        <Text size="sm" c="dimmed" aria-hidden="true">
          ·
        </Text>
        <Anchor component={Link} to="/legal/privacy" size="sm" c="dimmed" p="xs">
          {t("common.privacy")}
        </Anchor>
      </Group>
    </Box>
  );
}
