import { useEffect, useState } from "react";
import {
  Alert,
  Anchor,
  Box,
  Button,
  Center,
  Group,
  Loader,
  PasswordInput,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BrandMark } from "@/components/common/BrandMark";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { PasswordRules } from "@/components/auth/PasswordRules";
import { ThemeToggle } from "@/components/theme-toggle";
import { toUserRole, useAuth, type UserRole } from "@/contexts/AuthContext";
import { api, errorMessage, type InvitationPreview } from "@/lib/api";
import { getLoginMode } from "@/lib/authNavigation";
import { passwordPolicyBreach, signInPasswordBreach } from "@/lib/passwordPolicy";
import { useTranslation } from "react-i18next";

const ROLE_LABELS: Record<UserRole, string> = {
  master_admin: "users.roleMasterAdmin",
  admin: "users.roleAdmin",
  user: "users.roleUser",
  read_only: "users.roleReadOnly",
};

/**
 * Shows an emailed invitation and redeems it once the invited person agrees.
 *
 * /accept-invitation rendered the plain Login form, and nothing on the client
 * ever called POST /api/auth/invitations/accept: `api.auth.acceptInvitation`
 * and `AuthContext.acceptInvitation` both existed with no caller, and the id
 * `captureInvitationFromUrl` parked in sessionStorage was never spent. An
 * invited person could therefore sign in and still hold no membership, which
 * ProtectedRoute bounced straight back to this screen — a loop with no way
 * out. The server side was correct the whole time.
 *
 * Acceptance is bound to the signed-in account: the server refuses an
 * invitation whose address is not the caller's. So a signed-out visitor
 * authenticates here, on this page, rather than being sent to /login and
 * losing the invitation on the way.
 */
