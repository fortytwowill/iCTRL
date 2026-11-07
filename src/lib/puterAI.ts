// Puter AI Integration for iCTRL
// Provides helper functions to interact with the Puter AI API

export interface PuterAIMessage {
 role: 'user' | 'assistant' | 'system';
 content: string;
}

export interface PuterAIResponse {
 message: string;
 success: boolean;
 error?: string;
}

/** One streamed delta. Puter delivers text on `text`; other fields are noise. */
interface PuterAIStreamPart {
  text?: string;
}

/** The slice of the Puter SDK this app calls. Untyped upstream, so typed here. */
interface PuterAI {
  chat: (
    prompt: string,
    options?: { stream?: boolean },
  ) => Promise<AsyncIterable<PuterAIStreamPart> | string | { message?: string }>;
}

declare global {
  interface Window {
    puter?: { ai?: PuterAI };
  }
}

function isStream(
  value: AsyncIterable<PuterAIStreamPart> | string | { message?: string },
): value is AsyncIterable<PuterAIStreamPart> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
}

/**
 * Sends a prompt to the Puter AI service and returns the response.
 * @param prompt The user's question or command.
 * @param context Optional context about the current page or data.
 */
export async function askPuterAI(prompt: string, context?: string): Promise<PuterAIResponse> {
  // Token deltas are dropped: callers that only want the final text get the
  // same answer as before, but the request no longer waits for a buffered
  // completion before anything at all happens.
  return streamPuterAI(prompt, context, () => {});
}

/**
 * Hard cap on one assistant exchange. Puter's SDK exposes no per-request
 * timeout, so the consumption loop enforces the deadline itself and abandons
 * the stream rather than hanging the card open forever.
 */
const STREAM_DEADLINE_MS = 60_000;

/**
 * Streams a Puter AI completion token by token. `onToken` fires with each
 * delta as it arrives, so the UI renders progressively instead of after the
 * full payload. `signal` stops consumption (the UI closing mid-answer); the
 * deadline stops a stream that never finishes.
 */
export async function streamPuterAI(
  prompt: string,
  context: string | undefined,
  onToken: (text: string) => void,
  signal?: AbortSignal,
): Promise<PuterAIResponse> {
  const puter = typeof window === 'undefined' ? undefined : window.puter?.ai;
  if (!puter) {
    return {
      message: "Puter AI is not available. Please ensure you are running this application within the Puter environment or have the script loaded.",
      success: false,
      error: "Puter not found"
    };
  }

  const fullPrompt = context ? `Context: ${context}\n\nQuestion: ${prompt}` : prompt;
  const deadline = Date.now() + STREAM_DEADLINE_MS;
  let full = '';

  try {
    const response = await puter.chat(fullPrompt, { stream: true });
    if (!isStream(response)) {
      // Degraded path: a build of the SDK without stream support answers in one
      // blob. Same result, just not progressive.
      const message = typeof response === 'string' ? response : response?.message || '';
      if (message) onToken(message);
      return { message, success: true };
    }
    for await (const part of response) {
      if (signal?.aborted) break;
      if (Date.now() > deadline) throw new Error("AI response timed out");
      const text = part?.text || '';
      if (text) {
        full += text;
        onToken(text);
      }
    }
    return { message: full, success: true };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("Error calling Puter AI:", error);
    return {
      message: "Sorry, I encountered an error while processing your request.",
      success: false,
      error: detail
    };
  }
}

/**
 * Checks if Puter AI is currently available and enabled.
 */
export function isPuterAIAvailable(): boolean {
 return typeof window !== 'undefined' && !!(window as any).puter && !!(window as any).puter.ai;
}

/** Where the integration is fetched from. Named so a CSP can quote it. */
export const PUTER_SCRIPT_URL = 'https://js.puter.com/v2/';

/**
 * Fetches the Puter script, once, on demand.
 *
 * It used to sit in index.html, so every deployment ran a third-party script
 * in its own origin on every route whether or not anyone wanted the feature.
 * Callers must gate this on both the deployment switch and the organisation
 * switch (see `useAIAssistant`); nothing in this module decides policy.
 *
 * The promise is memoised, so concurrent callers share one <script> tag. A
 * failed load resets it, so a later attempt can retry rather than being stuck
 * with a rejected promise forever.
 */
let puterLoad: Promise<boolean> | null = null;

export function loadPuterAI(): Promise<boolean> {
 if (typeof document === 'undefined') return Promise.resolve(false);
 if (isPuterAIAvailable()) return Promise.resolve(true);
 if (puterLoad) return puterLoad;

 puterLoad = new Promise<boolean>((resolve) => {
 const existing = document.querySelector<HTMLScriptElement>(
 `script[src="${PUTER_SCRIPT_URL}"]`,
 );
 const script = existing ?? document.createElement('script');

 const settle = () => resolve(isPuterAIAvailable());
 script.addEventListener('load', settle, { once: true });
 script.addEventListener(
 'error',
 () => {
 // An offline or blocked deployment is an ordinary outcome here, not a
 // crash: the caller renders its unavailable state instead.
 puterLoad = null;
 script.remove();
 resolve(false);
 },
 { once: true },
 );

 if (!existing) {
 script.src = PUTER_SCRIPT_URL;
 script.async = true;
 document.head.appendChild(script);
 }
 });

 return puterLoad;
}