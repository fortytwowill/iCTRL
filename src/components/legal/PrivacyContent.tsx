import React from "react";

interface SectionProps {
  title?: string;
  level?: 1 | 2 | 3;
  children?: React.ReactNode;
}

function Section({ title, level = 2, children }: SectionProps) {
  const baseClasses = "font-semibold text-foreground";
  const levelClasses = [
    "text-2xl",
    "pt-2 text-xl",
    "text-base uppercase tracking-wide text-foreground/80",
  ];

  if (!title) return <>{children}</>;

  if (level === 1) return <h1 className={`${baseClasses} ${levelClasses[0]}`}>{title}</h1>;
  if (level === 2) return <h2 className={`${baseClasses} ${levelClasses[1]}`}>{title}</h2>;
  return <h3 className={`${baseClasses} ${levelClasses[2]}`}>{title}</h3>;
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground leading-7">{children}</p>;
}

function Bold({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-foreground">{children}</strong>;
}

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-2 hover:text-primary/80"
    >
      {children}
    </a>
  );
}

function UL({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="ml-5 list-disc space-y-2 text-muted-foreground">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function OL({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="ml-5 list-decimal space-y-2 text-muted-foreground">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ol>
  );
}

function Table({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-border text-sm">
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th
                key={i}
                className="bg-muted/60 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-background">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HR() {
  return <hr className="border-border" />;
}

export function PrivacyContent() {
  return (
    <div className="space-y-6 text-sm leading-7 text-foreground/90">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-foreground">Privacy Policy</h1>
        <P>Effective date: March 22, 2026 · Version: 20260322</P>
      </header>

      <P>
        This Privacy Policy describes how Capybara Corporation (&ldquo;iCTRL&rdquo;, &ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) collects, uses, discloses, and protects information about you when you access or use the iCTRL software, website, APIs, and related services (collectively, the &ldquo;Service&rdquo;). This Privacy Policy forms part of our <Link href="/legal/terms">Terms and Conditions</Link>.
      </P>

      <P>
        We are committed to protecting your personal information in accordance with the Personal Information Protection and Electronic Documents Act (PIPEDA), and where applicable, Alberta&rsquo;s Personal Information Protection Act (PIPA), British Columbia&rsquo;s Personal Information Protection Act (PIPA), and Quebec&rsquo;s Act Respecting the Protection of Personal Information in the Private Sector (Law 25).
      </P>

      <Section title="1. Definitions" level={2} />
      <P>
        &ldquo;Personal information&rdquo; means information about an identifiable individual, as defined under PIPEDA and applicable provincial privacy legislation. It does not include the name, title, business address, or business telephone number of an employee of an organization.
      </P>
      <P>
        &ldquo;Customer Data&rdquo; has the meaning set out in our Terms and Conditions.
      </P>

      <Section title="2. Information We Collect" level={2} />

      <Section title="2.1 Information You Provide" level={3} />
      <UL
        items={[
          <><Bold>Account information:</Bold> name, email address, password, and organization name when you create an account</>,
          <><Bold>Profile information:</Bold> role within your organization and preferences you set in your profile</>,
          <><Bold>User-generated content:</Bold> inventory item names, descriptions, labels, transaction logs, scanner inputs, exports, and any other content you create within the Service</>,
          <><Bold>Communications:</Bold> messages you send us through the contact form on our website</>,
        ]}
      />

      <Section title="2.2 Information Collected Automatically" level={3} />
      <UL
        items={[
          <><Bold>Usage data:</Bold> pages visited, features used, actions performed, and timestamps of activity</>,
          <><Bold>Device and connection data:</Bold> browser type, operating system, IP address, and device identifiers</>,
          <><Bold>Cookies and tracking:</Bold> see Section 7 for details</>,
        ]}
      />

      <Section title="2.3 Information from Third Parties" level={3} />
      <UL
        items={[
          <><Bold>Authentication:</Bold> Supabase handles account authentication on our behalf; we receive your email and any metadata you provide during sign-up or invitation</>,
          <><Bold>Payment processing:</Bold> Stripe processes payment information; we receive transaction status and billing metadata, not full card numbers</>,
          <><Bold>Analytics:</Bold> PostHog provides analytics infrastructure; see Section 7 for details</>,
        ]}
      />

      <Section title="3. Purposes for Collection, Use, and Disclosure" level={2} />
      <P>We collect, use, and disclose personal information only for the following identified purposes:</P>
      <UL
        items={[
          <>creating and maintaining your account and organization within the Service;</>,
          <>providing, operating, and improving the Service;</>,
          <>authenticating you and enforcing access controls (sign-in, role-based permissions);</>,
          <>sending transactional emails related to your account (invitations, billing, password resets);</>,
          <>processing subscriptions and managing billing through Stripe;</>,
          <>tracking usage events to understand how organizations use the Service (via PostHog);</>,
          <>responding to your inquiries submitted through the contact form;</>,
          <>detecting, investigating, and preventing misuse, fraud, or security incidents;</>,
          <>complying with legal obligations, including breach notification requirements; and</>,
          <>protecting the rights, property, or safety of Capybara Corporation, our users, or the public.</>,
        ]}
      />
      <P>We do not use your personal information for marketing, advertising, or profiling purposes. We do not sell your personal information.</P>

      <Section title="4. Consent" level={2} />
      <P>
        By creating an account and using the Service, you consent to the collection, use, and disclosure of your personal information as described in this Privacy Policy. Where we rely on implied consent, we do so only for purposes that a reasonable person would consider appropriate in the circumstances.
      </P>
      <P>
        You may withdraw your consent at any time by contacting us at <Link href="mailto:contact@capyco.ca">contact@capyco.ca</Link> or by closing your account, subject to legal or contractual restrictions and reasonable notice. Withdrawal of consent may affect our ability to provide the Service to you.
      </P>
      <P>
        Where the Service is used by an organization, the organization is responsible for obtaining any necessary consents from individuals whose personal information is submitted to the Service.
      </P>

      <Section title="5. Data Sharing and Disclosure" level={2} />
      <P>We do not sell, rent, or trade your personal information. We may share information in the following circumstances:</P>

      <Section title="5.1 Your Organization" level={3} />
      <P>Information within your organization (such as inventory data and transaction logs) is accessible to other members of your organization based on their assigned role. We are not responsible for how your organization handles that data internally.</P>

      <Section title="5.2 Service Providers" level={3} />
      <P>We use third-party service providers to operate the Service. They process personal information only as necessary to perform their services on our behalf, and we require them to protect personal information to a comparable standard through contractual or other means, consistent with PIPEDA Principle 4.1.3.</P>

      <Table
        headers={["Provider", "Service", "Data Processed", "Location"]}
        rows={[
          ["Supabase", "Database, authentication, storage", "Account info, profile, inventory data, logs", "United States"],
          ["Stripe", "Payment processing", "Billing metadata, subscription status", "United States"],
          ["PostHog", "Analytics", "Usage events, device/connection data", "United States / EU"],
          ["Resend", "Transactional email", "Email addresses for account and contact emails", "United States"],
          ["Vercel", "Application hosting", "Request data, logs", "United States"],
        ]}
      />

      <Section title="5.3 Legal Requirements" level={3} />
      <P>
        We may disclose personal information if required to do so by law, regulation, court order, subpoena, or other valid legal process, or if we believe in good faith that disclosure is reasonably necessary to protect the rights, property, or safety of Capybara Corporation, our users, or the public. We will provide you with notice of such disclosure to the extent permitted by law.
      </P>

      <Section title="5.4 Business Transfers" level={3} />
      <P>
        If Capybara Corporation is involved in a merger, acquisition, asset sale, or bankruptcy proceeding, personal information may be transferred as part of that transaction. We will notify you via email or prominent notice in the Service before your information is transferred and becomes subject to a different privacy policy.
      </P>

      <Section title="6. Data Retention" level={2} />
      <P>
        We retain your personal information for as long as your account is active or as needed to provide the Service and fulfill the purposes described in this Policy. You may request deletion of your account and associated data by contacting us at <Link href="mailto:contact@capyco.ca">contact@capyco.ca</Link>.
      </P>
      <P>We retain certain information for longer periods where necessary for legal, regulatory, or legitimate business purposes, including:</P>
      <UL
        items={[
          <><Bold>Transaction and billing records:</Bold> retained for a minimum of seven (7) years for tax and accounting purposes, as required under the Income Tax Act (Canada) and applicable provincial legislation</>,
          <><Bold>Security event logs:</Bold> retained for a minimum of ninety (90) days</>,
          <><Bold>Terms acceptance records:</Bold> retained for the duration of your account plus two (2) years after deletion</>,
        ]}
      />
      <P>After account deletion, we delete or anonymize your personal information within thirty (30) days, except where longer retention is required or permitted by law. Deletion of data held by third-party providers is subject to those providers&rsquo; respective data retention and deletion policies.</P>

      <Section title="7. Cookies and Analytics" level={2} />
      <Section title="7.1 Cookies" level={3} />
      <P>
        We use a limited number of essential cookies required to authenticate sessions and maintain security. These cookies are strictly necessary for the Service to function and cannot be disabled without breaking core functionality.
      </P>
      <P>We do not use cookies for advertising, cross-site tracking, or third-party marketing purposes.</P>

      <Section title="7.2 PostHog Analytics" level={3} />
      <P>We use PostHog to collect usage events and understand how organizations use the Service. PostHog collects:</P>
      <UL
        items={[
          <>pages visited and features used</>,
          <>device type, browser, and operating system</>,
          <>approximate geographic region (derived from IP address)</>,
          <>session duration and interaction patterns</>,
        ]}
      />
      <P>PostHog is configured to:</P>
      <UL
        items={[
          <>not collect or store full IP addresses</>,
          <>respect Do Not Track browser signals</>,
          <>anonymize or hash identifying information where feasible</>,
          <>disable analytics collection if the PostHog API key is absent from the environment configuration</>,
        ]}
      />
      <P>Analytics data is used solely to improve the Service and is not shared with third parties beyond the PostHog infrastructure.</P>

      <Section title="8. Data Security" level={2} />
      <P>We use commercially reasonable technical and organizational measures to protect your personal information, including:</P>
      <UL
        items={[
          <>encryption in transit (TLS/HTTPS) and at rest (AES-256 where supported by our infrastructure providers)</>,
          <>access controls and least-privilege principles within our infrastructure</>,
          <>Row Level Security (RLS) policies in our database to enforce organization-level data isolation</>,
          <>regular security reviews and monitoring</>,
        ]}
      />
      <P>
        No method of transmission over the internet or method of electronic storage is completely secure. While we strive to protect your personal information, we cannot guarantee its absolute security, and we are not liable for breaches that occur at our third-party infrastructure providers (see Section 5.2 and our Terms and Conditions, Section 7).
      </P>

      <Section title="9. International Data Transfers" level={2} />
      <P>
        iCTRL is operated from Canada by Capybara Corporation, based in Calgary, Alberta. Our third-party service providers (listed in Section 5.2) process and store data primarily in the United States.
      </P>
      <P>
        If you are located outside of Canada, your information will be transferred to and processed in Canada and the United States, which may have different data protection laws than your jurisdiction. By using the Service, you consent to this transfer.
      </P>
      <P>
        In accordance with PIPEDA Principle 4.1.3, we use contractual or other means to require that third-party processors provide a comparable level of protection for personal information while it is being processed. However, personal information stored in foreign jurisdictions may be accessible to law enforcement and national security authorities of those jurisdictions under their laws.
      </P>

      <Section title="10. Breach of Security Safeguards" level={2} />
      <P>If we become aware of a breach of security safeguards involving personal information under our control that creates a real risk of significant harm to an individual, we will:</P>
      <UL
        items={[
          <>report the breach to the Office of the Privacy Commissioner of Canada and, where applicable, the relevant provincial privacy commissioner, as required by law;</>,
          <>notify affected individuals as required under PIPEDA and applicable provincial legislation; and</>,
          <>keep a record of the breach in accordance with applicable legal requirements.</>,
        ]}
      />
      <P>
        Where a breach originates at a third-party infrastructure provider, our obligation is limited to forwarding any notice or information we receive from that provider and cooperating reasonably with affected parties. We are not responsible for the breach response obligations of third-party providers.
      </P>

      <Section title="11. Your Rights" level={2} />
      <P>Under Canadian privacy legislation, you have the following rights regarding your personal information:</P>
      <UL
        items={[
          <><Bold>Access:</Bold> You may request a copy of the personal information we hold about you.</>,
          <><Bold>Correction:</Bold> You may request correction of personal information that is inaccurate or incomplete.</>,
          <><Bold>Deletion:</Bold> You may request deletion of your account and associated personal information, subject to legal retention requirements (see Section 6).</>,
          <><Bold>Portability:</Bold> You may request a machine-readable export of your data.</>,
          <><Bold>Withdrawal of consent:</Bold> You may withdraw consent to the collection, use, or disclosure of your personal information, subject to legal or contractual restrictions (see Section 4).</>,
          <><Bold>Complaint:</Bold> You may file a complaint with the Office of the Privacy Commissioner of Canada or the applicable provincial privacy commissioner if you believe your privacy rights have been violated.</>,
        ]}
      />
      <P>
        To exercise any of these rights, contact us at <Link href="mailto:contact@capyco.ca">contact@capyco.ca</Link>. We will respond within thirty (30) days. We may verify your identity before fulfilling your request. We will not charge a fee for access requests except in limited circumstances permitted by law.
      </P>

      <Section title="12. Privacy Officer" level={2} />
      <P>
        Capybara Corporation has designated a privacy officer responsible for compliance with this Policy and applicable privacy legislation. All inquiries, requests, or complaints regarding privacy should be directed to:
      </P>
      <UL items={[<><Bold>Email:</Bold> contact@capyco.ca</>, <><Bold>Subject line:</Bold> Privacy Inquiry</>]} />

      <Section title="13. Children&rsquo;s Privacy" level={2} />
      <P>
        The Service is not intended for individuals under the age of majority in their jurisdiction (eighteen (18) years of age in Alberta). We do not knowingly collect personal information from children. If you believe a child has provided us with personal information, contact us immediately at <Link href="mailto:contact@capyco.ca">contact@capyco.ca</Link> and we will take steps to delete that information.
      </P>

      <Section title="14. Third-Party Services and Links" level={2} />
      <P>
        The Service may contain links to third-party websites or services. We are not responsible for the privacy practices of those third parties. We encourage you to review the privacy policies of any third-party services you access.
      </P>
      <P>Our Service integrates with the following providers, each of which maintains its own privacy policy:</P>
      <UL
        items={[
          <><Link href="https://supabase.com/privacy">Supabase</Link></>,
          <><Link href="https://stripe.com/privacy">Stripe</Link></>,
          <><Link href="https://posthog.com/privacy">PostHog</Link></>,
          <><Link href="https://resend.com/legal/privacy-policy">Resend</Link></>,
          <><Link href="https://vercel.com/legal/privacy-policy">Vercel</Link></>,
        ]}
      />

      <Section title="15. Changes to This Policy" level={2} />
      <P>
        We may update this Privacy Policy from time to time. If we make a material change, we will notify you by email or by posting a notice in the Service at least thirty (30) days before the change takes effect. The updated policy will be posted with a revised effective date and version number.
      </P>
      <P>
        Continued use of the Service after changes take effect constitutes acceptance of the updated Privacy Policy. If you do not agree to the revised Policy, you must stop using the Service.
      </P>

      <Section title="16. Contact Us" level={2} />
      <P>If you have questions, concerns, or requests regarding this Privacy Policy or our data practices, contact us at:</P>
      <UL items={[<><Bold>Email:</Bold> <Link href="mailto:contact@capyco.ca">contact@capyco.ca</Link></>, <><Bold>Website:</Bold> <Link href="https://ictrl.app">https://ictrl.app</Link></>]} />
    </div>
  );
}
