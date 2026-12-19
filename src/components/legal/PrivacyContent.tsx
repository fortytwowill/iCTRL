import React from "react";
import { Anchor, Divider, List, Stack, Text, Title } from "@mantine/core";
import { useTranslation } from "react-i18next";

interface SectionProps {
  title?: string;
  level?: 1 | 2 | 3;
  children?: React.ReactNode;
}

const CELL_BORDER = "1px solid var(--mantine-color-default-border)";

function Section({ title, level = 2, children }: SectionProps) {
  if (!title) return <>{children}</>;

  if (level === 1)
    return (
      <Title order={1} fz={24} fw={600} mt="xl" mb="md">
        {title}
      </Title>
    );
  if (level === 2)
    return (
      <Title order={2} fz={20} fw={600} mt={24} mb="sm">
        {title}
      </Title>
    );
  return (
    <Title order={3} fz="lg" fw={600} mt="md" mb="xs">
      {title}
    </Title>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <Text inherit c="dimmed">
      {children}
    </Text>
  );
}

function Bold({ children }: { children: React.ReactNode }) {
  return (
    <Text component="strong" inherit fw={600}>
      {children}
    </Text>
  );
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
              <th
                key={i}
                style={{ border: CELL_BORDER, padding: "8px 12px", textAlign: "left", fontWeight: 600 }}
              >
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
  const { t } = useTranslation();
  return (
    <Stack gap="lg" maw={680} fz="sm" lh="1.75rem">
      <Stack component="header" gap="xs">
        <Title order={1} fz={24} fw={600}>
          {t("legal.privacyTitle")}
        </Title>
        <P>{t("legal.privacyEffective")}</P>
      </Stack>

      <P>
        {t("legal.privacyIntroBefore")} <Bold>{t("legal.privacyIntroBold")}</Bold>
        {t("legal.privacyIntroAfter")}
      </P>

      <Section title={t("legal.privacy1Title")} level={2} />
      <P>{t("legal.privacy1Body")}</P>

      <Section title={t("legal.privacy2Title")} level={2} />
      <P>{t("legal.privacy2Body")}</P>
      <UL
        items={[
          <>
            <Bold>{t("legal.privacy2Item1Bold")}</Bold> {t("legal.privacy2Item1Rest")}
          </>,
          <>
            <Bold>{t("legal.privacy2Item2Bold")}</Bold> {t("legal.privacy2Item2Rest")}
          </>,
          <>
            <Bold>{t("legal.privacy2Item3Bold")}</Bold> {t("legal.privacy2Item3Rest")}
          </>,
          <>
            <Bold>{t("legal.privacy2Item4Bold")}</Bold> {t("legal.privacy2Item4Rest")}
          </>,
          <>
            <Bold>{t("legal.privacy2Item5Bold")}</Bold> {t("legal.privacy2Item5Rest")}
          </>,
        ]}
      />
      <P>{t("legal.privacy2Controller")}</P>

      <Section title={t("legal.privacy3Title")} level={2} />
      <P>
        {t("legal.privacy3Before")} <Bold>{t("legal.privacy3Bold")}</Bold> {t("legal.privacy3After")}
      </P>

      <Section title={t("legal.privacy4Title")} level={2} />
      <P>{t("legal.privacy4Body")}</P>
      <Table
        headers={[
          t("legal.privacyTableHeader1"),
          t("legal.privacyTableHeader2"),
          t("legal.privacyTableHeader3"),
          t("legal.privacyTableHeader4"),
        ]}
        rows={[
          [
            t("legal.privacyTable1Col1"),
            t("legal.privacyTable1Col2"),
            t("legal.privacyTable1Col3"),
            t("legal.privacyTable1Col4"),
          ],
          [
            t("legal.privacyTable2Col1"),
            t("legal.privacyTable2Col2"),
            t("legal.privacyTable2Col3"),
            t("legal.privacyTable2Col4"),
          ],
          [
            t("legal.privacyTable3Col1"),
            t("legal.privacyTable3Col2"),
            t("legal.privacyTable3Col3"),
            t("legal.privacyTable3Col4"),
          ],
          [
            t("legal.privacyTable4Col1"),
            t("legal.privacyTable4Col2"),
            t("legal.privacyTable4Col3"),
            t("legal.privacyTable4Col4"),
          ],
        ]}
      />
      <P>{t("legal.privacy4After")}</P>

      <Section title={t("legal.privacy5Title")} level={2} />
      <P>
        <Bold>{t("legal.privacy5Bold")}</Bold> {t("legal.privacy5Rest")}
      </P>

      <Section title={t("legal.privacy6Title")} level={2} />
      <P>{t("legal.privacy6Intro")}</P>
      <UL
        items={[
          <>{t("legal.privacy6Item1")}</>,
          <>{t("legal.privacy6Item2")}</>,
          <>
            {t("legal.privacy6Item3Before")} <Bold>BETTER_AUTH_SECRET</Bold> {t("legal.privacy6Item3After")}
          </>,
          <>{t("legal.privacy6Item4")}</>,
          <>
            {t("legal.privacy6Item5Before")} <code>pg_dump</code>
            {t("legal.privacy6Item5After")}
          </>,
        ]}
      />

      <Section title={t("legal.privacy7Title")} level={2} />
      <P>
        {t("legal.privacy7Before")} <code>DATA_DIR</code> {t("legal.privacy7After")}
      </P>

      <Section title={t("legal.privacy8Title")} level={2} />
      <P>{t("legal.privacy8Body")}</P>

      <Section title={t("legal.privacy9Title")} level={2} />
      <P>{t("legal.privacy9Body")}</P>

      <Section title={t("legal.privacy10Title")} level={2} />
      <P>
        {t("legal.privacy10BeforeLink")}{" "}
        <Link href="https://github.com/fortytwowill/iCTRL">{t("legal.privacy10LinkText")}</Link>
        {t("legal.privacy10AfterLink")}
      </P>
      <P>
        {t("legal.privacy10SecondBeforeBold")} <Bold>{t("legal.privacy10SecondBold")}</Bold>
        {t("legal.privacy10SecondAfterBold")}
      </P>
    </Stack>
  );
}
