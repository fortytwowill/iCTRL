import { TextInput, PasswordInput, Stack, Title, Text, Box, Tabs, Alert, Anchor, Group } from '@mantine/core';
import { MotionButton } from '@/components/common/MotionButton';
import { ThemeToggle } from '@/components/theme-toggle';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from '@mantine/form';
import { authClient } from '@/lib/authClient';
import { useAuth } from '@/contexts/AuthContext';

export default function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const modeParam = searchParams.get('mode');
  const initialMode = modeParam === 'signup' ? 'signup' : 'signin';
  
  const [activeTab, setActiveTab] = useState<'signin' | 'signup'>(initialMode);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showMagicLink, setShowMagicLink] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  const signInForm = useForm({
    initialValues: { email: '', password: '' },
    validate: {
      email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Invalid email'),
      password: (value) => (value.length >= 6 ? null : 'Password must be at least 6 characters'),
    },
  });

  const signUpForm = useForm({
    initialValues: { name: '', email: '', password: '' },
    validate: {
      name: (value) => (value.length > 0 ? null : 'Name is required'),
      email: (value) => (/^\S+@\S+$/.test(value) ? null : 'Invalid email'),
      password: (value) => (value.length >= 6 ? null : 'Password must be at least 6 characters'),
    },
  });

  const handleSignIn = async (values: typeof signInForm.values) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await authClient.signIn.email({
        email: values.email,
        password: values.password,
      });
      if (res.error) {
        setError(res.error.message || 'Sign in failed');
      } else {
        navigate('/dashboard');
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'An unexpected error occurred';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMagicLink = async (email: string) => {
    setIsLoading(true);
    setError(null);
    try {
      await authClient.signIn.magicLink({ email });
      setMagicLinkSent(true);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to send magic link';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (email: string) => {
    setIsLoading(true);
    setError(null);
    try {
      await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/login` });
      setError('If an account exists, a reset link has been sent.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to send reset link';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignUp = async (values: typeof signUpForm.values) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await authClient.signUp.email({
        email: values.email,
        password: values.password,
        name: values.name,
      });
      if (res.error) {
        setError(res.error.message || 'Sign up failed');
      } else {
        navigate('/dashboard');
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'An unexpected error occurred';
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
      <Group justify="space-between" mb="lg">
        <Title order={2}>Welcome to iCTRL</Title>
        <ThemeToggle />
      </Group>
      
      <Tabs value={activeTab} onChange={(val) => setActiveTab(val as 'signin' | 'signup')}>
        <Tabs.List grow mb="md">
          <Tabs.Tab value="signin">Sign In</Tabs.Tab>
          <Tabs.Tab value="signup">Sign Up</Tabs.Tab>
        </Tabs.List>

        {error && (
          <Alert color="red" mb="md">{error}</Alert>
        )}

        <Tabs.Panel value="signin">
          {showMagicLink ? (
            <form onSubmit={(e) => { e.preventDefault(); handleMagicLink(signInForm.values.email); }}>
              <Stack>
                <TextInput
                  label="Email"
                  placeholder="you@example.com"
                  {...signInForm.getInputProps('email')}
                  disabled={magicLinkSent}
                />
                {magicLinkSent ? (
                  <Alert color="green">Check your email for the magic link!</Alert>
                ) : (
                  <MotionButton type="submit" loading={isLoading}>Send Magic Link</MotionButton>
                )}
                <Anchor size="sm" onClick={() => { setShowMagicLink(false); setMagicLinkSent(false); }}>
                  Back to password sign in
                </Anchor>
              </Stack>
            </form>
          ) : (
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
                <MotionButton type="submit" loading={isLoading}>Sign In</MotionButton>
                <Group justify="space-between" mt="xs">
                  <Anchor size="sm" onClick={() => setShowMagicLink(true)}>
                    Sign in with Magic Link
                  </Anchor>
                  <Anchor size="sm" onClick={() => handleForgotPassword(signInForm.values.email)}>
                    Forgot password?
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
              <MotionButton type="submit" loading={isLoading}>Create Account</MotionButton>
            </Stack>
          </form>
        </Tabs.Panel>
      </Tabs>
    </Box>
  );
}