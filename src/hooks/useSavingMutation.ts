import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import i18n from "@/i18n";
import { errorMessage } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/notify";

interface SavingMutation<Variables, Result> {
  save: (variables: Variables) => Promise<Result>;
  invalidates: readonly QueryKey[];
  saved?: string;
  savedTitle?: string;
  /** Finish only once the fresh data is in, for a form that then drops its draft. */
  waitForRefresh?: boolean;
}

export function useSavingMutation<Variables, Result = unknown>({
  save,
  invalidates,
  saved,
  savedTitle = "misc.success",
  waitForRefresh = false,
}: SavingMutation<Variables, Result>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: async () => {
      if (saved) notifySuccess(i18n.t(saved), i18n.t(savedTitle));
      const refreshed = Promise.all(
        invalidates.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      if (waitForRefresh) await refreshed;
    },
    onError: (error: unknown) => notifyError(errorMessage(error)),
  });
}
