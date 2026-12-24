import {
  TextInput,
  PasswordInput,
  Stack,
  Title,
  Box,
  Tabs,
  Alert,
  Anchor,
  Group,
  Button,
  Text,
} from "@mantine/core";
import { BrandMark } from "@/components/common/BrandMark";
import { ThemeToggle } from "@/components/theme-toggle";
import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "@mantine/form";
import { useAuth } from "@/contexts/AuthContext";
import { authClient } from "@/lib/authClient";
import { buildLoginHref, getSafeInternalPath, getSafePathFromLocation } from "@/lib/authNavigation";
import { passwordPolicyBreach, signInPasswordBreach } from "@/lib/passwordPolicy";
import { PasswordResetForm } from "@/components/auth/PasswordResetForm";
import { PasswordRules } from "@/components/auth/PasswordRules";
import { useTranslation } from "react-i18next";

const LAST_METHOD_KEY = "ictrl:last-sign-in-method";
type SignInMethod = "password" | "magic-link";

function readLastMethod(): SignInMethod | null {
  try {
    const stored = window.localStorage.getItem(LAST_METHOD_KEY);
    return stored === "password" || stored === "magic-link" ? stored : null;
  } catch {
    return null;
  }
}

function rememberMethod(method: SignInMethod) {
  try {
    window.localStorage.setItem(LAST_METHOD_KEY, method);
  } catch {
    // Storage refused: the next visit simply opens on the password form.
  }
}

