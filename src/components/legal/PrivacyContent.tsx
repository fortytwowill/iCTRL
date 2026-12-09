import React from "react";
import { Anchor, Divider, List, Stack, Text, Title } from "@mantine/core";

interface SectionProps {
  title?: string;
  level?: 1 | 2 | 3;
  children?: React.ReactNode;
}

const CELL_BORDER = "1px solid var(--mantine-color-default-border)";

function Section({ title, level = 2, children }: SectionProps) {
  if (!title) return <>{children}</>;

  if (level === 1) return <Title order={1} fz={24} fw={600} mt="xl" mb="md">{title}</Title>;
  if (level === 2) return <Title order={2} fz={20} fw={600} mt={24} mb="sm">{title}</Title>;
  return <Title order={3} fz="lg" fw={600} mt="md" mb="xs">{title}</Title>;
}

function P({ children }: { children: React.ReactNode }) {
  return <Text inherit c="dimmed">{children}</Text>;
}

function Bold({ children }: { children: React.ReactNode }) {
  return <Text component="strong" inherit fw={600}>{children}</Text>;
}

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Anchor
      href={href}
      inherit
      style={{ textUnderlineOffset: 4 }}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
    >
      {children}
    </Anchor>
  );
}

function UL({ items }: { items: React.ReactNode[] }) {
  return (
    <List spacing="xs" c="dimmed" withPadding>
      {items.map((item, i) => (
        <List.Item key={i}>{item}</List.Item>
      ))}
    </List>
  );
}

function OL({ items }: { items: React.ReactNode[] }) {
  return (
    <List type="ordered" spacing="xs" c="dimmed" withPadding>
      {items.map((item, i) => (
        <List.Item key={i}>{item}</List.Item>
      ))}
    </List>
  );
}

