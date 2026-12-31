import { Badge, Button, Card, Group, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { STATUS_LABEL_KEYS } from "@/components/dashboard/itemFilters";
import { QUANTITY_COLORS } from "@/components/dashboard/StockStatusBadge";
import { entryTypeLabelKey } from "@/lib/entryTypeLabel";
import type { AiCard, AiDraft } from "@shared/ai";

const KIND_LABEL_KEYS: Record<AiCard["kind"], string> = {
  item: "misc.aiKindItem",
  location: "misc.aiKindLocation",
  project: "misc.aiKindProject",
  log: "misc.aiKindLog",
};

function KindLabel({ kind }: { kind: AiCard["kind"] }) {
  const { t } = useTranslation();
  return (
    <Text size="xs" fw={600} c="dimmed" tt="uppercase">
      {t(KIND_LABEL_KEYS[kind])}
    </Text>
  );
}

function ActiveBadge({ isActive }: { isActive: boolean }) {
  const { t } = useTranslation();
  return (
    <Badge size="sm" variant="light" color={isActive ? "teal" : "gray"}>
      {isActive ? t("locations.active") : t("locations.inactive")}
    </Badge>
  );
}

export function AiRecordCards({ cards, total }: { cards: AiCard[]; total: number }) {
  const { t, i18n } = useTranslation();
  const shown = cards.slice(0, 20);
  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  const cardProps = { withBorder: true, padding: "sm", radius: "md" as const };

  return (
    <Stack gap="xs">
      {shown.map((card) => {
        if (card.kind === "item") {
          return (
            <Card
              key={`item-${card.id}`}
              {...cardProps}
              component={Link}
              to={`/?q=${encodeURIComponent(card.code)}`}
              style={{ color: "inherit", textDecoration: "none" }}
            >
              <Group justify="space-between" gap="xs" wrap="nowrap">
                <KindLabel kind="item" />
                <Badge size="sm" color={QUANTITY_COLORS[card.status] ?? "green"} variant="light">
                  {t(STATUS_LABEL_KEYS[card.status])}
                </Badge>
              </Group>
              <Text size="sm" fw={600} mt={4}>
                {card.title || card.code}
              </Text>
              <Text size="xs" c="dimmed" ff="monospace">
                {card.code}
              </Text>
              <Text size="xs" mt={4}>
                {card.amount} / {card.optimal}
              </Text>
              <Text size="xs" c="dimmed">
                {[card.category, card.location, card.vendor].filter(Boolean).join(" · ")}
              </Text>
            </Card>
          );
        }
        if (card.kind === "location") {
          return (
            <Card
              key={`location-${card.id}`}
              {...cardProps}
              component={Link}
              to={`/locations?q=${encodeURIComponent(card.title)}`}
              style={{ color: "inherit", textDecoration: "none" }}
            >
              <Group justify="space-between" gap="xs" wrap="nowrap">
                <KindLabel kind="location" />
                <ActiveBadge isActive={card.isActive} />
              </Group>
              <Text size="sm" fw={600} mt={4}>
                {card.title}
              </Text>
              {card.address && (
                <Text size="xs" c="dimmed">
                  {card.address}
                </Text>
              )}
              <Text size="xs" mt={4}>
                {t("misc.aiLocationItems", { count: card.itemCount })}
              </Text>
            </Card>
          );
        }
        if (card.kind === "project") {
          return (
            <Card key={`project-${card.id}`} {...cardProps}>
              <Group justify="space-between" gap="xs" wrap="nowrap">
                <KindLabel kind="project" />
                <ActiveBadge isActive={card.isActive} />
              </Group>
              <Text size="sm" fw={600} mt={4}>
                {card.title}
              </Text>
              <Text size="xs" c="dimmed">
                {t("misc.aiProjectOutstanding", { quantity: card.outstandingQuantity })}
              </Text>
            </Card>
          );
        }
        return (
          <Card key={`log-${card.id}`} {...cardProps}>
            <Group justify="space-between" gap="xs" wrap="nowrap">
              <KindLabel kind="log" />
              <Badge size="sm" variant="light" color={card.transactionType === "restock" ? "green" : "blue"}>
                {card.transactionType === "restock" ? `+${card.quantity}` : `-${card.quantity}`}
              </Badge>
            </Group>
            <Text size="sm" fw={600} mt={4}>
              {card.title}
            </Text>
            <Text size="xs" c="dimmed" ff="monospace">
              {card.itemCode}
            </Text>
            <Text size="xs" c="dimmed">
              {[
                t(entryTypeLabelKey({ entry_type: card.entryType, transaction_type: card.transactionType })),
                card.projectName,
                formatDate(card.createdAt),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </Card>
        );
      })}
      {total > shown.length && (
        <Text size="xs" c="dimmed">
          {t("misc.aiCardsMore", { shown: shown.length, total })}
        </Text>
      )}
    </Stack>
  );
}

export function AiDraftCard({ draft }: { draft: AiDraft }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const review = () => {
    if (draft.kind === "checkout") {
      navigate("/scanner", {
        state: {
          aiDraft: {
            kind: "checkout",
            projectId: draft.project.id,
            items: draft.items.map(({ itemCode, quantity }) => ({ itemCode, quantity })),
          },
        },
      });
    } else {
      navigate("/scanner", {
        state: {
          aiDraft: {
            kind: "return",
            projectId: draft.project.id,
            itemCode: draft.item.itemCode,
            quantity: draft.quantity,
          },
        },
      });
    }
  };

  return (
    <Card withBorder padding="sm" radius="md">
      <Text size="xs" fw={600} c="dimmed" tt="uppercase">
        {draft.kind === "checkout" ? t("misc.aiDraftCheckout") : t("misc.aiDraftReturn")}
      </Text>
      <Text size="sm" fw={600} mt={4}>
        {draft.project.name}
      </Text>
      {draft.kind === "checkout" ? (
        <Stack gap={2} mt={4}>
          {draft.items.map((item) => (
            <Text key={item.itemCode} size="xs">
              {item.description || item.itemCode} ({item.itemCode}) × {item.quantity}
            </Text>
          ))}
        </Stack>
      ) : (
        <Text size="xs" mt={4}>
          {draft.item.description || draft.item.itemCode} ({draft.item.itemCode}) × {draft.quantity} /{" "}
          {draft.allocated}
        </Text>
      )}
      <Text size="xs" c="dimmed" mt="xs">
        {t("misc.aiDraftNotSaved")}
      </Text>
      <Button size="xs" variant="light" mt="sm" onClick={review}>
        {t("misc.aiDraftReview")}
      </Button>
    </Card>
  );
}

export function AiMessageContent({
  content,
  cards,
  total,
  drafts,
  failed,
}: {
  content: string;
  cards?: AiCard[];
  total?: number;
  drafts?: AiDraft[];
  failed?: boolean;
}) {
  return (
    <Stack gap="xs">
      {content && (
        <Text
          size="sm"
          c={failed ? "red" : undefined}
          role={failed ? "alert" : undefined}
          style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
        >
          {content}
        </Text>
      )}
      {cards && cards.length > 0 && <AiRecordCards cards={cards} total={total ?? cards.length} />}
      {drafts?.map((draft, index) => <AiDraftCard key={index} draft={draft} />)}
    </Stack>
  );
}
