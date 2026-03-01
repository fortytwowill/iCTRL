import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function isRetryableEdgeError(error: unknown) {
  if (error instanceof FunctionsHttpError) {
    return error.context?.status === 401;
  }

  const status = typeof error === "object" && error !== null ? (error as { context?: { status?: number } }).context?.status : undefined;
  const message = error instanceof Error ? error.message.toLowerCase() : "";

  return (
    status === 401 ||
    message.includes("invalid jwt") ||
    message.includes("unauthorized") ||
    message.includes("401") ||
    message.includes("failed to send a request") ||
    message.includes("failed to fetch") ||
    message.includes("network")
  );
}

async function getFreshSession() {
  const sessionResult = await supabase.auth.getSession();
  const expiresAt = sessionResult.data.session?.expires_at;
  const now = Math.floor(Date.now() / 1000);
  const shouldRefresh = Boolean(expiresAt && expiresAt - now < 60);

  if (shouldRefresh) {
    const refreshResult = await supabase.auth.refreshSession();
    if (refreshResult.error || !refreshResult.data.session) {
      return { session: null, error: refreshResult.error ?? new Error("No active session.") };
    }
    return { session: refreshResult.data.session, error: null };
  }

  if (!sessionResult.data.session) {
    return { session: null, error: new Error("No active session. Please sign in again.") };
  }

  return { session: sessionResult.data.session, error: null };
}

export async function invokeEdgeFunctionWithFreshSession<T = unknown>(
  functionName: string,
  body: Record<string, unknown>,
  options?: {
    accessTokenOverride?: string | null;
  }
): Promise<{ data: T | null; error: Error | null }> {
  const invokeWithToken = async (accessToken: string) =>
    supabase.functions.invoke(functionName, {
      body,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
    });

  let firstAccessToken = options?.accessTokenOverride ?? null;

  if (!firstAccessToken) {
    const firstSession = await getFreshSession();
    if (firstSession.error || !firstSession.session) {
      return { data: null, error: firstSession.error };
    }

    firstAccessToken = firstSession.session.access_token;
  }

  let result = await invokeWithToken(firstAccessToken);
  if (!result.error) {
    return { data: result.data as T, error: null };
  }

  if (!isRetryableEdgeError(result.error)) {
    return { data: null, error: result.error as Error };
  }

  const refreshedSession = await supabase.auth.refreshSession();
  if (refreshedSession.error || !refreshedSession.data.session) {
    return { data: null, error: (refreshedSession.error ?? result.error) as Error };
  }

  result = await invokeWithToken(refreshedSession.data.session.access_token);
  if (result.error) {
    return { data: null, error: result.error as Error };
  }

  return { data: result.data as T, error: null };
}