export default function Login() {
  const { t } = useTranslation();
  // Sign in through the context, not `authClient` directly: the context's
  // signIn reloads the session, and a direct call left the app holding an
  // anonymous state, so a successful sign-in landed on the landing page until
  // the next reload.
  const { signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const modeParam = searchParams.get("mode");
  const initialMode = modeParam === "signup" ? "signup" : "signin";

  /**
   * The emailed password reset link lands here.
   *
   * better-auth redirects its /reset-password/:token callback to the
   * `redirectTo` origin handleForgotPassword asks for — this page — carrying
   * either `?token=<token>` or `?error=INVALID_TOKEN` when the link has
   * expired or was already spent. Only `?mode=` was read here, so the
   * recipient arrived at the ordinary sign-in form with no field to type a new
   * password into and the token left dangling in the address bar: the reset
   * mail led nowhere, although POST /api/auth/reset-password worked.
   */
  const resetToken = searchParams.get("token");
  const resetLinkError = searchParams.get("error");
  // The address was confirmed in another browser than the one that registered it
  // (server/src/auth/registrant-proof.ts), so the account has no password yet.
  const choosesFirstPassword = resetToken !== null && searchParams.get("confirmed") === "1";
  const sessionExpired = searchParams.get("expired") === "1";

  /**
   * Where a successful sign-in or sign-up lands.
   *
   * Two sources, most explicit first: the `?next=` parameter that
   * `buildLoginHref` writes, and the `location.state.from` that ProtectedRoute
   * sets when it bounces an unauthenticated visitor. Both are validated by
   * getSafeInternalPath, which refuses an absolute URL, a protocol-relative
   * //host and /login itself — so a crafted `?next=` cannot turn this form
   * into an open redirect.
   *
   * The fallback is the application root, which renders the dashboard for a
   * signed-in user (src/pages/Home.tsx). This used to navigate to a hardcoded
   * '/dashboard', a path with no route in src/App.tsx: the session was created
   * and the user was then shown the 404 page, on every sign-in and every
   * sign-up. `?next=` and `location.state` were both written by other modules
   * and read by nobody.
   */
  const destination =
    getSafeInternalPath(searchParams.get("next")) ??
    getSafePathFromLocation(
      (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from,
    ) ??
    "/";

  const [activeTab, setActiveTab] = useState<"signin" | "signup">(initialMode);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showMagicLink, setShowMagicLink] = useState(() => readLastMethod() === "magic-link");
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [passwordWasReset, setPasswordWasReset] = useState(false);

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
      // The same full policy the server applies on /sign-up/email; the form
      // must not offer a password the API refuses.
      password: (value) => passwordPolicyBreach(value),
    },
  });

  const handleSignIn = async (values: typeof signInForm.values) => {
    setIsLoading(true);
    setError(null);
    setNotice(null);
    try {
      const { error } = await signIn(values.email, values.password);
      if (error) {
        setError(error.message || t("auth.signInFailed"));
      } else {
        rememberMethod("password");
        navigate(destination, { replace: true });
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : t("auth.unexpectedError");
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMagicLink = async (email: string) => {
    setIsLoading(true);
    setError(null);
    setNotice(null);
    try {
      // Better Auth returns a refusal as res.error rather than throwing, so
      // the catch below never saw one: a rate-limited or undeliverable request
      // still showed the "check your email" confirmation. Same check as
      // handleSignIn above. See src/test/loginMagicLink.test.tsx.
      const res = await authClient.signIn.magicLink({ email });
      if (res.error) {
        setError(res.error.message || t("auth.magicLinkFailed"));
      } else {
        rememberMethod("magic-link");
        setMagicLinkSent(true);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : t("auth.magicLinkFailed");
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (email: string) => {
    if (signInForm.validateField("email").hasError) return;
    setIsLoading(true);
    setError(null);
    setNotice(null);
    try {
      await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/login` });
      setNotice(t("auth.resetLinkSent"));
    } catch (e) {
      const message = e instanceof Error ? e.message : t("auth.resetLinkFailed");
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * A spent token must not stay in the address bar: reloading or sharing that
   * URL would otherwise reopen a reset form the server can no longer honour.
   * Dropping the query leaves this same page on its sign-in form, which is
   * where the new password is now used.
   */
  const handlePasswordReset = () => {
    setPasswordWasReset(true);
    setError(null);
    setNotice(null);
    navigate(buildLoginHref({ next: searchParams.get("next") }), { replace: true });
  };

  const handleSignUp = async (values: typeof signUpForm.values) => {
    setIsLoading(true);
    setError(null);
    setNotice(null);
    try {
      const { error, verificationSent } = await signUp(values.email, values.password, values.name);
      if (error) {
        setError(error.message || t("auth.signUpFailed"));
      } else if (verificationSent) {
        signUpForm.reset();
        setNotice(t("auth.checkEmailVerification"));
      } else {
        rememberMethod("password");
        navigate(destination, { replace: true });
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : t("auth.unexpectedError");
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  // px keeps a gutter at phone width: maw is wider than a 375px viewport, so
  // without it the heading and inputs sit flush against both edges. mt is
  // responsive for the same reason — 100px of dead space above a form is a
  // third of a phone screen.
  return (
    <Box maw={400} mx="auto" px="md" mt={{ base: 48, sm: 100 }}>
      <Group justify="flex-end">
        <ThemeToggle />
      </Group>
      <Stack align="center" gap="sm" mb="lg">
        <BrandMark size={48} />
        <Title order={2} ta="center">
          {t("auth.welcomeTitle")}
        </Title>
      </Stack>

      {passwordWasReset && (
        <Alert color="green" mb="md">
          {t("auth.passwordChanged")}
        </Alert>
      )}
      {choosesFirstPassword && (
        <Alert color="green" mb="md">
          {t("auth.confirmedChoosePassword")}
        </Alert>
      )}
      {sessionExpired && (
        <Alert color="blue" mb="md">
          {t("auth.sessionExpired")}
        </Alert>
      )}

      {resetToken ? (
        <PasswordResetForm token={resetToken} onComplete={handlePasswordReset} />
      ) : resetLinkError ? (
        <Stack>
          <Alert color="red">{t("auth.resetLinkExpired")}</Alert>
          <Anchor
            size="sm"
            component="button"
            type="button"
            ta="start"
            onClick={() => navigate("/login", { replace: true })}
          >
            {t("auth.backToSignIn")}
          </Anchor>
        </Stack>
      ) : (
        /* keepMounted={false} is not a detail: Mantine keeps every panel in the
         DOM by default, so the sign-in and sign-up forms were both mounted and
         a password manager saw two email fields and two password fields and
         filled the wrong pair. */
        <Tabs
          value={activeTab}
          onChange={(val) => setActiveTab(val as "signin" | "signup")}
          keepMounted={false}
        >
          <Tabs.List grow mb="md">
            <Tabs.Tab value="signin">{t("common.signIn")}</Tabs.Tab>
            <Tabs.Tab value="signup">{t("common.signUp")}</Tabs.Tab>
          </Tabs.List>

          {error && (
            <Alert color="red" mb="md">
              {error}
            </Alert>
          )}

          {notice && (
            <Alert color="blue" mb="md">
              {notice}
            </Alert>
          )}

          <Tabs.Panel value="signin">
            {showMagicLink ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleMagicLink(signInForm.values.email);
                }}
              >
                <Stack>
                  <TextInput
                    label={t("auth.emailLabel")}
                    placeholder={t("auth.emailPlaceholder")}
                    {...signInForm.getInputProps("email")}
                    disabled={magicLinkSent}
                  />
                  {magicLinkSent ? (
                    <Alert color="green">{t("auth.checkEmailMagicLink")}</Alert>
                  ) : (
                    <Button type="submit" loading={isLoading}>
                      {t("auth.sendMagicLink")}
                    </Button>
                  )}
                  <Anchor
                    size="sm"
                    component="button"
                    type="button"
                    ta="start"
                    onClick={() => {
                      setShowMagicLink(false);
                      setMagicLinkSent(false);
                    }}
                  >
                    {t("auth.backToPasswordSignIn")}
                  </Anchor>
                </Stack>
              </form>
            ) : (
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
                  <Button type="submit" loading={isLoading}>
                    {t("common.signIn")}
                  </Button>
                  <Group justify="space-between" mt="xs">
                    <Anchor size="sm" component="button" type="button" onClick={() => setShowMagicLink(true)}>
                      {t("auth.signInWithMagicLink")}
                    </Anchor>
                    <Anchor
                      size="sm"
                      component="button"
                      type="button"
                      onClick={() => handleForgotPassword(signInForm.values.email)}
                    >
                      {t("auth.forgotPassword")}
                    </Anchor>
                  </Group>
                </Stack>
              </form>
            )}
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
                <Button type="submit" loading={isLoading}>
                  {t("auth.createAccount")}
                </Button>
              </Stack>
            </form>
          </Tabs.Panel>
        </Tabs>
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
