import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { request } from "@/lib/api";
import type { OrgQueryKey } from "@/lib/queryKeys";

/** Reads one resource of the active organisation; the server takes the organisation from the session. */
export function useOrgQuery<T>(
  key: OrgQueryKey,
  path: string | (() => string),
  { params = [], enabled = true, refetchInterval }: { params?: unknown[]; enabled?: boolean; refetchInterval?: number } = {},
) {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: key.for(currentOrg?.id, ...params),
    queryFn: ({ signal }) => request<T>(typeof path === "function" ? path() : path, { signal }),
    enabled: enabled && !!currentOrg,
    refetchInterval,
  });
}
