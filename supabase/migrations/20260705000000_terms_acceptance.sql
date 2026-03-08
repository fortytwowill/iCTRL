-- Mandatory first-use terms acceptance and audit trail for InventoryCTRL.

CREATE TABLE IF NOT EXISTS public.legal_document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_key TEXT NOT NULL,
  version TEXT NOT NULL,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  summary_bullets JSONB NOT NULL DEFAULT '[]'::jsonb,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT legal_document_versions_document_key_version_key UNIQUE (document_key, version),
  CONSTRAINT legal_document_versions_summary_bullets_array_chk CHECK (jsonb_typeof(summary_bullets) = 'array')
);

CREATE UNIQUE INDEX IF NOT EXISTS legal_document_versions_one_active_per_key_idx
  ON public.legal_document_versions (document_key)
  WHERE is_active = TRUE;

DROP TRIGGER IF EXISTS update_legal_document_versions_updated_at ON public.legal_document_versions;
CREATE TRIGGER update_legal_document_versions_updated_at
  BEFORE UPDATE ON public.legal_document_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.legal_document_versions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.legal_document_versions TO anon, authenticated;

DROP POLICY IF EXISTS "Active legal documents are readable" ON public.legal_document_versions;
CREATE POLICY "Active legal documents are readable"
  ON public.legal_document_versions
  FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE);

CREATE TABLE IF NOT EXISTS public.user_legal_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_version_id UUID NOT NULL REFERENCES public.legal_document_versions(id) ON DELETE CASCADE,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acceptance_source TEXT NOT NULL DEFAULT 'web_app',
  ip_address TEXT,
  user_agent TEXT,
  email_snapshot TEXT,
  organization_id_snapshot UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  role_snapshot public.user_role,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_legal_acceptances_user_document_key UNIQUE (user_id, document_version_id)
);

CREATE INDEX IF NOT EXISTS user_legal_acceptances_user_id_idx
  ON public.user_legal_acceptances (user_id, accepted_at DESC);

ALTER TABLE public.user_legal_acceptances ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.user_legal_acceptances TO authenticated;

DROP POLICY IF EXISTS "Users can view own legal acceptances" ON public.user_legal_acceptances;
CREATE POLICY "Users can view own legal acceptances"
  ON public.user_legal_acceptances
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.get_required_terms_status()
RETURNS TABLE(
  document_id UUID,
  document_key TEXT,
  version TEXT,
  title TEXT,
  body_markdown TEXT,
  summary_bullets JSONB,
  effective_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  needs_acceptance BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  RETURN QUERY
  WITH active_document AS (
    SELECT
      ldv.id,
      ldv.document_key,
      ldv.version,
      ldv.title,
      ldv.body_markdown,
      ldv.summary_bullets,
      ldv.effective_at
    FROM public.legal_document_versions ldv
    WHERE ldv.document_key = 'platform_terms'
      AND ldv.is_active = TRUE
    ORDER BY ldv.effective_at DESC, ldv.created_at DESC, ldv.id DESC
    LIMIT 1
  ),
  existing_acceptance AS (
    SELECT ula.document_version_id, MAX(ula.accepted_at) AS accepted_at
    FROM public.user_legal_acceptances ula
    WHERE ula.user_id = v_user_id
    GROUP BY ula.document_version_id
  )
  SELECT
    active_document.id,
    active_document.document_key,
    active_document.version,
    active_document.title,
    active_document.body_markdown,
    active_document.summary_bullets,
    active_document.effective_at,
    existing_acceptance.accepted_at,
    active_document.id IS NULL OR existing_acceptance.accepted_at IS NULL AS needs_acceptance
  FROM active_document
  LEFT JOIN existing_acceptance
    ON existing_acceptance.document_version_id = active_document.id;

  IF NOT FOUND THEN
    RETURN QUERY
    SELECT
      NULL::UUID,
      'platform_terms'::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      '[]'::JSONB,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ,
      TRUE;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_required_terms_status() TO authenticated;

UPDATE public.legal_document_versions
SET is_active = FALSE
WHERE document_key = 'platform_terms';

INSERT INTO public.legal_document_versions (
  document_key,
  version,
  title,
  body_markdown,
  summary_bullets,
  effective_at,
  is_active
)
VALUES (
  'platform_terms',
  '2026-03-08',
  'InventoryCTRL Platform Terms and Risk Disclosure',
  $$# InventoryCTRL Platform Terms and Risk Disclosure

Effective date: March 8, 2026
Version: 2026-03-08

These Platform Terms and Risk Disclosure (the "Terms") are a binding agreement between you and [[Legal Entity Name]] ("InventoryCTRL", "we", "our", or "us") for access to and use of the InventoryCTRL software, website, APIs, and related services (collectively, the "Service"). By clicking "I Agree and Continue" or by otherwise accessing or using the Service after acceptance is required, you agree to these Terms.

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

These Terms are the entire agreement between you and InventoryCTRL regarding the Service, unless we enter into a separate written agreement that expressly supersedes part of these Terms. If any provision is unenforceable, the remaining provisions will remain in effect.
$$,
  '["InventoryCTRL depends on third-party hosting, database, email, payment, analytics, and network providers.","InventoryCTRL does not guarantee uninterrupted service, prevention of data loss, or immunity from security incidents.","Your organization is responsible for backups, exports, credentials, device security, and review of operational outputs.","Do not store regulated or highly sensitive data unless a separate written agreement expressly allows it.","The agreement limits warranties and excludes liability for indirect, consequential, and most data-loss damages."]'::jsonb,
  NOW(),
  TRUE
)
ON CONFLICT (document_key, version)
DO UPDATE SET
  title = EXCLUDED.title,
  body_markdown = EXCLUDED.body_markdown,
  summary_bullets = EXCLUDED.summary_bullets,
  effective_at = EXCLUDED.effective_at,
  is_active = TRUE,
  updated_at = NOW();
