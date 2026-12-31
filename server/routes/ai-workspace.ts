import { randomUUID } from "node:crypto";
import { Router, type Response } from "express";
import { and, asc, desc, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { aiConversationShares, aiConversations, aiMessages, aiUsageMonthly, member, user } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { requireOrgMasterAdmin } from "../lib/org-role-guards.js";
import { jsonBody } from "../lib/nul-byte-guard.js";
import { takeChatSlot } from "../lib/rate-limit.js";
import {
  AiProviderError,
  InsecureEndpointError,
  aiConfigReady,
  openAiConfig,
  readAiConfig,
} from "../lib/ai-provider.js";
import { AI_TURN_TIMEOUT_SECONDS, providerFailure, runAssistantTurn } from "../lib/ai-agent.js";
import { BlockedAddressError } from "../lib/public-http.js";
import { resolveSnapshotTimeZone } from "../lib/snapshot-time.js";
import { sendRouteError } from "../lib/route-errors.js";
import { SecretUnreadableError } from "../lib/secret-box.js";
import { logError } from "../lib/error-reporting.js";
import { AI_CHAT_MAX_MESSAGE_CHARS } from "../../shared/limits.js";
import {
  AI_LOCALES,
  type AiCard,
  type AiDraft,
  type AiHistoryMessage,
  type AiLocale,
  type AiMessageData,
  type AiStreamEvent,
} from "../../shared/ai.js";

const router = Router();
router.use(requireAuth, jsonBody("1mb"), requireOrg);
const monthKey = () => new Date().toISOString().slice(0, 7);

router.get("/usage", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  const month = monthKey();
  const [usage] = await db.select({
    cap: aiUsageMonthly.cap,
    inputTokens: aiUsageMonthly.inputTokens,
    outputTokens: aiUsageMonthly.outputTokens,
    estimatedTokens: aiUsageMonthly.estimatedTokens,
    reservedTokens: aiUsageMonthly.reservedTokens,
  }).from(aiUsageMonthly).where(and(
    eq(aiUsageMonthly.organizationId, req.organizationId!),
    eq(aiUsageMonthly.month, month),
  )).limit(1);
  res.json({
    month,
    cap: usage?.cap ?? 1_000_000,
    usedTokens: (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0)
      + (usage?.estimatedTokens ?? 0) + (usage?.reservedTokens ?? 0),
  });
});

const MAX_CARDS_PER_TURN = 20;
const MAX_DRAFTS_PER_TURN = 5;

const STREAM_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  // no-transform keeps compression() from buffering tokens.
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
};

function parseLocale(value: unknown): AiLocale {
  return AI_LOCALES.find((locale) => locale === value) ?? "en";
}

function parseMessage(body: unknown) {
  const content = typeof body === "object" && body !== null && "content" in body ? body.content : undefined;
  const timeZone = typeof body === "object" && body !== null && "timeZone" in body ? body.timeZone : undefined;
  const locale = typeof body === "object" && body !== null && "locale" in body ? body.locale : undefined;
  if (typeof content !== "string" || !content.trim() || content.length > AI_CHAT_MAX_MESSAGE_CHARS) return null;
  return {
    content: content.trim(),
    timeZone: resolveSnapshotTimeZone(typeof timeZone === "string" ? timeZone : undefined),
    locale: parseLocale(locale),
  };
}

function historyFromRows(rows: { role: string; content: string; data: AiMessageData | null }[]): AiHistoryMessage[] {
  return rows.map((row): AiHistoryMessage => {
    if (row.role === "user") return { role: "user", content: row.content };
    const data = row.data;
    return {
      role: "assistant",
      content: row.content,
      ...(data?.cards?.length ? { cards: data.cards } : {}),
      ...(data?.drafts?.length ? { drafts: data.drafts } : {}),
    };
  });
}

async function ownedConversation(id: string, req: AuthRequest) {
  const [row] = await db.select().from(aiConversations).where(and(
    eq(aiConversations.id, id), eq(aiConversations.organizationId, req.organizationId!), eq(aiConversations.ownerUserId, req.userId!),
  )).limit(1);
  return row;
}

