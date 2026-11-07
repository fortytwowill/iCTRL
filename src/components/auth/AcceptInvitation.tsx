import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Anchor,
  Box,
  Center,
  Group,
  Loader,
  PasswordInput,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '@/components/common/BrandMark';
import { MotionButton } from '@/components/common/MotionButton';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/AuthContext';
import { getLoginMode } from '@/lib/authNavigation';
import { passwordLengthBreach } from '@/lib/passwordPolicy';

/** Mirrors the floor pages/Login.tsx accepts on its own sign-in form. */
const MINIMUM_PASSWORD_LENGTH = 6;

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
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isLoading, signIn, signUp, signOut, acceptInvitation, pendingInvitationToken } =
    useAuth();

  /**
   * Three sources, most explicit first: `?invitation=` is what the invitation
   * mail links to (server/routes/invitations.ts), `?token=` is what
   * ProtectedRoute's bounce carries, and the session copy is what survives a
   * magic-link round trip through the mail client.
   */
  const invitationToken =
    searchParams.get('invitation') ?? searchParams.get('token') ?? pendingInvitationToken;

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
  const [activeTab, setActiveTab] = useState<'signin' | 'signup'>(
    getLoginMode(searchParams.get('mode')),
  );
  const [formError, setFormError] = useState<string | null>(null);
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
      navigate('/', { replace: true });
    });
  }, [user, invitationToken, acceptInvitation, navigate]);

  const signInForm = useForm({
    initialValues: { email: '', password: '' },
    validate: {
      email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Invalid email'),
      password: (value) =>
        value.length >= MINIMUM_PASSWORD_LENGTH
          ? null
          : `Password must be at least ${MINIMUM_PASSWORD_LENGTH} characters`,
    },
  });

  const signUpForm = useForm({
    initialValues: { name: '', email: '', password: '' },
    validate: {
      name: (value) => (value.length > 0 ? null : 'Name is required'),
      email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Invalid email'),
      // Agrees with emailAndPassword.minPasswordLength on the server, as
      // pages/Login.tsx does. This form had its own six-character floor, so a
      // seven-character password passed here and was refused by the API.
      password: (value) => passwordLengthBreach(value),
    },
  });

  const handleSignIn = async (values: typeof signInForm.values) => {
    setIsSubmitting(true);
    setFormError(null);
    const { error } = await signIn(values.email, values.password);
    setIsSubmitting(false);
    if (error) setFormError(error.message || 'Sign in failed');
  };

  const handleSignUp = async (values: typeof signUpForm.values) => {
    setIsSubmitting(true);
    setFormError(null);
    const { error } = await signUp(values.email, values.password, values.name);
    setIsSubmitting(false);
    if (error) setFormError(error.message || 'Sign up failed');
  };

  /** Lets someone who signed in with the wrong account try the invited one. */
  const handleUseAnotherAccount = async () => {
    setRedemptionError(null);
    redeemedToken.current = null;
    await signOut();
  };

  if (isLoading) {
    return (
      <Center h="100vh">
        <Loader size="lg" />
      </Center>
    );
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
          Join your team on iCTRL
        </Title>
      </Stack>

      {!invitationToken ? (
        <Stack>
          <Alert color="red">
            This link carries no invitation code, so there is nothing to accept. Ask whoever
            invited you to send the invitation again.
          </Alert>
          <Anchor size="sm" onClick={() => navigate('/login')}>
            Go to sign in
          </Anchor>
        </Stack>
      ) : redemptionError ? (
        <Stack>
          <Alert color="red">{redemptionError}</Alert>
          <Text size="sm" c="dimmed">
            An invitation can only be accepted by the account it was addressed to.
          </Text>
          <MotionButton variant="default" onClick={handleUseAnotherAccount}>
            Sign Out and Use Another Account
          </MotionButton>
        </Stack>
      ) : user ? (
        <Center py="xl">
          <Stack align="center" gap="md">
            <Loader />
            <Text c="dimmed">Accepting your invitation...</Text>
          </Stack>
        </Center>
      ) : (
        <Stack>
          <Text size="sm" c="dimmed">
            Sign in, or create an account with the address the invitation was sent to, and you
            will join the organisation straight away.
          </Text>

          {formError && <Alert color="red">{formError}</Alert>}

          {/* keepMounted={false} for the reason pages/Login.tsx gives: Mantine
              keeps every panel in the DOM, so both forms were mounted and a
              password manager filled the wrong email/password pair. */}
          <Tabs
            value={activeTab}
            onChange={(val) => setActiveTab(val as 'signin' | 'signup')}
            keepMounted={false}
          >
            <Tabs.List grow mb="md">
              <Tabs.Tab value="signin">Sign In</Tabs.Tab>
              <Tabs.Tab value="signup">Create Account</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="signin">
              <form onSubmit={signInForm.onSubmit(handleSignIn)}>
                <Stack>
                  <TextInput
                    label="Email"
                    placeholder="you@example.com"
                    {...signInForm.getInputProps('email')}
                  />
                  <PasswordInput
                    label="Password"
                    placeholder="Your password"
                    {...signInForm.getInputProps('password')}
                  />
                  <MotionButton type="submit" loading={isSubmitting}>
                    Sign In and Join
                  </MotionButton>
                </Stack>
              </form>
            </Tabs.Panel>

            <Tabs.Panel value="signup">
              <form onSubmit={signUpForm.onSubmit(handleSignUp)}>
                <Stack>
                  <TextInput
                    label="Name"
                    placeholder="Rosalind Achebe"
                    {...signUpForm.getInputProps('name')}
                  />
                  <TextInput
                    label="Email"
                    placeholder="you@example.com"
                    {...signUpForm.getInputProps('email')}
                  />
                  <PasswordInput
                    label="Password"
                    placeholder="Create a password"
                    {...signUpForm.getInputProps('password')}
                  />
                  <MotionButton type="submit" loading={isSubmitting}>
                    Create Account and Join
                  </MotionButton>
                </Stack>
              </form>
            </Tabs.Panel>
          </Tabs>
        </Stack>
      )}
    </Box>
  );
}
