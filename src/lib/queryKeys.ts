/**
 * Every TanStack Query cache key, in one place. A query declares `.for(orgId, ...)`;
 * a mutation invalidates `.all`, which matches every org and filter variant of
 * that key by prefix. A key spelled differently at its two ends silently never
 * refreshes anything, which a shared name cannot do.
 */
const key = <Name extends string>(name: Name) => ({
  all: [name] as const,
  for: (orgId: string | undefined, ...rest: unknown[]) => [name, orgId, ...rest] as const,
});

export const queryKeys = {
  abcThresholds: key("abcThresholds"),
  aiAssistantConfig: key("aiAssistantConfig"),
  alertSettings: key("alertSettings"),
  categories: key("categories"),
  emailSettings: key("emailSettings"),
  items: key("items"),
  locations: key("locations"),
  projects: key("projects"),
  returnAllocations: key("returnAllocations"),
  sentrySettings: key("sentrySettings"),
  settings: key("settings"),
  smsSettings: key("smsSettings"),
  transactionLogDateBounds: key("transactionLogDateBounds"),
  transactionLogs: key("transactionLogs"),
};
