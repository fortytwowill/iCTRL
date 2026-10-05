import nodemailer from "npm:nodemailer@6.9.16";
import { createClient } from "npm:@supabase/supabase-js@2.93.3";
import { captureServerEvent } from "../_shared/posthog.ts";

type NotificationKind = "warning_3d" | "warning_2d" | "warning_1d" | "expired";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const appUrl = (Deno.env.get("APP_URL") ?? Deno.env.get("SITE_URL") ?? "http://localhost:8080").replace(/\/+$/, "");
const subscribeUrl = `${appUrl}/subscribe`;

const smtpHost = Deno.env.get("SMTP_HOST") ?? "";
const smtpPort = Number(Deno.env.get("SMTP_PORT") ?? "587");
const smtpUser = Deno.env.get("SMTP_USER") ?? "";
const smtpPass = Deno.env.get("SMTP_PASS") ?? "";
const smtpFrom = Deno.env.get("TRIAL_EMAIL_FROM") ?? smtpUser;

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

function badRequest(message: string, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function getNotificationKind(daysLeft: number): NotificationKind | null {
  if (daysLeft <= 0) return "expired";
  if (daysLeft === 1) return "warning_1d";
  if (daysLeft === 2) return "warning_2d";
  if (daysLeft === 3) return "warning_3d";
  return null;
}

function formatDate(value: string): string {
  try {
    return new Date(value).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return value;
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isControlCode(code: number): boolean {
  return (code >= 0x00 && code <= 0x1f) || (code >= 0x7f && code <= 0x9f);
}

function sanitizeSubject(value: string): string {
  return (
    Array.from(value)
      .map((ch) => (isControlCode(ch.codePointAt(0) ?? 0) ? " " : ch))
      .join("") || ""
  ).trim();
}

function buildEmail(orgName: string, trialEndsAt: string, kind: NotificationKind) {
  const endDate = formatDate(trialEndsAt);
  const safeOrgName = escapeHtml(orgName);
  const subjectOrgName = sanitizeSubject(orgName);

  if (kind === "expired") {
    return {
      subject: `Your ${subjectOrgName} trial has expired`,
      html: `
        <p>Hello,</p>
        <p>Your free trial for <strong>${safeOrgName}</strong> has expired.</p>
        <p>Your account is now locked until a paid subscription is activated.</p>
        <p><a href="${subscribeUrl}">Subscribe now to restore access</a></p>
        <p>Trial ended on: ${endDate}</p>
      `,
    };
  }

  const days = kind === "warning_3d" ? 3 : kind === "warning_2d" ? 2 : 1;
  return {
    subject: `${days} day${days === 1 ? "" : "s"} left in your ${subjectOrgName} trial`,
    html: `
      <p>Hello,</p>
      <p>Your free trial for <strong>${safeOrgName}</strong> will expire in <strong>${days} day${days === 1 ? "" : "s"}</strong>.</p>
      <p>Trial end date: ${endDate}</p>
      <p><a href="${subscribeUrl}">Choose a plan to avoid interruption</a></p>
    `,
  };
}

async function sendMail(to: string, subject: string, html: string) {
  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: smtpUser && smtpPass ? { user: smtpUser, pass: smtpPass } : undefined,
  });

  await transporter.sendMail({
    from: smtpFrom,
    to,
    subject,
    html,
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return badRequest("Method not allowed", 405);
  if (!supabaseUrl || !serviceRoleKey) return badRequest("Missing Supabase environment", 500);
  if (!smtpHost || !smtpFrom) return badRequest("Missing SMTP configuration for trial notifications", 500);

  const now = new Date();
  const summary = {
    scannedOrgs: 0,
    sentEmails: 0,
    skippedExisting: 0,
    failedEmails: 0,
    expiredOrgsMarked: 0,
  };

  const { data: trialingOrgs, error: orgError } = await supabaseAdmin
    .from("organizations")
    .select("id, name, trial_ends_at, subscription_status")
    .eq("subscription_status", "trialing")
    .not("trial_ends_at", "is", null);

  if (orgError) return badRequest(orgError.message, 500);

  for (const org of trialingOrgs ?? []) {
    summary.scannedOrgs += 1;
    const trialEndsAt = org.trial_ends_at as string;
    const daysLeft = Math.ceil((new Date(trialEndsAt).getTime() - now.getTime()) / 86_400_000);
    const kind = getNotificationKind(daysLeft);
    if (!kind) continue;

    const { data: activeSub } = await supabaseAdmin
      .from("subscriptions")
      .select("id")
      .eq("organization_id", org.id)
      .in("status", ["active", "past_due"])
      .limit(1)
      .maybeSingle();

    if (activeSub) continue;

    const { data: members, error: membersError } = await supabaseAdmin
      .rpc("get_org_user_emails", { p_org_id: org.id });

    if (membersError) {
      console.error("trial notifier: get_org_user_emails failed", org.id, membersError.message);
      continue;
    }

    for (const member of members ?? []) {
      const email = String(member.email ?? "").toLowerCase().trim();
      if (!email) continue;

      const { data: existing } = await supabaseAdmin
        .from("trial_email_notifications")
        .select("id")
        .eq("organization_id", org.id)
        .eq("email", email)
        .eq("notification_type", kind)
        .maybeSingle();

      if (existing) {
        summary.skippedExisting += 1;
        continue;
      }

      const mail = buildEmail(org.name as string, trialEndsAt, kind);
      try {
        await sendMail(email, mail.subject, mail.html);
        summary.sentEmails += 1;
        await supabaseAdmin.from("trial_email_notifications").insert({
          organization_id: org.id,
          email,
          notification_type: kind,
        });
      } catch (error) {
        summary.failedEmails += 1;
        console.error("trial notifier: email failed", org.id, email, (error as Error).message);
      }
    }

    if (kind === "expired") {
      const { error: expireError } = await supabaseAdmin
        .from("organizations")
        .update({ subscription_status: "expired", updated_at: new Date().toISOString() })
        .eq("id", org.id)
        .eq("subscription_status", "trialing");

      if (!expireError) {
        summary.expiredOrgsMarked += 1;
        await captureServerEvent({
          event: "trial_expired",
          distinctId: `org:${org.id}`,
          organizationId: org.id,
          functionName: "trial-lifecycle-notifier",
          dedupeKey: `trial-lifecycle-notifier:${org.id}:trial_expired:${new Date().toISOString().slice(0, 10)}`,
          properties: {
            previousPlan: "trial",
          },
        });
      }
    }
  }

  return new Response(JSON.stringify({ success: true, ...summary }), {
    headers: { "Content-Type": "application/json" },
  });
});
