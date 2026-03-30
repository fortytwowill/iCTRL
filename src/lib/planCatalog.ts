export type PaidPlanTier = "starter" | "business" | "enterprise";
export type EffectivePlanTier = "pending" | "trial" | "expired" | PaidPlanTier;

export interface PlanCatalogEntry {
  key: PaidPlanTier;
  name: string;
  price: number;
  description: string;
  usersLabel: string;
  itemsLabel: string;
  maxUsers: number | null;
  maxItems: number | null;
  features: string[];
  badge?: string;
  highlight: boolean;
  annualPrice: number;
}

const STANDARD_FEATURES = [
  "Unlimited Transactions",
  "QR Code scanning",
  "Critical Items Classification (ABC)",
  "Transaction logs",
  "Reports Export (Spreadsheet)",
  "User role management",
] as const;

export const PLAN_DEFINITIONS: PlanCatalogEntry[] = [
  {
    key: "starter",
    name: "Starter",
    price: 59.99,
    description: "Built for small teams that need full inventory control.",
    usersLabel: "Up to 5 users",
    itemsLabel: "Up to 200 items",
    maxUsers: 5,
    maxItems: 200,
    features: [...STANDARD_FEATURES],
    highlight: false,
    annualPrice: 590.00,
  },
  {
    key: "business",
    name: "Business",
    price: 99.99,
    description: "For growing operations that need more users and inventory capacity.",
    usersLabel: "Up to 25 users",
    itemsLabel: "Up to 700 items",
    maxUsers: 25,
    maxItems: 700,
    features: [...STANDARD_FEATURES],
    badge: "Most Popular",
    highlight: true,
    annualPrice: 980.00,
  },
  {
    key: "enterprise",
    name: "Enterprise",
    price: 149.99,
    description: "Unlimited scale for organizations with advanced inventory workflows.",
    usersLabel: "Unlimited users",
    itemsLabel: "Unlimited items",
    maxUsers: null,
    maxItems: null,
    features: [...STANDARD_FEATURES],
    highlight: false,
    annualPrice: 1475.00,
  },
];

const PLAN_MAP: Record<PaidPlanTier, PlanCatalogEntry> = PLAN_DEFINITIONS.reduce(
  (acc, plan) => {
    acc[plan.key] = plan;
    return acc;
  },
  {} as Record<PaidPlanTier, PlanCatalogEntry>
);

export function isPaidPlan(plan: string | null | undefined): plan is PaidPlanTier {
  return plan === "starter" || plan === "business" || plan === "enterprise";
}

export function getPlanDefinition(plan: string | null | undefined): PlanCatalogEntry | null {
  return isPaidPlan(plan) ? PLAN_MAP[plan] : null;
}

export function getNextTier(plan: PaidPlanTier): PaidPlanTier | null {
  if (plan === "starter") return "business";
  if (plan === "business") return "enterprise";
  return null;
}

export function getLowerTierOptions(plan: PaidPlanTier): PaidPlanTier[] {
  if (plan === "enterprise") return ["business", "starter"];
  if (plan === "business") return ["starter"];
  return [];
}

function formatCapacityGain(current: number | null, next: number | null, noun: string) {
  if (current === null && next === null) return `No ${noun} limit change`;
  if (current !== null && next === null) return `Unlimited ${noun}`;
  if (current === null || next === null) return `Plan-specific ${noun} limit`;

  const delta = next - current;
  if (delta <= 0) return `No ${noun} limit change`;
  return `+${delta} ${noun}`;
}

export interface NextTierComparison {
  current: PlanCatalogEntry;
  next: PlanCatalogEntry;
  gainedUsers: string;
  gainedItems: string;
}

export function getNextTierComparison(currentPlan: PaidPlanTier): NextTierComparison | null {
  const nextTier = getNextTier(currentPlan);
  if (!nextTier) return null;

  const current = PLAN_MAP[currentPlan];
  const next = PLAN_MAP[nextTier];
  return {
    current,
    next,
    gainedUsers: formatCapacityGain(current.maxUsers, next.maxUsers, "users"),
    gainedItems: formatCapacityGain(current.maxItems, next.maxItems, "items"),
  };
}

function isLowerTier(current: PaidPlanTier, target: PaidPlanTier): boolean {
  if (current === "enterprise") return target === "business" || target === "starter";
  if (current === "business") return target === "starter";
  return false;
}

function formatCapacityLoss(current: number | null, target: number | null, noun: string) {
  if (current === null && target === null) return `No ${noun} limit change`;
  if (current === null && target !== null) return `Capped at ${target} ${noun}`;
  if (current === null || target === null) return `No ${noun} limit change`;

  const delta = current - target;
  if (delta <= 0) return `No ${noun} limit change`;
  return `-${delta} ${noun}`;
}

export interface DowngradeTierComparison {
  current: PlanCatalogEntry;
  target: PlanCatalogEntry;
  lostUsers: string;
  lostItems: string;
}

export function getDowngradeTierComparison(
  currentPlan: PaidPlanTier,
  targetPlan: PaidPlanTier
): DowngradeTierComparison | null {
  if (!isLowerTier(currentPlan, targetPlan)) return null;

  const current = PLAN_MAP[currentPlan];
  const target = PLAN_MAP[targetPlan];
  return {
    current,
    target,
    lostUsers: formatCapacityLoss(current.maxUsers, target.maxUsers, "users"),
    lostItems: formatCapacityLoss(current.maxItems, target.maxItems, "items"),
  };
}

export function getBillingRouteForPlan(plan: string | null | undefined): "/subscribe" | "/billing-plan" {
  return isPaidPlan(plan) ? "/billing-plan" : "/subscribe";
}
