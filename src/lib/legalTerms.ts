import type { Json } from "@/integrations/supabase/types";

export const TERMS_DOCUMENT_KEY = "platform_terms";
export const TERMS_DOCUMENT_TITLE = "Terms and Conditions";

const LOCAL_TERMS_ACCEPTANCE_KEY = "inventoryctrl:terms-acceptance";
const FALLBACK_TERMS_EFFECTIVE_AT = "2026-03-22T00:00:00.000Z";
const FALLBACK_TERMS_VERSION = "20260322";

const FALLBACK_SUMMARY_BULLETS = [
  "iCTRL is a front-end application that depends on third-party providers for hosting, authentication, payments, analytics, email, and data storage.",
  "Customer Data may be processed outside Canada and remains subject to the terms, outages, and practices of third-party infrastructure providers.",
  "Customers are responsible for credentials, lawful data handling, backups, exports, device security, and review of operational outputs.",
  "Highly sensitive or regulated data is prohibited unless a separate written agreement expressly allows it.",
  "The Terms disclaim warranties and significantly limit liability, including for third-party outages, breaches, and data-loss events.",
];

const FALLBACK_TERMS_MARKDOWN = `# Terms and Conditions

Effective date: March 22, 2026
Version: 20260322

These Terms and Conditions (the "Terms") are a binding agreement between you ("Customer", "you", or "your") and Capybara Corporation ("iCTRL", "we", "our", or "us") for access to and use of the iCTRL software, website, APIs, and related services (collectively, the "Service"). By clicking "Accept Terms and Continue" or by otherwise accessing or using the Service after acceptance is required, you agree to these Terms. If you do not agree, you must not access or use the Service.

## 1. Authority to Accept

If you accept these Terms on behalf of a company, organization, or other legal entity, you represent and warrant that you have the authority to bind that entity to these Terms. If you do not have that authority, you must not accept these Terms or use the Service. The entity on whose behalf you accept will be the "Customer" under these Terms and will be jointly responsible with you for compliance.

## 2. Scope of Service

iCTRL is a project-based inventory and materials tracking platform designed for general operational business use. The Service is provided as a front-end application only. All Customer Data (defined in Section 4) is stored, processed, and managed by third-party infrastructure providers (see Section 7).

**The Service is not designed, intended, or authorized for use in connection with:** safety-critical systems, emergency response, medical or life-support applications, transportation control systems, hazardous operations, nuclear facilities, weapons systems, or any use where failure, delay, inaccurate data, or unavailability of the Service could reasonably be expected to lead to death, personal injury, environmental harm, regulatory breach, or significant property damage. You agree not to use the Service for any such purpose.

## 3. Account Registration and Security

You must provide accurate and complete information when creating an account. You are solely responsible for maintaining the confidentiality of your login credentials and for all activity that occurs under your account. You must notify us promptly at [contact@capyco.ca](mailto:contact@capyco.ca) if you become aware of any unauthorized use of your account. We are not liable for any loss arising from unauthorized access to your account that results from your failure to safeguard your credentials.

## 4. Customer Data and Limited License

"Customer Data" means all data, content, files, labels, logs, exports, configurations, and other information that you or your authorized users submit to, create within, or transmit through the Service.

You retain all ownership rights in your Customer Data. You grant us a limited, non-exclusive, worldwide, royalty-free right to access, host, cache, transmit, copy, and display Customer Data solely as necessary to operate, secure, maintain, support, and improve the Service. This license terminates when your Customer Data is deleted from the Service, subject to any reasonable backup retention period.

We will not sell, rent, or share Customer Data with third parties for their own commercial purposes. We may disclose Customer Data where required by law, court order, or valid legal process, and we will provide you with prior notice of such disclosure to the extent permitted by law.

## 5. Customer Responsibilities

You are responsible for:

- the accuracy, legality, and completeness of Customer Data;
- maintaining independent backups, exports, and records outside of the Service, as the Service is not a backup or archival solution;
- configuring your workflows, roles, devices, scanners, browsers, and integrations appropriately;
- keeping login credentials, recovery methods, and endpoint devices secure;
- reviewing all logs, exports, reports, and outputs before relying on them for operational, accounting, billing, compliance, regulatory, or customer-facing decisions;
- ensuring that your use of the Service complies with all applicable federal, provincial, and municipal laws, your contractual obligations, and your internal policies; and
- obtaining all necessary consents from individuals whose personal information you store or process through the Service.

## 6. Prohibited Sensitive Data

Unless we expressly agree otherwise in a separate written agreement, you must not store or transmit through the Service any of the following:

- payment card data subject to PCI DSS;
- protected health information as defined under applicable federal or provincial health privacy legislation;
- government-issued identification numbers (such as Social Insurance Numbers, driver's licence numbers, or passport numbers);
- bank account credentials or financial account access tokens;
- biometric identifiers;
- personal data classified as "sensitive" or "special category" under applicable privacy laws;
- export-controlled data or information subject to national security restrictions; or
- any other category of data that is subject to heightened regulatory protection.

If you store any of the above without our prior written agreement, you do so entirely at your own risk, and you will indemnify us for any resulting claims, penalties, or costs.

## 7. Third-Party Infrastructure and Dependencies

**You acknowledge and agree that iCTRL operates solely as a front-end application.** All Customer Data is stored on, processed by, and transmitted through third-party infrastructure providers, which currently include but are not limited to Supabase (database hosting and authentication), Stripe (payment processing), PostHog (analytics), Resend (transactional email), and Vercel (application hosting), and may include other providers from time to time. These providers may change without notice.

iCTRL does not own, operate, or directly control the servers, databases, networks, or storage systems on which Customer Data resides. As a result:

- we do not guarantee the security, availability, integrity, or confidentiality of Customer Data held by third-party providers;
- we are not responsible for data loss, corruption, deletion, unauthorized access, security breaches, outages, or service interruptions caused by third-party providers;
- third-party providers are subject to their own terms of service, privacy policies, and data processing agreements, and it is your responsibility to review those terms;
- data may be stored, processed, or transferred to servers located outside of Canada, including in the United States, and may be subject to the laws of those jurisdictions; and
- changes, deprecations, outages, or discontinuation of third-party services may affect the availability or functionality of the Service, and iCTRL will not be liable for any resulting disruption.

We will use commercially reasonable efforts to select reputable infrastructure providers, but we make no warranty or representation regarding the acts, omissions, policies, or practices of any third party.

## 8. Privacy and Data Protection

We are committed to handling personal information in accordance with applicable Canadian privacy legislation, including the Personal Information Protection and Electronic Documents Act (PIPEDA), and where applicable, Alberta's Personal Information Protection Act (PIPA), British Columbia's Personal Information Protection Act (PIPA), and Quebec's Act Respecting the Protection of Personal Information in the Private Sector (Law 25).

Our collection, use, and disclosure of personal information is described in our Privacy Policy, available at [/privacy](/privacy), which forms part of these Terms.

Where Customer Data includes personal information of individuals, you represent and warrant that you have obtained all necessary consents and have provided all required notices to those individuals in accordance with applicable law before submitting their personal information to the Service.

You acknowledge that Customer Data may be transferred to and processed in jurisdictions outside of Canada, including the United States, and that such data will be subject to the laws of those jurisdictions. We will use contractual or other means to require that third-party processors provide a comparable level of protection for personal information, consistent with Principle 4.1.3 of Schedule 1 of PIPEDA.

## 9. Data Breach Notification

If we become aware of a breach of security safeguards involving Customer Data that creates a real risk of significant harm to an individual, we will notify you without unreasonable delay and in any event within seventy-two (72) hours of becoming aware of the breach. We will also report the breach to the Office of the Privacy Commissioner of Canada and, where applicable, the relevant provincial privacy commissioner, and will notify affected individuals, as required under PIPEDA and applicable provincial legislation.

Where a breach originates at or is caused by a third-party infrastructure provider, our obligation is limited to forwarding any notice or information we receive from that provider and cooperating reasonably in your response efforts. We are not responsible for the breach response obligations of third-party providers.

## 10. Security and Availability

We will use commercially reasonable efforts to maintain the security and availability of the front-end application. However, we do not guarantee and cannot warrant that the Service will be uninterrupted, timely, error-free, fully secure, or free from data loss, corruption, interception, unauthorized access, ransomware, malware, or other security incidents.

You acknowledge that internet-based services and cloud infrastructure inherently involve operational and security risk, including risks beyond our reasonable control such as distributed denial-of-service attacks, infrastructure provider outages, force majeure events, and internet disruptions.

## 11. Intellectual Property

All right, title, and interest in and to the Service, including all software, code, user interface designs, trademarks, logos, documentation, and other intellectual property, are and remain the exclusive property of Capybara Corporation or its licensors. These Terms do not transfer any ownership interest in the Service to you.

You are granted a limited, non-exclusive, non-transferable, revocable licence to access and use the Service during the term of your subscription, solely for your internal business purposes, in accordance with these Terms.

You must not copy, modify, distribute, sell, lease, sublicense, reverse engineer, decompile, or disassemble any part of the Service, except to the extent that applicable law expressly permits such activity notwithstanding a contractual restriction.

## 12. Acceptable Use

You agree not to use the Service to:

- violate any applicable law, regulation, or third-party right;
- upload, transmit, or store any content that is unlawful, defamatory, obscene, fraudulent, or harmful;
- interfere with, disrupt, or place an unreasonable burden on the Service or its infrastructure;
- attempt to gain unauthorized access to the Service, other accounts, or any related systems or networks;
- use automated means (bots, scrapers, crawlers) to access the Service except through our published APIs;
- introduce viruses, malware, or other harmful code;
- circumvent, disable, or interfere with any security feature of the Service; or
- resell, sublicense, or redistribute the Service without our prior written consent.

We reserve the right to investigate and take appropriate action, including suspension or termination of access, for any violation of this section.

## 13. No Warranty; As-Is Service

**To the maximum extent permitted by applicable law, the Service is provided on an "as is" and "as available" basis.** Capybara Corporation disclaims all representations, warranties, and conditions, express, implied, statutory, or otherwise, including but not limited to implied warranties and conditions of merchantability, fitness for a particular purpose, title, non-infringement, quiet enjoyment, accuracy, reliability, completeness, and timeliness.

Without limiting the foregoing, Capybara Corporation does not warrant that: the Service will meet your requirements; the Service will be available at any particular time or location; any defects or errors will be corrected; the results obtained from the Service will be accurate or reliable; or that the Service is free of viruses or other harmful components.

## 14. Limitation of Liability

**To the fullest extent permitted by applicable law:**

**(a)** Capybara Corporation and its affiliates, officers, directors, employees, contractors, agents, licensors, and service providers (collectively, the "iCTRL Parties") will not be liable for any indirect, incidental, special, exemplary, punitive, or consequential damages, however caused and under any theory of liability (including contract, tort, negligence, strict liability, or otherwise), including but not limited to damages for loss of profits, revenue, goodwill, data, business interruption, procurement of substitute services, data corruption, data restoration costs, security incidents, or unauthorized access, even if advised of the possibility of such damages.

**(b)** The total aggregate liability of the iCTRL Parties arising out of or relating to the Service, these Terms, or any related claim will not exceed the greater of: (i) the total fees actually paid by you to iCTRL for the Service during the twelve (12) months immediately preceding the event giving rise to the claim; or (ii) one hundred Canadian dollars (CAD $100.00).

**(c)** Without limiting the foregoing, the iCTRL Parties will have no liability whatsoever for any loss, damage, cost, or claim arising out of or related to: the acts, omissions, outages, breaches, or failures of any third-party infrastructure provider; data loss, corruption, or unauthorized access occurring on third-party systems; the storage or processing of Customer Data outside of Canada; or your failure to maintain independent backups of Customer Data.

**(d)** The limitations in this section apply to the fullest extent permitted by law, even if a limited remedy fails of its essential purpose. Some jurisdictions do not allow the exclusion or limitation of certain damages; in those jurisdictions, our liability is limited to the maximum extent permitted.

## 15. Indemnification

You will defend, indemnify, and hold harmless the iCTRL Parties from and against any and all claims, actions, liabilities, damages, judgments, losses, costs, and expenses (including reasonable legal fees and disbursements) arising out of or related to:

- Customer Data, including any claim that Customer Data infringes the rights of a third party;
- your use or misuse of the Service;
- your breach of these Terms;
- your violation of any applicable law, regulation, or third-party right;
- personal information you submit to the Service without adequate consent or notice;
- your storage of prohibited sensitive data in the Service contrary to Section 6; or
- unauthorized access to your account caused by your failure to secure credentials, devices, or integrations.

## 16. Suspension and Termination

We may suspend or restrict your access to the Service, in whole or in part, immediately and without prior notice if reasonably necessary to: protect the security or integrity of the Service; investigate suspected misconduct or breach of these Terms; comply with a court order, regulatory requirement, or applicable law; respond to a security incident; or prevent harm to other users or third parties.

We may terminate your access for material breach of these Terms, unlawful use, or continued misuse after written notice and a reasonable opportunity to cure (except where the breach is not capable of cure, in which case termination may be immediate).

You may stop using the Service and close your account at any time by contacting us at [contact@capyco.ca](mailto:contact@capyco.ca).

Upon termination for any reason, your right to access and use the Service ceases immediately. We will make reasonable efforts to allow you to export your Customer Data for a period of thirty (30) days following termination. After that period, we may delete your Customer Data, and we will have no obligation to retain or provide access to it. Deletion of data held by third-party providers is subject to those providers' data retention and deletion policies.

## 17. Changes to the Service and Terms

We may modify, update, or discontinue the Service or any feature at any time, with or without notice. We are not liable to you or any third party for any modification, suspension, or discontinuation of the Service.

We may revise these Terms from time to time. If we make a material change, we will notify you by email, through the Service, or by posting an updated version. Material changes will take effect thirty (30) days after notice, unless the change is required by law, in which case it may take effect immediately. Your continued use of the Service after the effective date of revised Terms constitutes your acceptance. If you do not agree to the revised Terms, you must stop using the Service.

## 18. Dispute Resolution

### 18.1 Governing Law

These Terms are governed by and construed in accordance with the laws of the Province of Alberta and the federal laws of Canada applicable therein, without regard to conflict-of-law principles.

### 18.2 Informal Resolution

Before initiating any formal dispute resolution, you agree to first contact us at [contact@capyco.ca](mailto:contact@capyco.ca) and attempt to resolve the dispute informally for a period of at least thirty (30) days.

### 18.3 Jurisdiction

If informal resolution is unsuccessful, the courts of competent jurisdiction located in Calgary, Alberta will have exclusive jurisdiction over any dispute arising out of or relating to these Terms or the Service, except where applicable law requires otherwise.

## 19. Force Majeure

Neither party will be liable for any delay or failure to perform its obligations under these Terms (other than payment obligations) to the extent that the delay or failure is caused by events beyond the party's reasonable control, including but not limited to natural disasters, pandemics, epidemics, acts of government, war, terrorism, labour disputes, power failures, internet disruptions, cyberattacks, and failures of third-party infrastructure providers.

## 20. Notices

Operational or legal notices to you may be provided through the Service, by email to the address associated with your account, or by posting an updated version of these Terms. Notices are deemed received on the date sent by email, on the date posted within the Service, or on the date of posting of updated Terms.

Notices to iCTRL must be sent by email to [contact@capyco.ca](mailto:contact@capyco.ca) and will be deemed received on the first business day following delivery.

## 21. General Provisions

**Entire Agreement.** These Terms, together with the Privacy Policy and any other policies expressly referenced herein, constitute the entire agreement between you and Capybara Corporation regarding the Service, and supersede all prior agreements, negotiations, and understandings. A separate written agreement signed by both parties may expressly supersede specific provisions of these Terms.

**Severability.** If any provision of these Terms is held to be unenforceable or invalid by a court of competent jurisdiction, that provision will be enforced to the maximum extent permissible, and the remaining provisions will continue in full force and effect.

**No Waiver.** Our failure to enforce any right or provision of these Terms will not constitute a waiver of that right or provision. A waiver of any term will be effective only if in writing and signed by us.

**Assignment.** You may not assign or transfer these Terms or your rights under them without our prior written consent. We may assign these Terms, in whole or in part, without restriction. These Terms will be binding upon and inure to the benefit of the parties and their respective successors and permitted assigns.

**Independent Contractors.** The relationship between you and Capybara Corporation is that of independent contracting parties. Nothing in these Terms creates a partnership, joint venture, employment, franchise, or agency relationship.

**Survival.** Sections that by their nature should survive termination will survive, including but not limited to Sections 4 (Customer Data), 6 (Prohibited Sensitive Data), 7 (Third-Party Infrastructure), 13 (No Warranty), 14 (Limitation of Liability), 15 (Indemnification), 18 (Dispute Resolution), and 21 (General Provisions).

---

*Source: \`src/lib/legalTerms.ts\` — bundled fallback terms. Active terms are served from the \`legal_document_versions\` database table.*`;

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
