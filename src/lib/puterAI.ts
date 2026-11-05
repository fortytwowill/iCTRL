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

/**
 * Sends a prompt to the Puter AI service and returns the response.
 * @param prompt The user's question or command.
 * @param context Optional context about the current page or data.
 */
export async function askPuterAI(prompt: string, context?: string): Promise<PuterAIResponse> {
 try {
 // Check if Puter is available in the global scope
 if (typeof window === 'undefined' || !(window as any).puter) {
 return {
 message: "Puter AI is not available. Please ensure you are running this application within the Puter environment or have the script loaded.",
 success: false,
 error: "Puter not found"
 };
 }

 const puter = (window as any).puter;
 
 // Construct the full prompt with context if provided
 let fullPrompt = prompt;
 if (context) {
 fullPrompt = `Context: ${context}\n\nQuestion: ${prompt}`;
 }

 // Use Puter's AI chat completion
 const response = await puter.ai.chat(fullPrompt);
 
 return {
 message: typeof response === 'string' ? response : response?.message || JSON.stringify(response),
 success: true
 };
 } catch (error: any) {
 console.error("Error calling Puter AI:", error);
 return {
 message: "Sorry, I encountered an error while processing your request.",
 success: false,
 error: error.message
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