router.get("/conversations", async (req: AuthRequest, res: Response) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 160) : "";
    const access = or(
      eq(aiConversations.ownerUserId, req.userId!),
      inArray(aiConversations.id, db.select({ conversationId: aiConversationShares.conversationId }).from(aiConversationShares).where(and(
        eq(aiConversationShares.organizationId, req.organizationId!),
        eq(aiConversationShares.sharedWithUserId, req.userId!),
      ))),
    );
    const search = query ? or(
      ilike(aiConversations.title, `%${query}%`),
      inArray(aiConversations.id, db.select({ conversationId: aiMessages.conversationId }).from(aiMessages).where(and(
        eq(aiMessages.organizationId, req.organizationId!), ilike(aiMessages.content, `%${query}%`),
      ))),
    ) : undefined;
    const rows = await db.select().from(aiConversations).where(and(
      eq(aiConversations.organizationId, req.organizationId!), access, search,
    )).orderBy(desc(aiConversations.updatedAt)).limit(100);
    res.json(rows);
  } catch (error) { sendRouteError(res, error, "GET /api/ai/conversations", "Failed to fetch conversations"); }
});

router.post("/conversations", async (req: AuthRequest, res: Response) => {
  try {
    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 160) : "New conversation";
    const [row] = await db.insert(aiConversations).values({
      id: randomUUID(), organizationId: req.organizationId!, ownerUserId: req.userId!, title: title || "New conversation",
    }).returning();
    res.status(201).json(row);
  } catch (error) { sendRouteError(res, error, "POST /api/ai/conversations", "Failed to create conversation"); }
});

router.get("/conversations/:id", async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    let conversation = await ownedConversation(id, req);
    if (!conversation) {
      const [share] = await db.select({ id: aiConversationShares.id }).from(aiConversationShares).innerJoin(member, and(
        eq(member.userId, aiConversationShares.sharedWithUserId), eq(member.organizationId, aiConversationShares.organizationId),
      )).where(and(
        eq(aiConversationShares.organizationId, req.organizationId!), eq(aiConversationShares.conversationId, id),
        eq(aiConversationShares.sharedWithUserId, req.userId!),
      )).limit(1);
      if (share) {
        [conversation] = await db.select().from(aiConversations).where(and(
          eq(aiConversations.id, id), eq(aiConversations.organizationId, req.organizationId!),
        )).limit(1);
      }
    }
    if (!conversation) { res.status(404).json({ error: "Conversation not found" }); return; }
    const messages = await db.select().from(aiMessages).where(and(
      eq(aiMessages.conversationId, id), eq(aiMessages.organizationId, req.organizationId!),
    )).orderBy(asc(aiMessages.sequence));
    res.json({ ...conversation, messages });
  } catch (error) { sendRouteError(res, error, "GET /api/ai/conversations/:id", "Failed to fetch conversation"); }
});

router.delete("/conversations/:id", async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await db.delete(aiConversations).where(and(
      eq(aiConversations.id, String(req.params.id)), eq(aiConversations.organizationId, req.organizationId!), eq(aiConversations.ownerUserId, req.userId!),
    )).returning({ id: aiConversations.id });
    if (!deleted.length) { res.status(404).json({ error: "Conversation not found" }); return; }
    res.status(204).end();
  } catch (error) { sendRouteError(res, error, "DELETE /api/ai/conversations/:id", "Failed to delete conversation"); }
});

router.get("/conversations/:id/shares", async (req: AuthRequest, res: Response) => {
  try {
    const conversationId = String(req.params.id);
    if (!await ownedConversation(conversationId, req)) { res.status(404).json({ error: "Conversation not found" }); return; }
    const rows = await db.select({
      id: aiConversationShares.id, userId: member.userId, name: user.name,
      shared: isNotNull(aiConversationShares.id),
    }).from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .leftJoin(aiConversationShares, and(
        eq(aiConversationShares.sharedWithUserId, member.userId),
        eq(aiConversationShares.organizationId, member.organizationId),
        eq(aiConversationShares.conversationId, conversationId),
      ))
      .where(eq(member.organizationId, req.organizationId!));
    res.json(rows);
  } catch (error) { sendRouteError(res, error, "GET /api/ai/conversations/:id/shares", "Failed to fetch shares"); }
});

