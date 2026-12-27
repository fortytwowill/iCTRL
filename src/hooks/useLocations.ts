import { request } from "@/lib/api";
import { queryKeys } from "@/lib/queryKeys";
import type { Location } from "@/types/inventory";
import { announce, useOptimisticListMutation } from "@/hooks/useOptimisticListMutation";
import { useOrgQuery } from "@/hooks/useOrgQuery";
import { useSavingMutation } from "@/hooks/useSavingMutation";

type LocationInput = Partial<Pick<Location, "name" | "address" | "is_active">>;

export function useLocations() {
  return useOrgQuery<Location[]>(queryKeys.locations, "/locations");
}

export function useCreateLocation() {
  return useSavingMutation({
    save: (location: LocationInput) => request<Location>("/locations", { method: "POST", body: location }),
    invalidates: [queryKeys.locations.all],
    saved: "misc.locationCreated",
  });
}

export function useUpdateLocation() {
  return useOptimisticListMutation<Location, { id: string } & LocationInput>({
    list: queryKeys.locations,
    save: ({ id, ...updates }) => request(`/locations/${id}`, { method: "PATCH", body: updates }),
    apply: (rows, { id, ...updates }) => rows.map((row) => (row.id === id ? { ...row, ...updates } : row)),
    onSaved: announce("misc.locationUpdated"),
    // Each log carries its item's location name.
    alsoInvalidates: [queryKeys.transactionLogs],
  });
}

/** The server refuses to delete a location that items still point at. */
export function useDeleteLocation() {
  return useOptimisticListMutation<Location, string>({
    list: queryKeys.locations,
    save: (id) => request(`/locations/${id}`, { method: "DELETE" }),
    apply: (rows, id) => rows.filter((row) => row.id !== id),
    onSaved: announce("misc.locationDeleted"),
  });
}
