import { useState } from "react";
import { Alert, Anchor, Button, Group, Stack, Tabs, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AuthPage } from "@/components/auth/AuthPage";
import {
  SignInForm,
  SignUpForm,
  useSignInForm,
  useSignUpForm,
  type SignInValues,
  type SignUpValues,
} from "@/components/auth/CredentialForms";
import { PasswordResetForm } from "@/components/auth/PasswordResetForm";
import { useAuth } from "@/contexts/AuthContext";
import { authClient } from "@/lib/authClient";
import { unwrapAuth } from "@/lib/authResult";
import {
  buildLoginHref,
  getLoginMode,
  getSafeInternalPath,
  getSafePathFromLocation,
  type LoginMode,
} from "@/lib/authNavigation";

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
  const { signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // A reset link lands here with `?token=`, or with `?error=` when it expired or was already used.
  const resetToken = searchParams.get("token");
  const resetLinkError = searchParams.get("error");
  // The address was confirmed in another browser than the one that registered it
  // (server/src/auth/registrant-proof.ts), so the account has no password yet.
  const choosesFirstPassword = resetToken !== null && searchParams.get("confirmed") === "1";
  const sessionExpired = searchParams.get("expired") === "1";

  // `next` comes from the address bar: both sources go through getSafeInternalPath, so neither can
  // turn this form into an open redirect.
  const destination =
    getSafeInternalPath(searchParams.get("next")) ??
    getSafePathFromLocation(
      (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from,
    ) ??
    "/";

  const [activeTab, setActiveTab] = useState<LoginMode>(getLoginMode(searchParams.get("mode")));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showMagicLink, setShowMagicLink] = useState(() => readLastMethod() === "magic-link");
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [passwordWasReset, setPasswordWasReset] = useState(false);

  const signInForm = useSignInForm();
  const signUpForm = useSignUpForm();

  const submit = async (request: () => Promise<string | null>, failure: string) => {
    setIsLoading(true);
    setError(null);
    setNotice(null);
    try {
      setError(await request());
    } catch (e) {
      setError(e instanceof Error ? e.message : failure);
    } finally {
      setIsLoading(false);
    }
  };

  const enter = () => {
    rememberMethod("password");
    navigate(destination, { replace: true });
  };

  const handleSignIn = ({ email, password }: SignInValues) =>
    submit(async () => {
      const { error } = await signIn(email, password);
      if (error) return error.message || t("auth.signInFailed");
      enter();
      return null;
    }, t("auth.unexpectedError"));

  const handleSignUp = ({ email, password, name }: SignUpValues) =>
    submit(async () => {
      const { error, verificationSent } = await signUp(email, password, name, destination);
      if (error) return error.message || t("auth.signUpFailed");
      if (verificationSent) {
        signUpForm.reset();
        setNotice(t("auth.checkEmailVerification"));
      } else {
        enter();
      }
      return null;
    }, t("auth.unexpectedError"));

  const handleMagicLink = () => {
    if (signInForm.validateField("email").hasError) return;
    void submit(async () => {
      unwrapAuth(
        await authClient.signIn.magicLink({ email: signInForm.values.email, callbackURL: destination }),
        t("auth.magicLinkFailed"),
      );
      rememberMethod("magic-link");
      setMagicLinkSent(true);
      return null;
    }, t("auth.magicLinkFailed"));
  };

  const handleForgotPassword = () => {
    if (signInForm.validateField("email").hasError) return;
    void submit(async () => {
      unwrapAuth(
        await authClient.requestPasswordReset({
          email: signInForm.values.email,
          redirectTo: `${window.location.origin}/login`,
        }),
        t("auth.resetLinkFailed"),
      );
      setNotice(t("auth.resetLinkSent"));
      return null;
    }, t("auth.resetLinkFailed"));
  };

  // Drops the spent token from the address bar, so a reload does not reopen the reset form.
  const handlePasswordReset = () => {
    setPasswordWasReset(true);
    setError(null);
    setNotice(null);
    navigate(buildLoginHref({ next: searchParams.get("next") }), { replace: true });
  };

  return (
    <AuthPage title={t("auth.welcomeTitle")}>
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
          onChange={(val) => setActiveTab(getLoginMode(val))}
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
                  handleMagicLink();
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
              <SignInForm
                form={signInForm}
                submitLabel={t("common.signIn")}
                loading={isLoading}
                onSubmit={handleSignIn}
              >
                <Group justify="space-between" mt="xs">
                  <Anchor size="sm" component="button" type="button" onClick={() => setShowMagicLink(true)}>
                    {t("auth.signInWithMagicLink")}
                  </Anchor>
                  <Anchor size="sm" component="button" type="button" onClick={handleForgotPassword}>
                    {t("auth.forgotPassword")}
                  </Anchor>
                </Group>
              </SignInForm>
            )}
          </Tabs.Panel>

          <Tabs.Panel value="signup">
            <SignUpForm
              form={signUpForm}
              submitLabel={t("auth.createAccount")}
              loading={isLoading}
              onSubmit={handleSignUp}
            />
          </Tabs.Panel>
        </Tabs>
      )}
    </AuthPage>
  );
}