function Table({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table
        style={{
          minWidth: "100%",
          border: CELL_BORDER,
          borderCollapse: "collapse",
          fontSize: "var(--mantine-font-size-sm)",
        }}
      >
        <thead style={{ backgroundColor: "var(--mantine-color-gray-light)" }}>
          <tr>
            {headers.map((h, i) => (
              <th key={i} style={{ border: CELL_BORDER, padding: "8px 12px", textAlign: "left", fontWeight: 600 }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr
              key={ri}
              style={{
                backgroundColor:
                  ri % 2 === 0 ? "var(--mantine-color-body)" : "var(--mantine-color-default-hover)",
              }}
            >
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  style={{
                    border: CELL_BORDER,
                    padding: "8px 12px",
                    color: "var(--mantine-color-dimmed)",
                  }}
                >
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
  return <Divider />;
}

export function PrivacyContent() {
  return (
    <Stack gap="lg" maw={680} fz="sm" lh="1.75rem">
      <Stack component="header" gap="xs">
        <Title order={1} fz={24} fw={600}>Privacy Policy</Title>
        <P>Effective date: November 1, 2026 · Version: 20261101</P>
      </Stack>

      <P>
        This Privacy Policy describes how iCTRL (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) handles information when you deploy and use the iCTRL self-hosted software (the &ldquo;Software&rdquo;). Because iCTRL is open-source and self-hosted, <Bold>you control your own deployment and all data stored within it</Bold>.
      </P>

      <Section title="1. Self-Hosted Architecture" level={2} />
      <P>
        iCTRL is designed to run on infrastructure that you own or operate. The Software does not transmit operational data, inventory records, user activity, or authentication credentials to any external server controlled by the iCTRL project. All data remains within your deployment boundary unless you explicitly configure third-party integrations.
      </P>

      <Section title="2. Information Under Your Control" level={2} />
      <P>When you deploy iCTRL, you may store the following categories of information in your own database:</P>
      <UL
        items={[
          <><Bold>Account information:</Bold> email addresses and hashed passwords for users of your instance</>,
          <><Bold>Organization data:</Bold> names, team members, roles, and invitation records</>,
          <><Bold>Inventory data:</Bold> items, categories, locations, serial numbers, batch lots, and stock levels</>,
          <><Bold>Transaction logs:</Bold> check-in/check-out records, purchase orders, and audit trails</>,
          <><Bold>User-generated content:</Bold> labels, notes, bug reports, and uploaded screenshots</>,
        ]}
      />
      <P>
        You are the data controller for all information stored in your iCTRL instance. You are responsible for complying with applicable privacy legislation (such as PIPEDA, GDPR, or CCPA) as it applies to your users and organization.
      </P>

      <Section title="3. Authentication and Session Data" level={2} />
      <P>
        iCTRL uses <Bold>better-auth</Bold> to manage authentication, sessions, password resets, and organization membership. Session cookies are scoped to your deployment domain and are strictly necessary for the Software to function. You may configure session duration and cookie policies through environment variables in your deployment.
      </P>

      <Section title="4. Optional Third-Party Integrations" level={2} />
      <P>
        iCTRL includes optional integrations that you may configure at the platform-admin level. These integrations are disabled by default and only transmit data when you explicitly provide credentials:
      </P>
      <Table
        headers={["Integration", "Purpose", "Data Transmitted", "Your Responsibility"]}
        rows={[
          ["SMTP / Email provider", "Transactional email (invites, password resets, scheduled reports, stock alerts)", "Recipient addresses, email content", "Ensure your provider complies with applicable privacy laws"],
          ["Twilio (SMS)", "Stock alert text messages, when an organisation turns them on", "The alert recipients' phone numbers and alert content (item codes, descriptions, quantities)", "Obtain each recipient's consent before sending SMS"],
          ["AI provider your organisation configures (OpenAI-compatible)", "Optional AI assistant that answers inventory questions", "Questions you ask, the conversation so far, and a snapshot of the organisation's inventory: items, stock levels, recent movements, open checkouts and projects", "Review the provider's data-use terms before enabling"],
          ["Sentry (error reporting), when an organisation turns it on", "Diagnosing application errors", "Error type, message and code location. Email addresses, phone numbers and link tokens are removed first", "Use a Sentry project you control and review its data retention"],
        ]}
      />
      <P>
        If you do not configure these integrations, iCTRL operates entirely offline with no external data transmission beyond your own network.
      </P>

      <Section title="5. Analytics and Telemetry" level={2} />
      <P>
        <Bold>iCTRL does not include any built-in analytics, telemetry, or tracking.</Bold> The Software does not phone home, does not collect usage statistics, and does not embed third-party tracking scripts. Your deployment's logs and database are the only records of activity.
      </P>

      <Section title="6. Data Security" level={2} />
      <P>You are responsible for securing your own deployment. We recommend:</P>
      <UL
        items={[
          <>deploying behind a reverse proxy with TLS termination (HTTPS),</>,
          <>restricting database access to the application container only,</>,
          <>using strong, unique passwords and rotating the <Bold>BETTER_AUTH_SECRET</Bold> environment variable periodically,</>,
          <>keeping your container images and dependencies up to date,</>,
          <>maintaining regular database backups via <code>pg_dump</code>.</>,
        ]}
      />

      <Section title="7. Data Retention and Deletion" level={2} />
      <P>
        Because you control the database, you control retention. You may delete any user, organization, or record at any time through the application interface or directly via SQL. To fully purge an instance, delete the PostgreSQL volume and the application's <code>DATA_DIR</code> volume.
      </P>

      <Section title="8. Children's Privacy" level={2} />
      <P>
        iCTRL is a business tool intended for use by organizations and their adult employees. The Software does not knowingly target or collect information from children.
      </P>

      <Section title="9. Changes to This Policy" level={2} />
      <P>
        This Privacy Policy reflects the design of iCTRL as a self-hosted, open-source project. If the project's architecture changes in a future release, this policy will be updated in the repository. You can review the history of this document at any time on GitHub.
      </P>

      <Section title="10. Contact" level={2} />
      <P>
        For questions about this Privacy Policy or the iCTRL project, open an issue on the <Link href="https://github.com/fortytwowill/iCTRL">iCTRL GitHub repository</Link>.
      </P>
      <P>
        For privacy requests related to <Bold>your specific deployment</Bold>, contact the administrator of your organization's iCTRL instance — they are the data controller for your information.
      </P>
    </Stack>
  );
}