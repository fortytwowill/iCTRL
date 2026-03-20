import type { Json } from "@/integrations/supabase/types";

export const TERMS_DOCUMENT_KEY = "platform_terms";
export const TERMS_DOCUMENT_TITLE = "Terms and Conditions";

const LOCAL_TERMS_ACCEPTANCE_KEY = "inventoryctrl:terms-acceptance";
const FALLBACK_TERMS_EFFECTIVE_AT = "2026-03-08T00:00:00.000Z";
const FALLBACK_TERMS_VERSION = "2026-03-08";

const FALLBACK_SUMMARY_BULLETS = [
  "InventoryCTRL depends on third-party hosting, database, email, payment, analytics, and network providers.",
  "InventoryCTRL does not guarantee uninterrupted service, prevention of data loss, or immunity from security incidents.",
  "Your organization is responsible for backups, exports, credentials, device security, and review of operational outputs.",
  "Do not store regulated or highly sensitive data unless a separate written agreement expressly allows it.",
  "The agreement limits warranties and excludes liability for indirect, consequential, and most data-loss damages.",
];

const FALLBACK_TERMS_MARKDOWN = `# Terms and Conditions

Effective date: March 8, 2026
Version: 2026-03-08

These Terms and Conditions (the "Terms") are a binding agreement between you and [[Legal Entity Name]] ("InventoryCTRL", "we", "our", or "us") for access to and use of the InventoryCTRL software, website, APIs, and related services (collectively, the "Service"). By clicking "Accept Terms and Continue" or by otherwise accessing or using the Service after acceptance is required, you agree to these Terms.

## 1. Authority to Accept

If you accept these Terms on behalf of a company, organization, or other legal entity, you represent that you have authority to bind that entity. If you do not have that authority, do not accept these Terms or use the Service.

## 2. Scope of Service

InventoryCTRL is a project-based inventory and materials tracking platform for operational business use. It is not customized for safety-critical, emergency response, medical, life-support, transportation control, hazardous operations, or any use where failure, delay, or inaccurate data could lead to death, personal injury, environmental harm, regulatory breach, or major property damage.

## 3. Customer Data and Limited License

You retain ownership of the data, content, files, labels, logs, exports, and other information you submit to the Service ("Customer Data"). You grant us a limited, non-exclusive right to host, process, transmit, copy, and display Customer Data solely as necessary to operate, secure, support, and improve the Service.

## 4. Customer Responsibilities

You are responsible for:
- the accuracy, legality, and completeness of Customer Data;
- maintaining independent backups, exports, and records for your operations;
- configuring your workflows, roles, devices, scanners, browsers, and integrations appropriately;
- keeping login credentials, recovery methods, and endpoint devices secure;
- reviewing logs, exports, and outputs before relying on them for operational, accounting, billing, or customer-facing decisions; and
- ensuring your use of the Service complies with applicable laws, contracts, and internal policies.

## 5. Prohibited Sensitive Data

Unless we expressly agree otherwise in a separate written agreement, you may not store or transmit through the Service any payment card data subject to PCI DSS, protected health information, government-issued identification numbers, bank account credentials, biometric identifiers, highly sensitive personal data, special-category personal data, export-controlled data, or any other regulated or unusually sensitive information.

## 6. Third-Party Infrastructure and Dependencies

The Service depends on third-party infrastructure and providers, which may include hosting, database, networking, email delivery, analytics, authentication, payment, storage, and related technology vendors. We do not own or control all of those systems, and their performance, outages, security events, changes, or failures may affect the Service.

## 7. Security and Availability Notice

We may use commercially reasonable efforts to operate and secure the Service, but we do not guarantee that the Service will be uninterrupted, timely, error-free, fully secure, or free from loss, corruption, destruction, interception, ransomware, malware, intrusion, leakage, or unauthorized access. You acknowledge that internet services and third-party infrastructure inherently involve operational and security risk.

## 8. No Warranty; As-Is Service

The Service is provided on an "as is" and "as available" basis to the maximum extent permitted by law. To the fullest extent permitted by law, InventoryCTRL disclaims all warranties and conditions, express, implied, statutory, or otherwise, including implied warranties of merchantability, fitness for a particular purpose, title, non-infringement, quiet enjoyment, accuracy, and reliability.

## 9. Limitation of Liability

To the fullest extent permitted by law, InventoryCTRL and its affiliates, officers, employees, contractors, licensors, and service providers will not be liable for any indirect, incidental, special, exemplary, punitive, or consequential damages, or for any loss of profits, revenue, goodwill, business interruption, data, corruption, restoration costs, procurement of substitute services, or security incidents, even if advised of the possibility of such damages.

To the fullest extent permitted by law, the total aggregate liability of InventoryCTRL arising out of or relating to the Service or these Terms will not exceed the greater of (a) the fees you paid to InventoryCTRL for the Service during the twelve months before the event giving rise to the claim, or (b) one hundred Canadian dollars (CAD $100).

## 10. Indemnity

You will defend, indemnify, and hold harmless InventoryCTRL and its affiliates, officers, employees, contractors, licensors, and service providers from and against claims, liabilities, damages, judgments, losses, costs, and expenses (including reasonable legal fees) arising out of or related to Customer Data, your misuse of the Service, your breach of these Terms, your violation of law, or unauthorized access caused by your credentials, devices, personnel, or integrations.

## 11. Suspension and Termination

We may suspend or restrict access to the Service if reasonably necessary to protect the Service, investigate misconduct, comply with law, respond to a security issue, prevent harm, or enforce these Terms. We may also terminate access for material breach, unlawful use, or continued misuse. You may stop using the Service at any time.

## 12. Changes to the Service and Terms

We may modify the Service or these Terms from time to time. If we make a material change to the active Terms, continued use may require a new acceptance. The version in effect at the time of acceptance will govern until a new acceptance is required.

## 13. Notices

Operational or legal notices may be provided through the Service, by email, or by posting an updated version of these Terms. Notices to InventoryCTRL must be sent to [[Notice Email]].

## 14. Governing Law and Venue

These Terms are governed by the laws of [[Governing Law]], without regard to conflict-of-law rules. The courts located in [[Venue]] will have exclusive jurisdiction over disputes arising out of or relating to these Terms or the Service, except where applicable law requires otherwise.

## 15. Entire Agreement

These Terms are the entire agreement between you and InventoryCTRL regarding the Service, unless we enter into a separate written agreement that expressly supersedes part of these Terms. If any provision is unenforceable, the remaining provisions will remain in effect.`;

