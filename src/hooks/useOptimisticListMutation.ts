import { useMutation, useQueryClient } from "@tanstack/react-query";
import i18n from "@/i18n";
import { errorMessage } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/notify";
import type { OrgQueryKey } from "@/lib/queryKeys";

interface OptimisticListMutation<Row, Variables> {
  list: OrgQueryKey;
  save: (variables: Variables) => Promise<unknown>;
  apply: (rows: Row[], variables: Variables) => Row[];
  onSaved: (variables: Variables) => void;
  alsoInvalidates?: readonly OrgQueryKey[];
}

export function useOptimisticListMutation<Row, Variables>({
  list,
  save,
  apply,
  onSaved,
  alsoInvalidates = [],
}: OptimisticListMutation<Row, Variables>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onMutate: async (variables: Variables) => {
      await queryClient.cancelQueries({ queryKey: list.all });
      const previous = queryClient.getQueriesData<Row[]>({ queryKey: list.all });
      queryClient.setQueriesData<Row[]>({ queryKey: list.all }, (rows) => rows && apply(rows, variables));
      return { previous };
    },
    onSuccess: (_result, variables) => onSaved(variables),
    onError: (error: unknown, _variables, context) => {
      context?.previous.forEach(([key, rows]) => queryClient.setQueryData(key, rows));
      notifyError(errorMessage(error));
    },
    onSettled: () => {
      for (const key of [list, ...alsoInvalidates]) queryClient.invalidateQueries({ queryKey: key.all });
    },
  });
}

export const announce = (key: string) => () => notifySuccess(i18n.t(key));