export default function AcceptInvitation() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isLoading, signIn, signUp, signOut, acceptInvitation, dismissInvitation, pendingInvitationToken } =
    useAuth();

  /**
   * Three sources, most explicit first: `?invitation=` is what the invitation
   * mail links to (server/routes/invitations.ts), `?token=` is what
   * ProtectedRoute's bounce carries, and the session copy is what survives a
   * magic-link round trip through the mail client.
   */
  const invitationToken =
    searchParams.get("invitation") ?? searchParams.get("token") ?? pendingInvitationToken;

  /**
   * Which form opens first.
   *
   * The invitation mail does not say whether the address has an account, so
   * this opens on sign-in and the text above the forms points newcomers to the
   * other tab. `?mode=` still works, for a link passed on by hand.
   */
  const [activeTab, setActiveTab] = useState<"signin" | "signup">(getLoginMode(searchParams.get("mode")));
  const [formError, setFormError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [redemptionError, setRedemptionError] = useState<string | null>(null);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);

  // Opening the link only shows the invitation. Joining adds the account to somebody
  // else's organisation and switches to it, so it waits for the Join button.
  const userId: string | undefined = user?.id;
  useEffect(() => {
    if (!userId || !invitationToken) return;
    let cancelled = false;
    api.auth
      .invitation(invitationToken)
      .then((found) => !cancelled && setPreview(found))
      .catch((error: unknown) => !cancelled && setRedemptionError(errorMessage(error)));
    return () => {
      cancelled = true;
    };
  }, [userId, invitationToken]);

  const handleJoin = async () => {
    if (!invitationToken) return;
    setIsSubmitting(true);
    const { error } = await acceptInvitation(invitationToken);
    setIsSubmitting(false);
    if (error) setRedemptionError(error.message);
    else navigate("/", { replace: true });
  };

  const handleNotNow = () => {
    dismissInvitation();
    navigate("/", { replace: true });
  };

  const signInForm = useForm({
    initialValues: { email: "", password: "" },
    validate: {
      email: (value) => (/^\S+@\S+$/.test(value) ? null : t("auth.invalidEmail")),
      password: (value) => signInPasswordBreach(value),
    },
  });

  const signUpForm = useForm({
    initialValues: { name: "", email: "", password: "" },
    validate: {
      name: (value) => (value.length > 0 ? null : t("auth.nameRequired")),
      email: (value) => (/^\S+@\S+$/.test(value) ? null : t("auth.invalidEmail")),
      // Same full policy as /sign-up/email on the server and as Login's sign-up
      // form, so a password this form accepts never fails at registration.
      password: (value) => passwordPolicyBreach(value),
    },
  });

  const handleSignIn = async (values: typeof signInForm.values) => {
    setIsSubmitting(true);
    setFormError(null);
    const { error } = await signIn(values.email, values.password);
    setIsSubmitting(false);
    if (error) setFormError(error.message || t("auth.signInFailed"));
  };

  const handleSignUp = async (values: typeof signUpForm.values) => {
    setIsSubmitting(true);
    setFormError(null);
    setVerificationSent(false);
    // The confirmation link opens in a new tab, so it has to carry the invitation.
    const { error, verificationSent } = await signUp(
      values.email,
      values.password,
      values.name,
      `/accept-invitation?invitation=${encodeURIComponent(invitationToken ?? "")}`,
    );
    setIsSubmitting(false);
    if (error) setFormError(error.message || t("auth.signUpFailed"));
    else setVerificationSent(Boolean(verificationSent));
  };

  /** Lets someone who signed in with the wrong account try the invited one. */
  const handleUseAnotherAccount = async () => {
    setRedemptionError(null);
    setPreview(null);
    await signOut();
  };

  if (isLoading) {
    return <LoadingScreen />;
  }

  // px and mt match pages/Login.tsx: maw is wider than a 375px viewport, so
  // without a gutter the heading and inputs sit flush against both edges.
  return (
    <Box maw={400} mx="auto" px="md" mt={{ base: 48, sm: 100 }}>
      {/* Same header as pages/Login.tsx: the toggle on its own row, the mark
          and the heading centred under it. Heading and toggle shared one
          space-between row, which pinned a two-line heading to the left edge
          against a centred form. */}
      <Group justify="flex-end">
        <ThemeToggle />
      </Group>
      <Stack align="center" gap="sm" mb="lg">
        <BrandMark size={48} />
        <Title order={2} ta="center">
          {t("auth.inviteTitle")}
        </Title>
      </Stack>

      {!invitationToken ? (
        <Stack>
          <Alert color="red">{t("auth.inviteNoCode")}</Alert>
          <Anchor size="sm" component="button" type="button" ta="start" onClick={() => navigate("/login")}>
            {t("auth.goToSignIn")}
          </Anchor>
        </Stack>
      ) : redemptionError ? (
        <Stack>
          <Alert color="red">{redemptionError}</Alert>
          <Text size="sm" c="dimmed">
            {t("auth.inviteWrongAccountText")}
          </Text>
          <Button variant="default" onClick={handleUseAnotherAccount}>
            {t("auth.signOutUseAnother")}
          </Button>
        </Stack>
      ) : user ? (
        preview ? (
          <Stack>
            <Text>
              {t("auth.invitePreview", {
                inviter: `${preview.inviterName} (${preview.inviterEmail})`,
                organization: preview.organizationName,
                role: t(ROLE_LABELS[toUserRole(preview.role)]),
              })}
            </Text>
            <Text size="sm" c="dimmed">
              {t("auth.invitePreviewEffect")}
            </Text>
            {/* Wraps: an organisation name may be longer than the button is wide. */}
            <Button
              onClick={() => void handleJoin()}
              loading={isSubmitting}
              h="auto"
              py="xs"
              styles={{ label: { whiteSpace: "normal" } }}
            >
              {t("auth.joinOrganization", { organization: preview.organizationName })}
            </Button>
            <Button variant="default" onClick={handleNotNow} disabled={isSubmitting}>
              {t("auth.inviteNotNow")}
            </Button>
          </Stack>
        ) : (
          <Center py="xl">
            <Stack align="center" gap="md">
              <Loader />
              <Text c="dimmed">{t("auth.loadingInvitation")}</Text>
            </Stack>
          </Center>
        )
      ) : (
        <Stack>
          <Text size="sm" c="dimmed">
            {t("auth.inviteInstruction")}
          </Text>

          {formError && <Alert color="red">{formError}</Alert>}
          {verificationSent && <Alert color="blue">{t("auth.checkEmailVerification")}</Alert>}

          {/* keepMounted={false} for the reason pages/Login.tsx gives: Mantine
              keeps every panel in the DOM, so both forms were mounted and a
              password manager filled the wrong email/password pair. */}
          <Tabs
            value={activeTab}
            onChange={(val) => setActiveTab(val as "signin" | "signup")}
            keepMounted={false}
          >
            <Tabs.List grow mb="md">
              <Tabs.Tab value="signin">{t("common.signIn")}</Tabs.Tab>
              <Tabs.Tab value="signup">{t("auth.createAccount")}</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="signin">
              <form onSubmit={signInForm.onSubmit(handleSignIn)}>
                <Stack>
                  <TextInput
                    label={t("auth.emailLabel")}
                    placeholder={t("auth.emailPlaceholder")}
                    {...signInForm.getInputProps("email")}
                  />
                  <PasswordInput
                    label={t("auth.passwordLabel")}
                    placeholder={t("auth.passwordPlaceholder")}
                    {...signInForm.getInputProps("password")}
                  />
                  <Button type="submit" loading={isSubmitting}>
                    {t("auth.signInAndJoin")}
                  </Button>
                </Stack>
              </form>
            </Tabs.Panel>

            <Tabs.Panel value="signup">
              <form onSubmit={signUpForm.onSubmit(handleSignUp)}>
                <Stack>
                  <TextInput
                    label={t("auth.nameLabel")}
                    placeholder={t("auth.namePlaceholder")}
                    {...signUpForm.getInputProps("name")}
                  />
                  <TextInput
                    label={t("auth.emailLabel")}
                    placeholder={t("auth.emailPlaceholder")}
                    {...signUpForm.getInputProps("email")}
                  />
                  <PasswordInput
                    label={t("auth.passwordLabel")}
                    placeholder={t("auth.createPasswordPlaceholder")}
                    {...signUpForm.getInputProps("password")}
                    description={<PasswordRules value={signUpForm.values.password} />}
                    inputWrapperOrder={["label", "input", "description", "error"]}
                  />
                  <Button type="submit" loading={isSubmitting}>
                    {t("auth.createAccountAndJoin")}
                  </Button>
                </Stack>
              </form>
            </Tabs.Panel>
          </Tabs>
        </Stack>
      )}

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
