import { useRef, useState } from 'react';
import { Card, Textarea, Button, Stack, Text, Alert } from '@mantine/core';
import { Sparkles } from 'lucide-react';
import { streamPuterAI } from '@/lib/puterAI';
import { useAIAssistant } from '@/hooks/useAIAssistant';
import { notifications } from '@mantine/notifications';

export function AskAICard() {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // `enabled` is policy, `ready` is the script. Asking the window for `puter`
  // directly used to be the whole test, and it was always true because
  // index.html loaded the script for every deployment on every route.
  const { enabled, ready } = useAIAssistant();
  const available = ready;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setLoading(true);
    setResponse(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await streamPuterAI(
        prompt,
        "This is an inventory management dashboard.",
        // Render each delta as it lands: the answer grows in place instead of
        // appearing once the full completion has been buffered.
        (token) => setResponse((prev) => (prev ?? '') + token),
        controller.signal,
      );
      if (!res.success && res.error !== 'Puter not found') {
        notifications.show({ title: 'Error', message: res.error || 'Failed to get response', color: 'red' });
        setResponse(null);
      }
    } catch (error) {
      notifications.show({ title: 'Error', message: 'An unexpected error occurred', color: 'red' });
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

 // Switched off is not a fault, so it renders nothing at all rather than an
 // alert telling people about a feature they or their operator declined.
 if (!enabled) return null;

 if (!available) {
 return (
 <Card withBorder p="md" radius="md">
 <Stack gap="xs">
 <Text fw={600} size="sm">Ask AI Assistant</Text>
 <Alert color="yellow" variant="light">
 The AI assistant is enabled but its script could not be loaded. Check
 that this deployment can reach js.puter.com.
 </Alert>
 </Stack>
 </Card>
 );
 }

 return (
 <Card withBorder p="md" radius="md">
 <Stack gap="md">
 <Group justify="space-between">
 <Text fw={600} size="sm">Ask AI Assistant</Text>
 <Sparkles size={16} color="var(--mantine-color-primary-filled)" />
 </Group>

 <form onSubmit={handleSubmit}>
 <Stack gap="xs">
 <Textarea
 placeholder="Ask about your inventory, trends, or how to optimize..."
 value={prompt}
 onChange={(e) => setPrompt(e.currentTarget.value)}
 disabled={loading}
 minRows={2}
 />
 <Button type="submit" loading={loading} fullWidth rightSection={!loading && <Sparkles size={14} />}>
 Ask Puter AI
 </Button>
 </Stack>
 </form>

 {response && (
 <Stack gap="xs" mt="md">
 <Text size="xs" fw={500} c="dimmed">Response:</Text>
 <Text size="sm">{response}</Text>
 </Stack>
 )}
 </Stack>
 </Card>
 );
}

// Helper import missing in previous snippet
import { Group } from '@mantine/core';