router.post("/conversations/:id/shares", async (req: AuthRequest, res: Response) => {
  try {
    const conversationId = String(req.params.id);
    const userId = req.body?.userId;
    if (typeof userId !== "string" || !userId || userId === req.userId) { res.status(400).json({ error: "Choose another active organisation member" }); return; }
    if (!await ownedConversation(conversationId, req)) { res.status(404).json({ error: "Conversation not found" }); return; }
    const [activeMember] = await db.select({ userId: member.userId }).from(member).where(and(
      eq(member.organizationId, req.organizationId!), eq(member.userId, userId),
    )).limit(1);
    if (!activeMember) { res.status(400).json({ error: "Choose an active organisation member" }); return; }
    const [row] = await db.insert(aiConversationShares).values({
      id: randomUUID(), organizationId: req.organizationId!, conversationId, sharedWithUserId: userId,
    }).onConflictDoNothing().returning();
    res.status(row ? 201 : 200).json(row ?? { conversationId, userId });
  } catch (error) { sendRouteError(res, error, "POST /api/ai/conversations/:id/shares", "Failed to share conversation"); }
});

router.delete("/conversations/:id/shares/:userId", async (req: AuthRequest, res: Response) => {
  try {
    const conversationId = String(req.params.id);
    if (!await ownedConversation(conversationId, req)) { res.status(404).json({ error: "Conversation not found" }); return; }
    await db.delete(aiConversationShares).where(and(
      eq(aiConversationShares.organizationId, req.organizationId!), eq(aiConversationShares.conversationId, conversationId),
      eq(aiConversationShares.sharedWithUserId, String(req.params.userId)),
    ));
    res.status(204).end();
  } catch (error) { sendRouteError(res, error, "DELETE /api/ai/conversations/:id/shares/:userId", "Failed to remove share"); }
});

