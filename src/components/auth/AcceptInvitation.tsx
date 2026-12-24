import { useEffect, useRef, useState } from "react";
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
import { useAuth } from "@/contexts/AuthContext";
import { getLoginMode } from "@/lib/authNavigation";
import { passwordPolicyBreach, signInPasswordBreach } from "@/lib/passwordPolicy";
import { useTranslation } from "react-i18next";

/**
 * Redeems an emailed invitation.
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
  const { user, isLoading, signIn, signUp, signOut, acceptInvitation, pendingInvitationToken } = useAuth();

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
   * It was hardcoded to 'signin'. An invited newcomer holds no account yet, so
   * typing the invited address and a chosen password into that form reached
   * POST /sign-in/email and came back "Invalid email or password" — the
   * invitation looked broken although nothing was wrong with it. The
   * invitation mail now carries `?mode=signup` for an address with no account
   * (server/routes/invitations.ts), and this reads it the same way
   * pages/Login.tsx reads its own `?mode=`.
   */
  const [activeTab, setActiveTab] = useState<"signin" | "signup">(getLoginMode(searchParams.get("mode")));
  const [formError, setFormError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [redemptionError, setRedemptionError] = useState<string | null>(null);
  const redeemedToken = useRef<string | null>(null);

  useEffect(() => {
    if (!user || !invitationToken) return;
    // Accepting reloads the session, which re-runs this effect; a second POST
    // would answer 404 now that the invitation is consumed, and that error
    // would land on screen as if the acceptance had failed.
    if (redeemedToken.current === invitationToken) return;
    redeemedToken.current = invitationToken;

    // No cleanup flag guards this callback. Acceptance reloads the session,
    // which hands down a new `user` identity and so re-runs this effect
    // before the request settles; a `cancelled` flag set by that cleanup
    // swallowed the navigation, leaving the invited person parked on this
    // screen although the membership had been created. The ref above is what
    // keeps the request to one.
    acceptInvitation(invitationToken).then(({ error }) => {
      if (error) {
        setRedemptionError(error.message);
        return;
      }
      navigate("/", { replace: true });
    });
  }, [user, invitationToken, acceptInvitation, navigate]);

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
    redeemedToken.current = null;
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
        <Center py="xl">
          <Stack align="center" gap="md">
            <Loader />
            <Text c="dimmed">{t("auth.acceptingInvitation")}</Text>
          </Stack>
        </Center>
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
