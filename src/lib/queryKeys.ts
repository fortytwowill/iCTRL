/**
 * Every TanStack Query cache key, in one place. A query declares `.for(orgId, ...)`;
 * a mutation invalidates `.all`, which matches every org and filter variant of
 * that key by prefix.
 */
const key = <Name extends string>(name: Name) => ({
  all: [name] as const,
  for: (orgId: string | undefined, ...rest: unknown[]) => [name, orgId, ...rest] as const,
});

export type OrgQueryKey = ReturnType<typeof key>;

export const queryKeys = {
  abcThresholds: key("abcThresholds"),
  aiAssistantConfig: key("aiAssistantConfig"),
  aiUsage: key("aiUsage"),
  aiConversation: key("aiConversation"),
  aiConversations: key("aiConversations"),
  aiConversationShares: key("aiConversationShares"),
  alertSettings: key("alertSettings"),
  categories: key("categories"),
  emailSettings: key("emailSettings"),
  invitations: key("invitations"),
  items: key("items"),
  locations: key("locations"),
  members: key("members"),
  projects: key("projects"),
  returnAllocations: key("returnAllocations"),
  sentrySettings: key("sentrySettings"),
  settings: key("settings"),
  smsSettings: key("smsSettings"),
  transactionLogDateBounds: key("transactionLogDateBounds"),
  transactionLogs: key("transactionLogs"),
};

export const LEDGER_KEYS = [
  queryKeys.items.all,
  queryKeys.transactionLogs.all,
  queryKeys.transactionLogDateBounds.all,
  queryKeys.returnAllocations.all,
];
