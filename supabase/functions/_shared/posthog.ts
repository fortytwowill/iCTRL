import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type ServerEventName =
  | "checkout_completed"
  | "trial_converted"
  | "trial_expired"
  | "subscription_canceled"
  | "plan_upgrade_started"
  | "plan_downgrade_scheduled"
  | "invitation_sent"
  | "invitation_accepted"
  | "invitation_canceled"
  | "user_role_changed"
  | "user_removed";

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

interface CaptureServerEventParams {
  event: ServerEventName;
  distinctId: string;
  functionName: string;
  organizationId?: string | null;
  actorUserId?: string | null;
  dedupeKey?: string;
  properties?: Record<string, JsonValue>;
  timestamp?: string;
}

const POSTHOG_SERVER_ENABLED = (Deno.env.get("POSTHOG_SERVER_ENABLED") ?? "true").toLowerCase() === "true";
const POSTHOG_PROJECT_API_KEY = (Deno.env.get("POSTHOG_PROJECT_API_KEY") ?? "").trim();
const POSTHOG_HOST = (Deno.env.get("POSTHOG_HOST") ?? "https://us.i.posthog.com").trim().replace(/\/+$/, "");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const DEDUPE_TABLE = "analytics_event_dedupe";

const supabaseAdmin =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    : null;

async function reserveDedupeKey(dedupeKey: string): Promise<boolean> {
  if (!supabaseAdmin) return true;

  const { error } = await supabaseAdmin.from(DEDUPE_TABLE).insert({ dedupe_key: dedupeKey });
  if (!error) return true;
  if (error.code === "23505") return false;

  console.error("[posthog] dedupe reservation failed", {
    dedupeKey,
    code: error.code,
    message: error.message,
  });
  return true;
}

function shouldCapture() {
  return POSTHOG_SERVER_ENABLED && Boolean(POSTHOG_PROJECT_API_KEY) && Boolean(POSTHOG_HOST);
}

export async function captureServerEvent(params: CaptureServerEventParams) {
  if (!shouldCapture()) return;
  if (!params.distinctId) return;

  const dedupeKey = params.dedupeKey?.trim();
  if (dedupeKey) {
    const canSend = await reserveDedupeKey(dedupeKey);
    if (!canSend) return;
  }

  const eventProperties: Record<string, JsonValue> = {
    event_source: "server",
    runtime: "supabase_edge",
    function_name: params.functionName,
    ...params.properties,
  };

  if (params.organizationId) {
    eventProperties.organization_id = params.organizationId;
    eventProperties.$groups = { organization: params.organizationId };
  }
  if (params.actorUserId) {
    eventProperties.actor_user_id = params.actorUserId;
  }
  if (dedupeKey) {
    eventProperties.dedupe_key = dedupeKey;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000);

  try {
    const response = await fetch(`${POSTHOG_HOST}/capture/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: POSTHOG_PROJECT_API_KEY,
        event: params.event,
        distinct_id: params.distinctId,
        properties: eventProperties,
        timestamp: params.timestamp ?? new Date().toISOString(),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      console.error("[posthog] capture failed", {
        event: params.event,
        status: response.status,
        body: errorBody,
      });
    }
  } catch (error) {
    console.error("[posthog] capture error", {
      event: params.event,
      message: (error as Error).message,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

