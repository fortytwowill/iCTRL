import { Router, type Response } from "express";
import { z } from "zod";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { jsonBody } from "../lib/nul-byte-guard.js";
import { takeChatSlot } from "../lib/rate-limit.js";
import {
  AiProviderError,
  aiConfigReady,
  openAiConfig,
  readAiConfig,
  type AiConfig,
} from "../lib/ai-provider.js";
import {
  AI_TURN_TIMEOUT_SECONDS,
  providerFailure,
  runAssistantTurn,
} from "../lib/ai-agent.js";
import { sendTooMany } from "../lib/route-errors.js";
import { resolveSnapshotTimeZone } from "../lib/snapshot-time.js";
import { logError } from "../lib/error-reporting.js";
import { SecretUnreadableError } from "../lib/secret-box.js";
import { AI_CHAT_MAX_MESSAGES, AI_CHAT_MAX_MESSAGE_CHARS } from "../../shared/limits.js";
import { AI_LOCALES, type AiStreamEvent } from "../../shared/ai.js";

const router = Router();

const ENTRY_TYPES = ["added_item", "restock", "return", "checkout", "adjustment_in", "adjustment_out"] as const;

const cardSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("item"),
    id: z.string().max(100),
    code: z.string().max(100),
    title: z.string().max(200),
    status: z.enum(["out", "low", "over", "ok"]),
    amount: z.number(),
    optimal: z.number(),
    category: z.string().max(200),
    location: z.string().max(200).nullable(),
    vendor: z.string().max(200).nullable(),
    unitValue: z.number(),
  }),
  z.object({
    kind: z.literal("location"),
    id: z.string().max(100),
    title: z.string().max(200),
    address: z.string().max(2000).nullable(),
    isActive: z.boolean(),
    itemCount: z.number(),
  }),
  z.object({
    kind: z.literal("project"),
    id: z.string().max(100),
    title: z.string().max(200),
    isActive: z.boolean(),
    outstandingQuantity: z.number(),
  }),
  z.object({
    kind: z.literal("log"),
    id: z.string().max(100),
    title: z.string().max(200),
    itemCode: z.string().max(100),
    quantity: z.number(),
    entryType: z.enum(ENTRY_TYPES).nullable(),
    transactionType: z.enum(["checkout", "restock"]),
    projectName: z.string().max(200).nullable(),
    createdAt: z.string().max(64),
  }),
]);

const draftSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("checkout"),
    project: z.object({ id: z.string().max(100), name: z.string().max(200) }),
    items: z
      .array(
        z.object({
          itemCode: z.string().max(100),
          description: z.string().max(2000),
          quantity: z.number().int().min(1),
          available: z.number().int().min(0),
        }),
      )
      .max(50),
  }),
  z.object({
    kind: z.literal("return"),
    project: z.object({ id: z.string().max(100), name: z.string().max(200) }),
    item: z.object({ itemCode: z.string().max(100), description: z.string().max(2000) }),
    quantity: z.number().int().min(1),
    allocated: z.number().int().min(0),
  }),
]);

const historyMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(AI_CHAT_MAX_MESSAGE_CHARS),
  cards: z.array(cardSchema).max(20).optional(),
  drafts: z.array(draftSchema).max(5).optional(),
});

const chatBody = z.object({
  messages: z.array(historyMessage).min(1).max(AI_CHAT_MAX_MESSAGES),
  // The viewer's zone, so "today" matches the days its screens show.
  timeZone: z.string().trim().max(64).optional(),
  locale: z.enum(AI_LOCALES).default("en"),
});

/** Never the provider's body: it can echo the prompt. */
function logProviderError(error: unknown) {
  console.error(
    "POST /api/ai/chat provider error",
    error instanceof AiProviderError ? error.status : error instanceof Error ? error.name : "unknown",
  );
}

// Every member may ask, including read_only: draft tools are filtered by role.
router.post("/chat", requireAuth, jsonBody("1mb"), requireOrg, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = chatBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid request" });
      return;
    }
    const { messages, locale } = parsed.data;
    const timeZone = resolveSnapshotTimeZone(parsed.data.timeZone);
    const last = messages[messages.length - 1];
    if (last.role !== "user" || !last.content.trim()) {
      res.status(400).json({ error: "The last message must be the user's question" });
      return;
    }

    const organizationId = req.organizationId!;
    const config = await readAiConfig(organizationId);
    if (!aiConfigReady(config)) {
      res.status(409).json({
        error:
          "The AI assistant is not set up for this organization. A master admin can set it up in Configurations.",
      });
      return;
    }

    let opened: AiConfig;
    try {
      opened = openAiConfig(organizationId, config);
    } catch (error) {
      logProviderError(error);
      res.status(409).json({ error: error instanceof SecretUnreadableError ? error.message : "Failed to answer" });
      return;
    }

    const slot = takeChatSlot(req.userId!, organizationId);
    if ("refusal" in slot) {
      sendTooMany(res, slot);
      return;
    }
    try {
      await answerChat(res, opened, req, timeZone, locale, messages);
    } finally {
      // Held until the work ends, not until the browser leaves: the turn keeps running.
      slot.release();
    }
  } catch (error) {
    logError("POST /api/ai/chat failed", error, req.organizationId);
    if (!res.headersSent) res.status(500).json({ error: "Failed to answer" });
    else res.end();
  }
});

async function answerChat(
  res: Response,
  config: AiConfig,
  req: AuthRequest,
  timeZone: string,
  locale: (typeof AI_LOCALES)[number],
  messages: z.infer<typeof chatBody>["messages"],
): Promise<void> {
  // `res`, not `req`: Node fires the request's "close" as soon as its body is read.
  const client = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) client.abort();
  });
  const deadline = AbortSignal.timeout(AI_TURN_TIMEOUT_SECONDS * 1000);
  const signal = AbortSignal.any([client.signal, deadline]);

  const stream = runAssistantTurn({
    config,
    organizationId: req.organizationId!,
    orgRole: req.orgRole ?? "",
    userName: req.user?.name ?? "",
    locale,
    timeZone,
    history: messages,
    signal,
  });

  // The first event is awaited before any header goes out, so a provider
  // failure can still be answered with a real status code.
  let first: IteratorResult<AiStreamEvent, void>;
  try {
    first = await stream.next();
  } catch (error) {
    if (client.signal.aborted) return;
    logProviderError(error);
    if (deadline.aborted) {
      res.status(504).json({ error: providerFailure(new AiProviderError(504)) });
      return;
    }
    res.status(502).json({ error: providerFailure(error) });
    return;
  }

  res.status(200).set({
    "Content-Type": "application/x-ndjson; charset=utf-8",
    // no-transform keeps compression() from buffering tokens.
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  const send = (event: unknown) => res.write(`${JSON.stringify(event)}\n`);
  try {
    if (!first.done) {
      send(first.value);
      for await (const event of stream) send(event);
    }
    send({ type: "done" });
  } catch (error) {
    if (!client.signal.aborted) {
      logProviderError(error);
      send({
        type: "error",
        message: deadline.aborted
          ? providerFailure(new AiProviderError(504))
          : providerFailure(error),
      });
    }
  }
  res.end();
}

export default router;
