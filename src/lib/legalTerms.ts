import type { Json } from "@/integrations/supabase/types";

export const TERMS_DOCUMENT_KEY = "platform_terms";

export type LegalDocument = {
  id: string;
  documentKey: string;
  version: string;
  title: string;
  bodyMarkdown: string;
  summaryBullets: string[];
  effectiveAt: string;
};

export type TermsStatus = {
  isLoading: boolean;
  needsAcceptance: boolean;
  acceptedAt: string | null;
  document: LegalDocument | null;
  error: string | null;
};

type LegalDocumentRow = {
  id: string;
  document_key: string;
  version: string;
  title: string;
  body_markdown: string;
  summary_bullets: Json;
  effective_at: string;
};

type RequiredTermsStatusRow = Partial<LegalDocumentRow> & {
  accepted_at?: string | null;
  needs_acceptance?: boolean | null;
};

export function createDefaultTermsStatus(): TermsStatus {
  return {
    isLoading: false,
    needsAcceptance: false,
    acceptedAt: null,
    document: null,
    error: null,
  };
}

export function normalizeSummaryBullets(value: Json | null | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function normalizeLegalDocument(row: Partial<LegalDocumentRow> | null | undefined): LegalDocument | null {
  if (
    !row?.id ||
    !row.document_key ||
    !row.version ||
    !row.title ||
    !row.body_markdown ||
    !row.effective_at
  ) {
    return null;
  }

  return {
    id: row.id,
    documentKey: row.document_key,
    version: row.version,
    title: row.title,
    bodyMarkdown: row.body_markdown,
    summaryBullets: normalizeSummaryBullets(row.summary_bullets),
    effectiveAt: row.effective_at,
  };
}

export function normalizeTermsStatus(row: RequiredTermsStatusRow | null | undefined): Omit<TermsStatus, "isLoading" | "error"> {
  const document = normalizeLegalDocument(row);
  const acceptedAt = row?.accepted_at ?? null;
  const needsAcceptance = row?.needs_acceptance ?? (!document || !acceptedAt);

  return {
    document,
    acceptedAt,
    needsAcceptance,
  };
}
