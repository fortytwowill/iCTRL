import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MapPin, Plus, Pencil, Trash2, Search } from "lucide-react";
import {
  Button,
  Card,
  TextInput,
  Switch,
  Table,
  Badge,
  Skeleton,
  Modal,
  Text,
  Group,
  Stack,
  ActionIcon,
} from "@mantine/core";
import { useLocations, useCreateLocation, useUpdateLocation, useDeleteLocation } from "@/hooks/useInventory";
import type { Location } from "@/types/inventory";
import { EmptyState } from "@/components/common/EmptyState";
import surfaces from "@/components/ui/surfaces.module.css";
import { useCanWrite } from "@/hooks/useCanWrite";

function LocationForm({
  location,
  onSubmit,
  onClose,
}: {
  location?: Location;
  onSubmit: (data: { name: string; address: string; is_active: boolean }) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(location?.name ?? "");
  const [address, setAddress] = useState(location?.address ?? "");
  const [isActive, setIsActive] = useState(location?.is_active ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit({ name: name.trim(), address: address.trim(), is_active: isActive });
    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <TextInput
          label={t("locations.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("locations.namePlaceholder")}
          required
        />
        <TextInput
          label={t("locations.address")}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder={t("locations.addressPlaceholder")}
        />
        <Switch
          label={t("locations.active")}
          checked={isActive}
          onChange={(e) => setIsActive(e.currentTarget.checked)}
        />
        <Group justify="flex-end" gap="sm" mt="md">
          <Button variant="default" type="button" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            {location ? t("locations.update") : t("locations.create")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export default function Locations() {
  const { t } = useTranslation();
  const { data: locations, isLoading } = useLocations();
  const createLocation = useCreateLocation();
  const updateLocation = useUpdateLocation();
  const deleteLocation = useDeleteLocation();
  const { canWrite } = useCanWrite();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<Location | null>(null);
  const [search, setSearch] = useState("");

  const filtered = (locations ?? []).filter(
    (loc) =>
      loc.name.toLowerCase().includes(search.toLowerCase()) ||
      (loc.address ?? "").toLowerCase().includes(search.toLowerCase()),
  );

  const handleCreate = () => {
    setEditingLocation(undefined);
    setDialogOpen(true);
  };

  const handleEdit = (loc: Location) => {
    setEditingLocation(loc);
    setDialogOpen(true);
  };

  const handleSubmit = (data: { name: string; address: string; is_active: boolean }) => {
    if (editingLocation) {
      updateLocation.mutate({ id: editingLocation.id, ...data });
    } else {
      // is_active was collected by the form, honoured by POST /api/locations
      // and dropped here, so a location created with the switch off was
      // stored active and rendered the "Active" badge the user had just
      // turned off. The edit path above always passed it; only create did not.
      createLocation.mutate({
        name: data.name,
        address: data.address || null,
        is_active: data.is_active,
      });
    }
  };

  const confirmDelete = () => {
    if (deleteTarget) {
      deleteLocation.mutate(deleteTarget.id);
      setDeleteTarget(null);
    }
  };

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="center" wrap="wrap" gap="md">
        <div>
          <Text size="xl" fw={700} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <MapPin size={24} color="var(--mantine-color-teal-6)" />
            {t("locations.title")}
          </Text>
        </div>
        {canWrite && (
          <Button onClick={handleCreate} leftSection={<Plus size={16} />}>
            {t("locations.addLocation")}
          </Button>
        )}
      </Group>

      <Card withBorder padding="md">
        <Stack gap="md">
          <Group justify="space-between" align="center" wrap="wrap" gap="md">
            <TextInput
              placeholder={t("locations.searchPlaceholder")}
              leftSection={<Search size={16} />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              w={256}
            />
          </Group>

          {isLoading ? (
            <Stack gap="xs">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} height={48} />
              ))}
            </Stack>
          ) : filtered.length === 0 ? (
            <EmptyState message={search ? t("locations.noMatches") : t("locations.noneYet")} />
          ) : (
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("locations.name")}</Table.Th>
                  <Table.Th>{t("locations.address")}</Table.Th>
                  <Table.Th>{t("locations.status")}</Table.Th>
                  {canWrite && <Table.Th style={{ textAlign: "right" }}>{t("locations.actions")}</Table.Th>}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filtered.map((loc) => (
                  <Table.Tr key={loc.id}>
                    <Table.Td fw={500}>{loc.name}</Table.Td>
                    <Table.Td>{loc.address || "—"}</Table.Td>
                    <Table.Td>
                      <Badge color={loc.is_active ? "teal" : "gray"}>
                        {loc.is_active ? t("locations.active") : t("locations.inactive")}
                      </Badge>
                    </Table.Td>
                    {canWrite && (
                      <Table.Td style={{ textAlign: "right" }}>
                        <Group gap="xs" justify="flex-end">
                          <ActionIcon
                            variant="subtle"
                            aria-label={t("locations.editFor", { name: loc.name })}
                            onClick={() => handleEdit(loc)}
                            className={surfaces.touchTarget}
                          >
                            <Pencil size={16} />
                          </ActionIcon>
                          <ActionIcon
                            variant="subtle"
                            color="red"
                            aria-label={t("locations.deleteFor", { name: loc.name })}
                            onClick={() => setDeleteTarget(loc)}
                            className={surfaces.touchTarget}
                          >
                            <Trash2 size={16} />
                          </ActionIcon>
                        </Group>
                      </Table.Td>
                    )}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Stack>
      </Card>

      <Modal
        opened={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingLocation ? t("locations.editLocation") : t("locations.addLocation")}
      >
        <LocationForm
          location={editingLocation}
          onSubmit={handleSubmit}
          onClose={() => setDialogOpen(false)}
        />
      </Modal>

      <Modal
        opened={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t("locations.deleteLocation")}
        variant="sheet"
      >
        <Stack gap="md">
          <Text>{t("locations.deleteConfirm", { name: deleteTarget?.name ?? "" })}</Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button color="red" onClick={confirmDelete}>
              {t("locations.deleteBtn")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
