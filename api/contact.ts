import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";

const rateWindowMs = 60 * 60 * 1000;
const rateLimitMax = 5;

type RateEntry = {
  count: number;
  windowStart: number;
};

declare global {
  // eslint-disable-next-line no-var
  var __contactRateMap__: Map<string, RateEntry> | undefined;
}

const rateMap = globalThis.__contactRateMap__ ?? new Map<string, RateEntry>();
globalThis.__contactRateMap__ = rateMap;

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  company: z.string().trim().max(120).optional().or(z.literal("")),
  message: z.string().trim().min(10).max(4000),
  website: z.string().max(0).optional().or(z.literal("")),
  loadTime: z.number().int().positive(),
});

function getClientIp(request: VercelRequest): string {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].split(",")[0].trim();
  }
  return request.socket.remoteAddress ?? "unknown";
}

function isRateLimited(ip: string, now: number): boolean {
  const entry = rateMap.get(ip);
  if (!entry) {
    rateMap.set(ip, { count: 1, windowStart: now });
    return false;
  }

  if (now - entry.windowStart > rateWindowMs) {
    rateMap.set(ip, { count: 1, windowStart: now });
    return false;
  }

  if (entry.count >= rateLimitMax) {
    return true;
  }

  entry.count += 1;
  rateMap.set(ip, entry);
  return false;
}

async function sendWithResend(payload: {
  name: string;
  email: string;
  company?: string;
  message: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_TO_EMAIL;
  const from = process.env.CONTACT_FROM_EMAIL ?? "InventoryCTRL Contact <onboarding@resend.dev>";

  if (!apiKey || !to) {
    throw new Error("Contact email is not configured.");
  }

  const subject = `Contact request from ${payload.name}`;
  const companyText = payload.company?.trim() ? payload.company.trim() : "Not provided";
  const textBody = [
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Company: ${companyText}`,
    "",
    payload.message,
  ].join("\n");

  const htmlBody = `
    <p><strong>Name:</strong> ${escapeHtml(payload.name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(payload.email)}</p>
    <p><strong>Company:</strong> ${escapeHtml(companyText)}</p>
    <p><strong>Message:</strong></p>
    <p>${escapeHtml(payload.message).replace(/\n/g, "<br/>")}</p>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text: textBody,
      html: htmlBody,
      reply_to: payload.email,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Resend error: ${details}`);
  }
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ ok: false, error: "Method not allowed." });
  }

  const parsed = contactSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ ok: false, error: "Invalid form input." });
  }

  const data = parsed.data;
  const now = Date.now();
  const looksBotLike = Boolean(data.website) || now - data.loadTime < 3000;
  if (looksBotLike) {
    return response.status(200).json({ ok: true });
  }

  const ip = getClientIp(request);
  if (isRateLimited(ip, now)) {
    return response.status(429).json({ ok: false, error: "Too many messages. Try again later." });
  }

  try {
    await sendWithResend({
      name: data.name,
      email: data.email,
      company: data.company,
      message: data.message,
    });
    return response.status(200).json({ ok: true });
  } catch (error) {
    console.error("Contact send failed:", error);
    return response.status(500).json({ ok: false, error: "Failed to send message." });
  }
}
