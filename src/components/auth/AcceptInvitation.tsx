import { useEffect, useState } from "react";
import { Alert, Anchor, Button, Center, Loader, Stack, Tabs, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthPage } from "@/components/auth/AuthPage";
import {
  SignInForm,
  SignUpForm,
  useSignInForm,
  useSignUpForm,
  type SignInValues,
  type SignUpValues,
} from "@/components/auth/CredentialForms";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { ROLE_LABEL_KEYS } from "@/components/roleLabels";
import { useAuth } from "@/contexts/AuthContext";
import { api, errorMessage, type InvitationPreview } from "@/lib/api";
import { getLoginMode, type LoginMode } from "@/lib/authNavigation";
import { toOrgRole } from "@shared/org-roles";

/**
 * Shows an emailed invitation and redeems it once the invited person agrees. The server binds
 * an invitation to its address, so a signed-out visitor authenticates here rather than on
 * /login, where the invitation would be lost.
 */
export default function AcceptInvitation() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isLoading, signIn, signUp, signOut, acceptInvitation, dismissInvitation, pendingInvitationToken } =
    useAuth();

  // The stored copy survives a round trip through the mail client.
  const invitationToken = searchParams.get("invitation") ?? pendingInvitationToken;

  // The mail does not say whether the address has an account, so this opens on sign-in and the
  // text above the forms points newcomers to the other tab.
  const [activeTab, setActiveTab] = useState<LoginMode>(getLoginMode(searchParams.get("mode")));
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

  const signInForm = useSignInForm();
  const signUpForm = useSignUpForm();

  const handleSignIn = async (values: SignInValues) => {
    setIsSubmitting(true);
    setFormError(null);
    const { error } = await signIn(values.email, values.password);
    setIsSubmitting(false);
    if (error) setFormError(error.message || t("auth.signInFailed"));
  };

  const handleSignUp = async (values: SignUpValues) => {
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

  const handleUseAnotherAccount = async () => {
    if (!(await signOut())) return;
    setRedemptionError(null);
    setPreview(null);
  };

  if (isLoading) {
    return <LoadingScreen />;
  }

  return (
    <AuthPage title={t("auth.inviteTitle")}>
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
                role: t(ROLE_LABEL_KEYS[toOrgRole(preview.role)]),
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
            onChange={(val) => setActiveTab(getLoginMode(val))}
            keepMounted={false}
          >
            <Tabs.List grow mb="md">
              <Tabs.Tab value="signin">{t("common.signIn")}</Tabs.Tab>
              <Tabs.Tab value="signup">{t("auth.createAccount")}</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="signin">
              <SignInForm
                form={signInForm}
                submitLabel={t("auth.signInAndJoin")}
                loading={isSubmitting}
                onSubmit={handleSignIn}
              />
            </Tabs.Panel>

            <Tabs.Panel value="signup">
              <SignUpForm
                form={signUpForm}
                submitLabel={t("auth.createAccountAndJoin")}
                loading={isSubmitting}
                onSubmit={handleSignUp}
              />
            </Tabs.Panel>
          </Tabs>
        </Stack>
      )}
    </AuthPage>
  );
}