router.post("/conversations/:id/messages", async (req: AuthRequest, res: Response) => {
  const body = parseMessage(req.body);
  if (!body) { res.status(400).json({ error: "Enter a message within the allowed length" }); return; }
  const organizationId = req.organizationId!;
  const conversationId = String(req.params.id);
  const month = monthKey();
  const estimate = Math.ceil(body.content.length / 4) + 4096;
  let releaseSlot: (() => void) | undefined;
  let quotaReserved = false;
  try {
    const conversation = await ownedConversation(conversationId, req);
    if (!conversation) { res.status(404).json({ error: "Conversation not found" }); return; }
    const config = await readAiConfig(organizationId);
    if (!aiConfigReady(config)) { res.status(409).json({ error: "The AI assistant is not set up for this organization" }); return; }
    let opened;
    try { opened = openAiConfig(organizationId, config); } catch (error) {
      res.status(409).json({ error: error instanceof SecretUnreadableError ? error.message : "Failed to answer" }); return;
    }
    const slot = takeChatSlot(req.userId!, organizationId);
    if ("refusal" in slot) { res.status(429).json({ error: "Too many requests" }); return; }
    releaseSlot = slot.release;
    const reserved = await db.execute(sql`INSERT INTO ai_usage_monthly (organization_id, month, reserved_tokens)
      VALUES (${organizationId}, ${month}, ${estimate})
      ON CONFLICT (organization_id, month) DO UPDATE SET reserved_tokens = ai_usage_monthly.reserved_tokens + ${estimate}
      WHERE ai_usage_monthly.input_tokens + ai_usage_monthly.output_tokens + ai_usage_monthly.estimated_tokens + ai_usage_monthly.reserved_tokens + ${estimate} <= ai_usage_monthly.cap
      RETURNING organization_id`);
    if (!reserved.length) { res.status(429).json({ error: "The organisation has reached its monthly AI token limit" }); return; }
    quotaReserved = true;
    const prior = await db.select().from(aiMessages).where(and(
      eq(aiMessages.conversationId, conversationId), eq(aiMessages.organizationId, organizationId),
    )).orderBy(asc(aiMessages.sequence));
    const sequence = (prior.at(-1)?.sequence ?? -1) + 1;
    const history: AiHistoryMessage[] = [
      ...historyFromRows(prior),
      { role: "user", content: body.content },
    ];
    const controller = new AbortController();
    res.on("close", () => { if (!res.writableFinished) controller.abort(); });
    const deadline = AbortSignal.timeout(AI_TURN_TIMEOUT_SECONDS * 1000);
    const signal = AbortSignal.any([controller.signal, deadline]);
    const stream = runAssistantTurn({
      config: opened,
      organizationId,
      orgRole: req.orgRole ?? "",
      userName: req.user?.name ?? "",
      locale: body.locale,
      timeZone: body.timeZone,
      history,
      signal,
    });

    // The first event is awaited before any header goes out, so a provider
    // failure can still be answered with a real status code.
    let first: IteratorResult<AiStreamEvent, void>;
    try {
      first = await stream.next();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (deadline.aborted) {
        res.status(504).json({ error: providerFailure(new AiProviderError(504)) });
        return;
      }
      if (
        error instanceof AiProviderError ||
        error instanceof InsecureEndpointError ||
        error instanceof BlockedAddressError
      ) {
        res.status(502).json({ error: providerFailure(error) });
        return;
      }
      sendRouteError(res, error, "POST /api/ai/conversations/:id/messages", "Failed to answer");
      return;
    }

    res.status(200).set(STREAM_HEADERS);
    res.flushHeaders();
    const send = (event: unknown) => res.write(`${JSON.stringify(event)}\n`);
    let answer = "";
    const cards: AiCard[] = [];
    let cardTotal = 0;
    const drafts: AiDraft[] = [];
    const handle = (event: AiStreamEvent) => {
      if (event.type === "delta") answer += event.text;
      else if (event.type === "cards") {
        const room = MAX_CARDS_PER_TURN - cards.length;
        if (room > 0) cards.push(...event.items.slice(0, room));
        cardTotal = Math.max(cardTotal, event.total);
      } else if (event.type === "draft") {
        if (drafts.length < MAX_DRAFTS_PER_TURN) drafts.push(event.draft);
      }
      send(event);
    };
    try {
      if (!first.done) {
        handle(first.value);
        for await (const event of stream) handle(event);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        send({
          type: "error",
          message: deadline.aborted
            ? providerFailure(new AiProviderError(504))
            : providerFailure(error),
        });
        res.end();
      }
      return;
    }
    if (controller.signal.aborted) return;
    const data: AiMessageData | null =
      cards.length > 0 || drafts.length > 0
        ? {
            ...(cards.length > 0 ? { cards, cardTotal: cardTotal || cards.length } : {}),
            ...(drafts.length > 0 ? { drafts } : {}),
          }
        : null;
    const outputEstimate = Math.ceil(answer.length / 4);
    await db.transaction(async (tx) => {
      await tx.insert(aiMessages).values([
        {
          id: randomUUID(),
          organizationId,
          conversationId,
          sequence,
          role: "user",
          content: body.content,
          data: null,
        },
        { id: randomUUID(), organizationId, conversationId, sequence: sequence + 1, role: "assistant", content: answer, data },
      ]);
      await tx.update(aiConversations).set({
        updatedAt: new Date(), title: sequence === 0 ? body.content.slice(0, 160) : conversation.title,
      }).where(eq(aiConversations.id, conversationId));
      await tx.update(aiUsageMonthly).set({
        reservedTokens: sql`greatest(0, ${aiUsageMonthly.reservedTokens} - ${estimate})`,
        estimatedTokens: sql`${aiUsageMonthly.estimatedTokens} + ${estimate + outputEstimate}`,
      }).where(and(eq(aiUsageMonthly.organizationId, organizationId), eq(aiUsageMonthly.month, month)));
    });
    quotaReserved = false;
    send({ type: "done" });
    res.end();
  } catch (error) {
    if (!res.headersSent) {
      sendRouteError(res, error, "POST /api/ai/conversations/:id/messages", "Failed to answer");
    } else {
      logError("POST /api/ai/conversations/:id/messages failed after headers", error, organizationId);
      res.write(`${JSON.stringify({ type: "error", message: "Failed to answer" })}\n`);
      res.end();
    }
  } finally {
    if (quotaReserved) await db.update(aiUsageMonthly).set({
      reservedTokens: sql`greatest(0, ${aiUsageMonthly.reservedTokens} - ${estimate})`,
    }).where(and(eq(aiUsageMonthly.organizationId, organizationId), eq(aiUsageMonthly.month, month)));
    releaseSlot?.();
  }
});

export default router;