export type TermsSource = "remote" | "fallback";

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
  source: TermsSource;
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

type LocalTermsAcceptance = {
  documentKey: string;
  version: string;
  acceptedAt: string;
};

export function isLocalTermsFallbackEnabled() {
  const configuredValue = (import.meta.env.VITE_ENABLE_LOCAL_TERMS_FALLBACK ?? "")
    .trim()
    .toLowerCase();

  return import.meta.env.DEV || import.meta.env.MODE === "test" || configuredValue === "true";
}

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readLocalTermsAcceptance(): LocalTermsAcceptance | null {
  if (!canUseStorage()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_TERMS_ACCEPTANCE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<LocalTermsAcceptance>;
    if (
      parsed.documentKey !== TERMS_DOCUMENT_KEY ||
      typeof parsed.version !== "string" ||
      typeof parsed.acceptedAt !== "string"
    ) {
      return null;
    }

    return {
      documentKey: parsed.documentKey,
      version: parsed.version,
      acceptedAt: parsed.acceptedAt,
    };
  } catch {
    return null;
  }
}

function resolveAcceptedAt(document: LegalDocument | null, remoteAcceptedAt?: string | null) {
  if (remoteAcceptedAt) {
    return remoteAcceptedAt;
  }

  const localAcceptance = readLocalTermsAcceptance();
  if (
    document &&
    localAcceptance &&
    localAcceptance.documentKey === document.documentKey &&
    localAcceptance.version === document.version
  ) {
    return localAcceptance.acceptedAt;
  }

  return null;
}

function normalizeDocumentTitle(documentKey?: string, title?: string) {
  if (documentKey === TERMS_DOCUMENT_KEY) {
    return TERMS_DOCUMENT_TITLE;
  }

  if (title?.trim()) {
    return title.trim();
  }

  return TERMS_DOCUMENT_TITLE;
}

export function getFallbackTermsDocument(): LegalDocument {
  return {
    id: "fallback-platform-terms",
    documentKey: TERMS_DOCUMENT_KEY,
    version: FALLBACK_TERMS_VERSION,
    title: TERMS_DOCUMENT_TITLE,
    bodyMarkdown: FALLBACK_TERMS_MARKDOWN,
    summaryBullets: FALLBACK_SUMMARY_BULLETS,
    effectiveAt: FALLBACK_TERMS_EFFECTIVE_AT,
  };
}

export function createDefaultTermsStatus(): TermsStatus {
  return {
    isLoading: false,
    needsAcceptance: false,
    acceptedAt: null,
    document: null,
    error: null,
    source: "remote",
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
    !row.body_markdown ||
    !row.effective_at
  ) {
    return null;
  }

  return {
    id: row.id,
    documentKey: row.document_key,
    version: row.version,
    title: normalizeDocumentTitle(row.document_key, row.title),
    bodyMarkdown: row.body_markdown,
    summaryBullets: normalizeSummaryBullets(row.summary_bullets),
    effectiveAt: row.effective_at,
  };
}

export function normalizeTermsStatus(row: RequiredTermsStatusRow | null | undefined): Omit<TermsStatus, "isLoading" | "error"> {
  const document = normalizeLegalDocument(row);

  if (!document) {
    return getFallbackTermsStatus();
  }

  const acceptedAt = resolveAcceptedAt(document, row?.accepted_at ?? null);

  return {
    document,
    acceptedAt,
    needsAcceptance: !acceptedAt,
    source: "remote",
  };
}

export function getFallbackTermsStatus(): Omit<TermsStatus, "isLoading" | "error"> {
  const document = getFallbackTermsDocument();
  const acceptedAt = resolveAcceptedAt(document);

  return {
    document,
    acceptedAt,
    needsAcceptance: !acceptedAt,
    source: "fallback",
  };
}

export function recordLocalTermsAcceptance(document: Pick<LegalDocument, "documentKey" | "version">) {
  const acceptedAt = new Date().toISOString();

  if (canUseStorage()) {
    window.localStorage.setItem(
      LOCAL_TERMS_ACCEPTANCE_KEY,
      JSON.stringify({
        documentKey: document.documentKey,
        version: document.version,
        acceptedAt,
      } satisfies LocalTermsAcceptance),
    );
  }

  return acceptedAt;
}

