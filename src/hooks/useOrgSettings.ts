import type { AlertRules } from "@shared/alerts";
import type { AbcThresholds } from "@shared/stock";
import type { QueryKey } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { request } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";
import { useOrgQuery } from "@/hooks/useOrgQuery";
import { useSavingMutation } from "@/hooks/useSavingMutation";

/** The settings every member may read: the project label, and whether the AI assistant is ready. */
export function useSettings() {
  return useOrgQuery<Record<string, unknown>>(queryKeys.settings, "/settings");
}

/**
 * The organisation's own noun for "Projects" (some call them Jobs, Work Orders, Sites).
 * `stored` is undefined until somebody sets one; `data` then holds the translated default.
 */
export function useProjectLabel() {
  const { t } = useTranslation();
  const { data: settings, isLoading, isError, refetch } = useSettings();
  const raw = settings?.projectLabel;
  const stored = typeof raw === "string" && raw.trim() ? raw : undefined;
  return { data: stored ?? t("logs.projects"), stored, isLoading, isError, refetch };
}

export function useUpdateProjectLabel() {
  return useSavingMutation({
    save: (label: string) => request("/settings", { method: "PUT", body: { projectLabel: label } }),
    invalidates: [queryKeys.settings.all],
    waitForRefresh: true,
    saved: "misc.projectLabelUpdated",
  });
}

export function useABCThresholds() {
  return useOrgQuery<AbcThresholds>(queryKeys.abcThresholds, "/settings/abc-thresholds");
}

export function useUpdateABCThresholds() {
  return useSavingMutation({
    save: (thresholds: AbcThresholds) =>
      request("/settings/abc-thresholds", { method: "POST", body: thresholds }),
    invalidates: [queryKeys.abcThresholds.all],
    waitForRefresh: true,
    saved: "misc.abcUpdated",
  });
}

function useUpdateIntegration<Values>(path: string, saved: string, invalidates: readonly QueryKey[]) {
  return useSavingMutation({
    save: (values: Values) => request(path, { method: "PUT", body: values }),
    invalidates,
    waitForRefresh: true,
    saved,
    savedTitle: "misc.saved",
  });
}

export interface EmailSettingsView {
  /** The stored key is never returned; only whether one exists. */
  hasResendApiKey: boolean;
  from?: string;
  /** Switches stock alert emails only; account mail always sends. */
  enabled: boolean;
  /** Every address receives every alert email. */
  alertRecipients: string[];
}

export function useEmailSettings() {
  return useOrgQuery<EmailSettingsView>(queryKeys.emailSettings, "/settings/email");
}

export function useUpdateEmailSettings() {
  return useUpdateIntegration<
    Partial<Omit<EmailSettingsView, "hasResendApiKey">> & { resendApiKey?: string }
  >("/settings/email", "misc.emailSettingsUpdated", [
    queryKeys.emailSettings.all,
    // Alerts can only use a channel that is ready.
    queryKeys.alertSettings.all,
  ]);
}

export interface SmsSettingsView {
  enabled: boolean;
  accountSid: string;
  fromNumber: string;
  /** Every number receives every alert text. */
  alertRecipients: string[];
  /** The stored token is never returned; only whether one exists. */
  hasAuthToken: boolean;
}

export function useSmsSettings() {
  return useOrgQuery<SmsSettingsView>(queryKeys.smsSettings, "/settings/sms");
}

export function useUpdateSmsSettings() {
  return useUpdateIntegration<Partial<Omit<SmsSettingsView, "hasAuthToken">> & { authToken?: string }>(
    "/settings/sms",
    "misc.smsSettingsUpdated",
    [queryKeys.smsSettings.all, queryKeys.alertSettings.all],
  );
}

export interface AlertSettingsView {
  rules: AlertRules;
  /** An alert recipient is set and a mail transport exists. */
  emailReady: boolean;
  /** Twilio is switched on and complete. */
  smsReady: boolean;
}

export function useAlertSettings() {
  return useOrgQuery<AlertSettingsView>(queryKeys.alertSettings, "/settings/alerts");
}

export function useUpdateAlertSettings() {
  return useSavingMutation({
    save: (rules: AlertRules) => request("/settings/alerts", { method: "PUT", body: { rules } }),
    invalidates: [queryKeys.alertSettings.all],
    waitForRefresh: true,
    saved: "misc.alertSettingsUpdated",
    savedTitle: "misc.saved",
  });
}

export interface AIAssistantConfigView {
  enabled: boolean;
  endpoint: string;
  model: string;
  /** The stored key is never returned; only whether one exists. */
  hasApiKey: boolean;
}

export function useAIAssistantConfig() {
  return useOrgQuery<AIAssistantConfigView>(queryKeys.aiAssistantConfig, "/settings/ai-assistant");
}

export function useUpdateAIAssistantConfig() {
  return useUpdateIntegration<Partial<Omit<AIAssistantConfigView, "hasApiKey">> & { apiKey?: string }>(
    "/settings/ai-assistant",
    "misc.aiSettingsUpdated",
    [queryKeys.aiAssistantConfig.all, queryKeys.settings.all],
  );
}

/** A DSN is public by design: every member's browser reports its own errors with it. */
export interface SentrySettingsView {
  /** "" when error reporting is off. */
  dsn: string;
}

export function useSentrySettings() {
  // Every open tab reports with it, so each has to notice when it is removed or replaced.
  return useOrgQuery<SentrySettingsView>(queryKeys.sentrySettings, "/settings/sentry", {
    refetchInterval: 5 * 60_000,
  });
}

export function useUpdateSentrySettings() {
  return useUpdateIntegration<SentrySettingsView>("/settings/sentry", "misc.sentrySettingsUpdated", [
    queryKeys.sentrySettings.all,
  ]);
}
