import { useState } from "react";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useSavedFlash } from "@/hooks/useSavedFlash";

interface SettingsMutation<Values> {
  mutate: (values: Partial<Values>, options: { onSuccess: () => void }) => void;
  isPending: boolean;
}

const trimmed = (value: unknown) => (typeof value === "string" ? value.trim() : value);
const same = (a: unknown, b: unknown) => JSON.stringify(trimmed(a)) === JSON.stringify(trimmed(b));

/**
 * Unsaved edits on top of the `stored` settings. Only edited fields are kept and sent, so a
 * refetch never overwrites what is being typed, and a secret that was not typed is not sent.
 * Pass a secret as "" in `stored`: the server never returns one, and blank keeps it.
 */
export function useSettingsDraft<Values extends object>(stored: Values, mutation: SettingsMutation<Values>) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Partial<Values>>({});
  const [saved, flash] = useSavedFlash();

  const save = () => {
    const changed = Object.entries(draft).filter(([key, value]) => !same(value, stored[key as keyof Values]));
    if (changed.length === 0) {
      notifications.show({ message: t("misc.nothingToSave"), color: "gray" });
      return;
    }
    const changes = Object.fromEntries(changed.map(([key, value]) => [key, trimmed(value)]));
    mutation.mutate(changes as Partial<Values>, {
      onSuccess: () => {
        setDraft({});
        flash();
      },
    });
  };

  return {
    values: { ...stored, ...draft } as Values,
    edit: (change: Partial<Values>) => setDraft((current) => ({ ...current, ...change })),
    save,
    saving: mutation.isPending,
    saved,
  };
}
