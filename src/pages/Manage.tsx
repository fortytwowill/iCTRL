import { useState, useRef, useEffect, useMemo } from "react";
import {
  Package,
  FolderKanban,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  Tag,
  QrCode,
  Search,
  X,
  Download,
  Truck,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import {
  Button,
  Card,
  Tabs,
  Modal,
  TextInput,
  Text,
  Select,
  Table,
  Badge,
  Skeleton,
  Tooltip,
  Switch,
  Group,
  Stack,
  Flex,
  Grid,
  Box,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  useItems,
  useUpdateItem,
  useDeleteItem,
  useRestockItem,
  useProjects,
  useCreateProject,
  useUpdateProject,
  useDeleteProject,
  useCategories,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useVendors,
  useCreateVendor,
  useUpdateVendor,
  useDeleteVendor,
  useABCThresholds,
  useProjectLabel,
  useLocations,
} from "@/hooks/useInventory";
import { Item, Project, ABCClassification, Category, Vendor, isLowStock } from "@/types/inventory";
import { exportProjectItemsToExcel } from "@/lib/exportExcel";
import { supabase } from "@/integrations/supabase/client";
import { useCanWrite } from "@/hooks/useCanWrite";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";

// Item Form - Full edit support for all item fields
function ItemForm({
  item,
  categories,
  vendors,
  onSubmit,
  onClose,
}: {
  item?: Item;
  categories?: Category[];
  vendors?: Vendor[];
  onSubmit: (data: Omit<Item, "created_at" | "updated_at">) => void;
  onClose: () => void;
}) {
  const [formData, setFormData] = useState({
    item_code: item?.item_code || "",
    vendor_code: item?.vendor_code || "",
    vendor_id: item?.vendor_id || null,
    category: item?.category || "General",
    description: item?.description || "",
    amount: item !== undefined && item.amount !== null ? String(item.amount) : "",
    initial_quantity: item !== undefined && item.initial_quantity !== null ? String(item.initial_quantity) : "",
    restock_level: item?.restock_level || 0,
    abc_curve: item?.abc_curve || "C" as ABCClassification,
    optimal_inventory: item !== undefined && item.optimal_inventory !== null ? String(item.optimal_inventory) : "",
    location_id: item?.location_id || null,
    unit_value: item !== undefined && item.unit_value !== null ? Number(item.unit_value).toFixed(2) : "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...formData,
      // Trim text fields
      item_code: formData.item_code.trim(),
      vendor_code: formData.vendor_code?.trim() || null,
      vendor_id: formData.vendor_id || null,
      description: formData.description.trim(),
      // For new items, amount = initial_quantity
      amount: Number(item ? formData.amount : formData.initial_quantity) || 0,
      initial_quantity: Number(formData.initial_quantity) || 0,
      location_id: formData.location_id || null,
      optimal_inventory: Number(formData.optimal_inventory) || 0,
      unit_value: Number(formData.unit_value) || 0,
    });
    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <Grid gutter="md">
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput
              label="Item Code"
              id="item_code"
              value={formData.item_code}
              onChange={(e) => setFormData((f) => ({ ...f, item_code: e.target.value }))}
              required
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput
              label="Vendor Code"
              id="vendor_code"
              value={formData.vendor_code}
              onChange={(e) => setFormData((f) => ({ ...f, vendor_code: e.target.value }))}
            />
          </Grid.Col>
        </Grid>

        <TextInput
          label="Description"
          id="description"
          value={formData.description}
          onChange={(e) => setFormData((f) => ({ ...f, description: e.target.value }))}
          required
        />

        <Select
          label="Vendor"
          id="vendor_id"
          value={formData.vendor_id || "__none__"}
          onChange={(value) =>
            setFormData((f) => ({ ...f, vendor_id: value === "__none__" ? null : value }))
          }
          data={[
            { value: "__none__", label: "No vendor" },
            ...(vendors?.map((vendor) => ({ value: vendor.id, label: vendor.name })) || []),
          ]}
          allowDeselect={false}
        />

        <Select
          label="Location"
          id="location_id"
          value={formData.location_id || "__none__"}
          onChange={(value) =>
            setFormData((f) => ({ ...f, location_id: value === "__none__" ? null : value }))
          }
          data={[
            { value: "__none__", label: "No location" },
            ...(locations?.map((loc) => ({ value: loc.id, label: loc.name })) || []),
          ]}
          allowDeselect={false}
        />

        <Grid gutter="md">
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <Select
              label="Category"
              id="category"
              value={formData.category}
              onChange={(value) => value && setFormData((f) => ({ ...f, category: value }))}
              data={categories?.map((cat) => ({ value: cat.name, label: cat.name })) || []}
              allowDeselect={false}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <Select
              label="ABC Classification"
              id="abc_curve"
              value={formData.abc_curve}
              onChange={(value) => value && setFormData((f) => ({ ...f, abc_curve: value as ABCClassification }))}
              data={[
                { value: "A", label: "A - High Priority" },
                { value: "B", label: "B - Medium Priority" },
                { value: "C", label: "C - Low Priority" },
              ]}
              allowDeselect={false}
            />
          </Grid.Col>
        </Grid>

        <Grid gutter="md">
          {/* Show Initial Quantity for new items, Current Amount for editing */}
          {item ? (
            <Grid.Col span={{ base: 12, sm: 6 }}>
              <TextInput
                label="Current Quantity"
                id="amount"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formData.amount}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "");
                  setFormData((f) => ({ ...f, amount: digits }));
                }}
              />
            </Grid.Col>
          ) : (
            <Grid.Col span={{ base: 12, sm: 6 }}>
              <TextInput
                label="Initial Quantity"
                id="initial_quantity"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formData.initial_quantity}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "");
                  setFormData((f) => ({ ...f, initial_quantity: digits }));
                }}
                required
              />
            </Grid.Col>
          )}
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput
              label="Optimal Inventory"
              id="optimal_inventory"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={formData.optimal_inventory}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "");
                setFormData((f) => ({ ...f, optimal_inventory: digits }));
              }}
            />
          </Grid.Col>
        </Grid>

        <Grid gutter="md">
          {item ? (
            <Grid.Col span={{ base: 12, sm: 6 }}>
              <TextInput
                label="Initial Quantity"
                id="initial_quantity"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formData.initial_quantity}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "");
                  setFormData((f) => ({ ...f, initial_quantity: digits }));
                }}
              />
            </Grid.Col>
          ) : null}
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput
              label="Unit Value ($)"
              id="unit_value"
              type="text"
              inputMode="numeric"
              placeholder="$0.00"
              value={formData.unit_value}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "");
                if (!digits) {
                  setFormData((f) => ({ ...f, unit_value: "" }));
                } else {
                  setFormData((f) => ({ ...f, unit_value: (parseInt(digits, 10) / 100).toFixed(2) }));
                }
              }}
            />
          </Grid.Col>
        </Grid>

        <Flex justify="flex-end" gap="xs" pt="md">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{item ? "Update" : "Create"}</Button>
        </Flex>
      </Stack>
    </form>
  );
}

// Restock Form
function RestockForm({
  item,
  onSubmit,
  onClose,
}: {
  item: Item;
  onSubmit: (quantity: number) => void;
  onClose: () => void;
}) {
  const [quantity, setQuantity] = useState(1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(quantity);
    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <div>
          <Text size="sm" c="dimmed" mb="sm">
            Restocking: <strong>{item.description}</strong>
            <br />
            Current stock: <strong>{item.amount}</strong> units
            <br />
            Total restocked: <strong>{item.restock_level || 0}</strong> units
          </Text>
          <TextInput
            label="Quantity to Add"
            id="restock_qty"
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
            required
          />
        </div>
        <Flex justify="flex-end" gap="xs">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" color="green" leftSection={<RefreshCw size={16} />}>
            Restock +{quantity}
          </Button>
        </Flex>
      </Stack>
    </form>
  );
}

// Category Form
function CategoryForm({
  category,
  onSubmit,
  onClose,
}: {
  category?: Category;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(category?.name || "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(name.trim());
    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <TextInput
          label="Category Name"
          id="category_name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Flex justify="flex-end" gap="xs">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{category ? "Update" : "Create"}</Button>
        </Flex>
      </Stack>
    </form>
  );
}

function VendorForm({
  vendor,
  onSubmit,
  onClose,
}: {
  vendor?: Vendor;
  onSubmit: (data: { name: string; contact_info: string | null }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(vendor?.name || "");
  const [contactInfo, setContactInfo] = useState(vendor?.contact_info || "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      contact_info: contactInfo.trim() || null,
    });
    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <TextInput
          label="Vendor Name"
          id="vendor_name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <TextInput
          label="Contact Info"
          id="vendor_contact_info"
          value={contactInfo}
          onChange={(e) => setContactInfo(e.target.value)}
          placeholder="Phone, email, or address"
        />
        <Flex justify="flex-end" gap="xs">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{vendor ? "Update" : "Create"}</Button>
        </Flex>
      </Stack>
    </form>
  );
}

// Project Form — name only (no barcode)
function ProjectForm({
  project,
  onSubmit,
  onClose,
  projectLabel,
}: {
  project?: Project;
  onSubmit: (data: Omit<Project, "project_id" | "created_at" | "updated_at">) => void;
  onClose: () => void;
  projectLabel?: string;
}) {
  const label = projectLabel || "Project";
  const [projectName, setProjectName] = useState(project?.project_name || "");
  const [projectIsActive, setProjectIsActive] = useState(project?.is_active ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      project_name: projectName.trim(),
      is_active: projectIsActive,
    });
    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <TextInput
          label={`${label} Name`}
          id="project_name"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          required
        />
        <Card withBorder p="md" radius="md">
          <Flex align="center" justify="space-between" gap="md">
            <Text component="label" htmlFor="project_is_active" size="sm" fw={500} style={{ cursor: "pointer" }}>
              Active
            </Text>
            <Switch
              id="project_is_active"
              checked={projectIsActive}
              onChange={(e) => setProjectIsActive(e.currentTarget.checked)}
            />
          </Flex>
          <Text size="xs" c="dimmed" mt="xs">
            Only active {label.toLowerCase()} entries appear in Scanner checkout selection.
          </Text>
        </Card>
        <Flex justify="flex-end" gap="xs">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{project ? "Update" : "Create"}</Button>
        </Flex>
      </Stack>
    </form>
  );
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      } as Record<string, string>)[character] ?? character,
  );

// QR Code Dialog Component - for Item only
function QRCodeDialog({
  open,
  onOpenChange,
  qrValue,
  title,
  subtitle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  qrValue?: string;
  title?: string;
  subtitle?: string;
}) {
  const qrRef = useRef<HTMLCanvasElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  // Extract QR code data URL after render
  useEffect(() => {
    if (qrValue && open) {
      // Small delay to ensure canvas is rendered
      const timer = setTimeout(() => {
        if (qrRef.current) {
          const dataUrl = qrRef.current.toDataURL("image/png");
          setQrDataUrl(dataUrl);
        }
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [qrValue, open]);

  const handlePrint = () => {
    if (!qrValue || !title || !qrRef.current) return;

    try {
      const dataUrl = qrRef.current.toDataURL("image/png");
      const escapedTitle = escapeHtml(title);
      const escapedSubtitle = subtitle ? escapeHtml(subtitle) : "";

      // Create hidden iframe for printing
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      document.body.appendChild(iframe);

      const iframeDoc = iframe.contentWindow?.document;
      if (!iframeDoc) {
        document.body.removeChild(iframe);
        return;
      }

      iframeDoc.open();
      iframeDoc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Print QR Code - ${escapedTitle}</title>
            <style>
              * { margin: 0; padding: 0; box-sizing: border-box; }
              body {
                font-family: Arial, sans-serif;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                min-height: 100vh;
                padding: 20px;
              }
              .qr-container { text-align: center; }
              .qr-code { margin-bottom: 20px; }
              .qr-code img { width: 200px; height: 200px; }
              .item-code { font-size: 24px; font-weight: bold; font-family: monospace; margin-bottom: 8px; }
              .item-desc { font-size: 14px; color: #666; }
              @media print {
                body { margin: 0; padding: 0; }
                @page { margin: 0; }
              }
            </style>
          </head>
          <body>
            <div class="qr-container">
              <div class="qr-code"><img src="${dataUrl}" alt="QR Code" /></div>
              <div class="item-code">${escapedTitle}</div>
              ${escapedSubtitle ? `<div class="item-desc">${escapedSubtitle}</div>` : ''}
            </div>
            <script>
              window.onload = function() {
                window.print();
                setTimeout(function() { window.close(); }, 100);
              }
            </script>
          </body>
        </html>
      `);
      iframeDoc.close();

      // Clean up iframe after printing
      iframe.onload = () => {
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1000);
      };
    } catch (error) {
      console.error("Print error:", error);
    }
  };

  return (
    <Modal opened={open} onClose={() => onOpenChange(false)} title="QR Code" size="md">
      {qrValue && (
        <Stack align="center" gap="md">
          <div style={{ background: "white", padding: 16, borderRadius: 8, border: "1px solid var(--mantine-color-default-border)" }}>
            <QRCodeCanvas
              ref={qrRef}
              value={qrValue}
              size={200}
              level="M"
              includeMargin={false}
            />
          </div>
          <div style={{ textAlign: "center" }}>
            <Text ff="monospace" fw={700} size="lg">{title}</Text>
            {subtitle && <Text c="dimmed" size="sm">{subtitle}</Text>}
          </div>
          <Button
            onClick={handlePrint}
            fullWidth
            disabled={!qrDataUrl}
            leftSection={<QrCode size={16} />}
          >
            Print QR Code
          </Button>
        </Stack>
      )}
    </Modal>
  );
}

export default function Manage() {
  const { canWrite } = useCanWrite();
  const { data: locations } = useLocations();
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [restockDialogOpen, setRestockDialogOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [vendorDialogOpen, setVendorDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | undefined>();
  const [restockingItem, setRestockingItem] = useState<Item | undefined>();
  const [editingProject, setEditingProject] = useState<Project | undefined>();
  const [editingCategory, setEditingCategory] = useState<Category | undefined>();
  const [editingVendor, setEditingVendor] = useState<Vendor | undefined>();
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: "item" | "project" | "category" | "vendor";
    id: string;
    name: string;
  } | null>(null);
  const [qrDialogOpen, setQrDialogOpen] = useState(false);
  const [qrItem, setQrItem] = useState<Item | undefined>();
  const [search, setSearch] = useState("");
  const [itemLimitReached, setItemLimitReached] = useState(false);
  const [itemLimitMessage, setItemLimitMessage] = useState<string | null>(null);
  const [itemsPage, setItemsPage] = useState(1);
  const [itemsPageSize, setItemsPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [categoriesPage, setCategoriesPage] = useState(1);
  const [categoriesPageSize, setCategoriesPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [projectsPage, setProjectsPage] = useState(1);
  const [projectsPageSize, setProjectsPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [vendorsPage, setVendorsPage] = useState(1);
  const [vendorsPageSize, setVendorsPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [activeOnlyProjects, setActiveOnlyProjects] = useState(true);

  const { data: items, isLoading: itemsLoading } = useItems();
  const { data: projects, isLoading: projectsLoading } = useProjects();
  const { data: categories, isLoading: categoriesLoading } = useCategories();
  const { data: vendors, isLoading: vendorsLoading } = useVendors();
  const { data: thresholds } = useABCThresholds();
  const { data: projectLabel } = useProjectLabel();

  const createItem = useCreateItem();
  const updateItem = useUpdateItem();
  const deleteItem = useDeleteItem();
  const restockItem = useRestockItem();
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const createVendor = useCreateVendor();
  const updateVendor = useUpdateVendor();
  const deleteVendor = useDeleteVendor();

  const activeThresholds = thresholds || { A: 30, B: 20, C: 10 };

  useEffect(() => {
    const refreshItemLimit = async () => {
      try {
        setItemLimitReached(reached);
        if (reached) {
          setItemLimitMessage(
            `Plan item limit reached (${snapshot.currentItems}/${snapshot.maxItems}). Upgrade your plan to add more items.`
          );
        } else {
          setItemLimitMessage(null);
        }
      } catch {
        setItemLimitReached(false);
        setItemLimitMessage(null);
      }
    };

    refreshItemLimit();
  }, [items?.length]);

  // Filter items by search
  const filteredItems = useMemo(() => {
    if (!search.trim()) return items;
    const searchWords = search.trim().toLowerCase().split(/\s+/);
    return items?.filter((item) => {
      const searchableText = `${item.item_code} ${item.description} ${item.vendor_code || ""} ${item.vendors?.name || ""}`.toLowerCase();
      return searchWords.every((word) => searchableText.includes(word));
    });
  }, [items, search]);

  const totalFilteredItems = filteredItems?.length ?? 0;
  const totalItemPages = Math.max(1, Math.ceil(totalFilteredItems / itemsPageSize));
  const paginatedItems = useMemo(() => {
    if (!filteredItems) return [];
    const start = (itemsPage - 1) * itemsPageSize;
    return filteredItems.slice(start, start + itemsPageSize);
  }, [filteredItems, itemsPage, itemsPageSize]);

  const totalCategories = categories?.length ?? 0;
  const totalCategoryPages = Math.max(1, Math.ceil(totalCategories / categoriesPageSize));
  const paginatedCategories = useMemo(() => {
    if (!categories) return [];
    const start = (categoriesPage - 1) * categoriesPageSize;
    return categories.slice(start, start + categoriesPageSize);
  }, [categories, categoriesPage, categoriesPageSize]);

  const filteredProjects = useMemo(() => {
    if (!projects) return [];
    if (!activeOnlyProjects) return projects;
    return projects.filter((project) => project.is_active !== false);
  }, [projects, activeOnlyProjects]);

  const totalProjects = filteredProjects.length;
  const totalProjectPages = Math.max(1, Math.ceil(totalProjects / projectsPageSize));
  const paginatedProjects = useMemo(() => {
    if (!filteredProjects) return [];
    const start = (projectsPage - 1) * projectsPageSize;
    return filteredProjects.slice(start, start + projectsPageSize);
  }, [filteredProjects, projectsPage, projectsPageSize]);

  const totalVendors = vendors?.length ?? 0;
  const totalVendorPages = Math.max(1, Math.ceil(totalVendors / vendorsPageSize));
  const paginatedVendors = useMemo(() => {
    if (!vendors) return [];
    const start = (vendorsPage - 1) * vendorsPageSize;
    return vendors.slice(start, start + vendorsPageSize);
  }, [vendors, vendorsPage, vendorsPageSize]);
  const vendorUsageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    (items || []).forEach((item) => {
      if (!item.vendor_id) return;
      counts.set(item.vendor_id, (counts.get(item.vendor_id) || 0) + 1);
    });
    return counts;
  }, [items]);

  useEffect(() => {
    setItemsPage(1);
  }, [search]);

  useEffect(() => {
    const trimmedQuery = search.trim();
    if (!trimmedQuery) return;

    const timeoutId = window.setTimeout(() => {
        queryLength: trimmedQuery.length,
        resultCount: filteredItems?.length ?? 0,
      });
    }, 350);

    return () => window.clearTimeout(timeoutId);
  }, [search, filteredItems?.length]);

  useEffect(() => {
    setItemsPage((prev) => Math.min(prev, totalItemPages));
  }, [totalItemPages]);

  useEffect(() => {
    setCategoriesPage((prev) => Math.min(prev, totalCategoryPages));
  }, [totalCategoryPages]);

  useEffect(() => {
    setProjectsPage((prev) => Math.min(prev, totalProjectPages));
  }, [totalProjectPages]);

  useEffect(() => {
    setVendorsPage((prev) => Math.min(prev, totalVendorPages));
  }, [totalVendorPages]);

  useEffect(() => {
    setProjectsPage(1);
  }, [activeOnlyProjects]);

  const handleDeleteConfirm = () => {
    if (!deleteConfirm) return;
    if (deleteConfirm.type === "item") {
      deleteItem.mutate(deleteConfirm.id, {
        onSuccess: () => {
        },
      });
    } else if (deleteConfirm.type === "project") {
      deleteProject.mutate(deleteConfirm.id, {
        onSuccess: () => {
        },
      });
    } else if (deleteConfirm.type === "category") {
      deleteCategory.mutate(deleteConfirm.id, {
        onSuccess: () => {
        },
      });
    } else if (deleteConfirm.type === "vendor") {
      deleteVendor.mutate(deleteConfirm.id);
    }
    setDeleteConfirm(null);
  };

  const handleRestock = (quantity: number) => {
    if (restockingItem) {
      restockItem.mutate({
        item_code: restockingItem.item_code,
        quantity,
      }, {
        onSuccess: () => {
            itemCode: restockingItem.item_code,
            quantity,
          });
        },
      });
    }
  };

  const handleExportProjectItems = async (project: Project) => {
    const { data, error } = await supabase
      .from("transaction_logs")
      .select(`
        item_code,
        quantity,
        entry_type,
        items (*, vendors(name))
      `)
      .eq("project_id", project.project_id)
      .in("entry_type", ["checkout", "return"]);

    if (error) {
      notifications.show({
        title: "Export failed",
        message: `Failed to export ${project.project_name}: ${error.message}`,
        color: "red",
      });
      return;
    }

    if (!data || data.length === 0) {
      notifications.show({
        title: "No items",
        message: `No items found for ${project.project_name}`,
        color: "yellow",
      });
      return;
    }

      projectName: project.project_name,
      itemCount: data.length,
    });
      exportType: "excel",
      recordCount: data.length,
      sourcePage: "manage",
    });

    await exportProjectItemsToExcel(
      data as Array<{
        item_code: string;
        quantity: number;
        entry_type?: string | null;
        items?: {
          vendor_code: string | null;
          external_item_code?: string | null;
          vendors?: {
            name: string;
          } | null;
          description: string;
          category: string;
          abc_curve: string;
          unit_value: number | null;
        } | null;
      }>,
      project.project_name,
      `${(projectLabel || "project").toLowerCase()}_${project.project_name.toLowerCase().replace(/\s+/g, "_")}_items`
    );
  };

  const ABCBadge = ({ curve }: { curve: string }) => (
    <Badge
      variant="outline"
      fw={700}
      size="xs"
      color={curve === "A" ? "red" : curve === "B" ? "yellow" : "gray"}
    >
      {curve}
    </Badge>
  );

  return (
    <div>
      <Stack gap="xl">
        {/* Header */}
        <div>
          <Text size="xl" fw={700} className="gradient-text">Management</Text>
          <Text c="dimmed">Add and edit inventory data</Text>
        </div>

        <Tabs defaultValue="items">
          <Tabs.List grow mb="md">
            <Tabs.Tab value="items" leftSection={<Package size={16} />}>
              <Box component="span" display={{ base: "none", sm: "inline" }}>Items</Box>
            </Tabs.Tab>
            <Tabs.Tab value="categories" leftSection={<Tag size={16} />}>
              <Box component="span" display={{ base: "none", sm: "inline" }}>Categories</Box>
            </Tabs.Tab>
            <Tabs.Tab value="projects" leftSection={<FolderKanban size={16} />}>
              <Box component="span" display={{ base: "none", sm: "inline" }}>{projectLabel || "Projects"}</Box>
            </Tabs.Tab>
            <Tabs.Tab value="vendors" leftSection={<Truck size={16} />}>
              <Box component="span" display={{ base: "none", sm: "inline" }}>Vendors</Box>
            </Tabs.Tab>
          </Tabs.List>

          {/* Items Tab */}
          <Tabs.Panel value="items">
            <Stack gap="sm">
              <Flex direction={{ base: "column", sm: "row" }} align={{ base: "stretch", sm: "center" }} justify="space-between" gap="sm">
                {!itemsLoading && filteredItems ? (
                  <Text size="sm" c="dimmed">
                    Showing {filteredItems.length} of {items?.length ?? 0} items
                  </Text>
                ) : (
                  <div />
                )}
                <PageSizeSelector
                  pageSize={itemsPageSize}
                  onPageSizeChange={(size) => {
                    setItemsPageSize(size);
                    setItemsPage(1);
                  }}
                />
              </Flex>

              <Card withBorder className="glass-card">
                <Card.Section p="md">
                  <Flex direction={{ base: "column", sm: "row" }} align={{ base: "stretch", sm: "center" }} justify="space-between" gap="sm">
                    <Text fw={600} size="lg">Inventory Items</Text>
                    <Button
                      size="xs"
                      fullWidth={{ base: true, sm: false }}
                      disabled={itemLimitReached || !canWrite}
                      onClick={() => {
                        if (itemLimitReached) {
                          notifications.show({
                            title: "Limit reached",
                            message: itemLimitMessage || "Plan item limit reached. Upgrade to add more items.",
                            color: "red",
                          });
                          return;
                        }
                        setEditingItem(undefined);
                        setItemDialogOpen(true);
                      }}
                      leftSection={<Plus size={16} />}
                    >
                      Add Item
                    </Button>
                  </Flex>
                </Card.Section>
                <Card.Section p="md" pt={0}>
                  {itemLimitReached && (
                    <div style={{ marginBottom: 16, padding: 12, borderRadius: 4, border: "1px solid var(--mantine-color-red-light)", backgroundColor: "var(--mantine-color-red-light-hover)", color: "var(--mantine-color-red-filled)" }}>
                      <Text size="sm">{itemLimitMessage}</Text>
                    </div>
                  )}

                  {/* Search bar */}
                  <div style={{ position: "relative", marginBottom: 16 }}>
                    <TextInput
                      placeholder="Search by code, description, or vendor code..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      leftSection={<Search size={16} />}
                      rightSection={
                        search ? (
                          <button
                            type="button"
                            onClick={() => setSearch("")}
                            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--mantine-color-dimmed)", display: "flex", alignItems: "center" }}
                          >
                            <X size={16} />
                          </button>
                        ) : undefined
                      }
                    />
                  </div>

                  <div style={{ overflowX: "auto" }}>
                    <Table striped highlightOnHover>
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th style={{ width: 120 }}>Code</Table.Th>
                          <Table.Th style={{ minWidth: 250, width: "40%" }}>Description</Table.Th>
                          <Table.Th display={{ base: "none", md: "table-cell" }} style={{ width: 160 }}>Category</Table.Th>
                          <Table.Th display={{ base: "none", md: "table-cell" }} style={{ width: 120 }}>Location</Table.Th>
                          <Table.Th display={{ base: "none", lg: "table-cell" }} style={{ width: 180 }}>Vendor</Table.Th>
                          <Table.Th style={{ textAlign: "center", width: 50 }}>ABC</Table.Th>
                          <Table.Th style={{ textAlign: "right", width: 60 }}>Qty</Table.Th>
                          <Table.Th display={{ base: "none", lg: "table-cell" }} style={{ textAlign: "right", width: 100 }}>Value</Table.Th>
                          <Table.Th style={{ width: 120 }} />
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {itemsLoading ? (
                          Array.from({ length: 3 }).map((_, i) => (
                            <Table.Tr key={i}>
                              <Table.Td><Skeleton height={16} width={80} /></Table.Td>
                              <Table.Td><Skeleton height={16} /></Table.Td>
                              <Table.Td display={{ base: "none", md: "table-cell" }}><Skeleton height={16} width={64} /></Table.Td>
                              <Table.Td display={{ base: "none", md: "table-cell" }}><Skeleton height={16} width={64} /></Table.Td>
                              <Table.Td display={{ base: "none", lg: "table-cell" }}><Skeleton height={16} width={96} /></Table.Td>
                              <Table.Td><Skeleton height={24} width={32} mx="auto" /></Table.Td>
                              <Table.Td><Skeleton height={16} width={48} ml="auto" /></Table.Td>
                              <Table.Td display={{ base: "none", lg: "table-cell" }}><Skeleton height={16} width={64} ml="auto" /></Table.Td>
                              <Table.Td><Skeleton height={32} width={96} /></Table.Td>
                            </Table.Tr>
                          ))
                        ) : totalFilteredItems === 0 ? (
                          <Table.Tr>
                            <Table.Td colSpan={9} style={{ textAlign: "center", padding: "32px 0" }}>
                              <Text c="dimmed">{search ? "No items match your search" : "No items yet"}</Text>
                            </Table.Td>
                          </Table.Tr>
                        ) : (
                          paginatedItems.map((item) => (
                            <Table.Tr key={item.item_code}>
                              <Table.Td><Text ff="monospace" size="sm">{item.item_code}</Text></Table.Td>
                              <Table.Td style={{ maxWidth: 250 }}>
                                <Tooltip label={item.description} position="top" maw={300}>
                                  <Text truncate style={{ cursor: "help" }}>{item.description}</Text>
                                </Tooltip>
                              </Table.Td>
                              <Table.Td display={{ base: "none", md: "table-cell" }}>
                                <Text size="xs" c="dimmed" truncate style={{ maxWidth: 100 }} title={item.category || "-"}>
                                  {item.category || "-"}
                                </Text>
                              </Table.Td>
                              <Table.Td display={{ base: "none", md: "table-cell" }}>
                                <Text size="xs" c="dimmed" truncate style={{ maxWidth: 120 }} title={item.locations?.name || "-"}>
                                  {item.locations?.name || "-"}
                                </Text>
                              </Table.Td>
                              <Table.Td display={{ base: "none", lg: "table-cell" }}>
                                <Text size="xs" c="dimmed" truncate style={{ maxWidth: 180 }} title={item.vendors?.name || "-"}>
                                  {item.vendors?.name || "-"}
                                </Text>
                              </Table.Td>
                              <Table.Td style={{ textAlign: "center" }}>
                                <ABCBadge curve={item.abc_curve} />
                              </Table.Td>
                              <Table.Td
                                style={{
                                  textAlign: "right",
                                  fontWeight: 700,
                                  color: item.amount === 0
                                    ? "var(--mantine-color-red-filled)"
                                    : isLowStock(item, activeThresholds) && item.amount > 0
                                      ? "var(--mantine-color-yellow-filled)"
                                      : undefined,
                                }}
                              >
                                {item.amount}
                              </Table.Td>
                              <Table.Td display={{ base: "none", lg: "table-cell" }} style={{ textAlign: "right" }}>
                                ${(item.amount * item.unit_value).toFixed(2)}
                              </Table.Td>
                              <Table.Td>
                                <Group gap={4}>
                                  <Tooltip label="Generate QR Code">
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      color="blue"
                                      onClick={() => {
                                        setQrItem(item);
                                        setQrDialogOpen(true);
                                          sourcePage: "manage",
                                          itemCode: item.item_code,
                                        });
                                      }}
                                    >
                                      <QrCode size={16} />
                                    </Button>
                                  </Tooltip>
                                  {canWrite && (
                                    <>
                                      <Tooltip label="Restock">
                                        <Button
                                          variant="subtle"
                                          size="xs"
                                          p={4}
                                          color="green"
                                          onClick={() => {
                                            setRestockingItem(item);
                                            setRestockDialogOpen(true);
                                          }}
                                        >
                                          <RefreshCw size={16} />
                                        </Button>
                                      </Tooltip>
                                      <Tooltip label="Edit">
                                        <Button
                                          variant="subtle"
                                          size="xs"
                                          p={4}
                                          onClick={() => {
                                            setEditingItem(item);
                                            setItemDialogOpen(true);
                                          }}
                                        >
                                          <Pencil size={16} />
                                        </Button>
                                      </Tooltip>
                                      <Tooltip label="Delete">
                                        <Button
                                          variant="subtle"
                                          size="xs"
                                          p={4}
                                          color="red"
                                          onClick={() =>
                                            setDeleteConfirm({
                                              type: "item",
                                              id: item.item_code,
                                              name: item.description,
                                            })
                                          }
                                        >
                                          <Trash2 size={16} />
                                        </Button>
                                      </Tooltip>
                                    </>
                                  )}
                                </Group>
                              </Table.Td>
                            </Table.Tr>
                          ))
                        )}
                      </Table.Tbody>
                    </Table>
                  </div>

                  {!itemsLoading && filteredItems && (
                    <PageNavigation
                      totalItems={totalFilteredItems}
                      page={itemsPage}
                      pageSize={itemsPageSize}
                      onPageChange={setItemsPage}
                      itemLabel="items"
                    />
                  )}
                </Card.Section>
              </Card>
            </Stack>
          </Tabs.Panel>

          {/* Categories Tab */}
          <Tabs.Panel value="categories">
            <Stack gap="sm">
              <Flex justify="flex-end">
                <PageSizeSelector
                  pageSize={categoriesPageSize}
                  onPageSizeChange={(size) => {
                    setCategoriesPageSize(size);
                    setCategoriesPage(1);
                  }}
                />
              </Flex>

              <Card withBorder className="glass-card">
                <Card.Section p="md">
                  <Flex direction={{ base: "column", sm: "row" }} align={{ base: "stretch", sm: "center" }} justify="space-between" gap="sm">
                    <Text fw={600} size="lg">Categories</Text>
                    <Button
                      size="xs"
                      fullWidth={{ base: true, sm: false }}
                      disabled={!canWrite}
                      onClick={() => {
                        setEditingCategory(undefined);
                        setCategoryDialogOpen(true);
                      }}
                      leftSection={<Plus size={16} />}
                    >
                      Add Category
                    </Button>
                  </Flex>
                </Card.Section>
                <Card.Section p="md" pt={0}>
                  <div style={{ overflowX: "auto" }}>
                    <Table striped highlightOnHover>
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>Category Name</Table.Th>
                          <Table.Th style={{ width: 96 }} />
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {categoriesLoading ? (
                          Array.from({ length: 3 }).map((_, i) => (
                            <Table.Tr key={i}>
                              <Table.Td><Skeleton height={16} width={128} /></Table.Td>
                              <Table.Td><Skeleton height={32} width={64} /></Table.Td>
                            </Table.Tr>
                          ))
                        ) : totalCategories === 0 ? (
                          <Table.Tr>
                            <Table.Td colSpan={2} style={{ textAlign: "center", padding: "32px 0" }}>
                              <Text c="dimmed">No categories yet</Text>
                            </Table.Td>
                          </Table.Tr>
                        ) : (
                          paginatedCategories.map((cat) => (
                            <Table.Tr key={cat.id}>
                              <Table.Td><Text fw={500}>{cat.name}</Text></Table.Td>
                              <Table.Td>
                                {canWrite && (
                                  <Group gap={4}>
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      onClick={() => {
                                        setEditingCategory(cat);
                                        setCategoryDialogOpen(true);
                                      }}
                                    >
                                      <Pencil size={16} />
                                    </Button>
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      color="red"
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: "category",
                                          id: cat.id,
                                          name: cat.name,
                                        })
                                      }
                                    >
                                      <Trash2 size={16} />
                                    </Button>
                                  </Group>
                                )}
                              </Table.Td>
                            </Table.Tr>
                          ))
                        )}
                      </Table.Tbody>
                    </Table>
                  </div>

                  {!categoriesLoading && categories && (
                    <PageNavigation
                      totalItems={totalCategories}
                      page={categoriesPage}
                      pageSize={categoriesPageSize}
                      onPageChange={setCategoriesPage}
                      itemLabel="categories"
                    />
                  )}
                </Card.Section>
              </Card>
            </Stack>
          </Tabs.Panel>

          {/* Projects Tab */}
          <Tabs.Panel value="projects">
            <Stack gap="sm">
              <Flex justify="flex-end">
                <PageSizeSelector
                  pageSize={projectsPageSize}
                  onPageSizeChange={(size) => {
                    setProjectsPageSize(size);
                    setProjectsPage(1);
                  }}
                />
              </Flex>

              <Card withBorder className="glass-card">
                <Card.Section p="md">
                  <Flex direction={{ base: "column", sm: "row" }} align={{ base: "stretch", sm: "center" }} justify="space-between" gap="sm">
                    <Text fw={600} size="lg">{projectLabel || "Projects"}</Text>
                    <Button
                      size="xs"
                      fullWidth={{ base: true, sm: false }}
                      disabled={!canWrite}
                      onClick={() => {
                        setEditingProject(undefined);
                        setProjectDialogOpen(true);
                      }}
                      leftSection={<Plus size={16} />}
                    >
                      Add {projectLabel || "Project"}
                    </Button>
                  </Flex>
                </Card.Section>
                <Card.Section p="md" pt={0}>
                  <Group gap="sm" mb="md">
                    <Switch
                      id="active_only_projects"
                      checked={activeOnlyProjects}
                      onChange={(e) => setActiveOnlyProjects(e.currentTarget.checked)}
                    />
                    <Text component="label" htmlFor="active_only_projects" size="sm" fw={500} style={{ cursor: "pointer" }}>
                      Show only active
                    </Text>
                  </Group>

                  <div style={{ overflowX: "auto" }}>
                    <Table striped highlightOnHover>
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>{projectLabel || "Project"} Name</Table.Th>
                          <Table.Th style={{ width: 140 }}>Status</Table.Th>
                          <Table.Th style={{ width: 96 }} />
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {projectsLoading ? (
                          Array.from({ length: 3 }).map((_, i) => (
                            <Table.Tr key={i}>
                              <Table.Td><Skeleton height={16} width={128} /></Table.Td>
                              <Table.Td><Skeleton height={24} width={80} /></Table.Td>
                              <Table.Td><Skeleton height={32} width={64} /></Table.Td>
                            </Table.Tr>
                          ))
                        ) : totalProjects === 0 ? (
                          <Table.Tr>
                            <Table.Td colSpan={3} style={{ textAlign: "center", padding: "32px 0" }}>
                              <Text c="dimmed">No {projectLabel || "projects"} yet</Text>
                            </Table.Td>
                          </Table.Tr>
                        ) : (
                          paginatedProjects.map((project) => {
                            const isActive = project.is_active !== false;
                            return (
                            <Table.Tr key={project.project_id}>
                              <Table.Td><Text fw={500}>{project.project_name}</Text></Table.Td>
                              <Table.Td>
                                <Badge
                                  variant={isActive ? "outline" : "light"}
                                  size="xs"
                                  color={isActive ? "green" : "gray"}
                                >
                                  {isActive ? "Active" : "Inactive"}
                                </Badge>
                              </Table.Td>
                              <Table.Td>
                                <Group gap={4}>
                                  {canWrite && (
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      onClick={() => {
                                        setEditingProject(project);
                                        setProjectDialogOpen(true);
                                      }}
                                    >
                                      <Pencil size={16} />
                                    </Button>
                                  )}
                                  <Tooltip label={`Export ${project.project_name} items`}>
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      color="blue"
                                      onClick={() => handleExportProjectItems(project)}
                                    >
                                      <Download size={16} />
                                    </Button>
                                  </Tooltip>
                                  {canWrite && (
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      color="red"
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: "project",
                                          id: project.project_id,
                                          name: project.project_name,
                                        })
                                      }
                                    >
                                      <Trash2 size={16} />
                                    </Button>
                                  )}
                                </Group>
                              </Table.Td>
                            </Table.Tr>
                          );
                          })
                        )}
                      </Table.Tbody>
                    </Table>
                  </div>

                  {!projectsLoading && projects && (
                    <PageNavigation
                      totalItems={totalProjects}
                      page={projectsPage}
                      pageSize={projectsPageSize}
                      onPageChange={setProjectsPage}
                      itemLabel={(projectLabel || "projects").toLowerCase()}
                    />
                  )}
                </Card.Section>
              </Card>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="vendors">
            <Stack gap="sm">
              <Flex justify="flex-end">
                <PageSizeSelector
                  pageSize={vendorsPageSize}
                  onPageSizeChange={(size) => {
                    setVendorsPageSize(size);
                    setVendorsPage(1);
                  }}
                />
              </Flex>

              <Card withBorder className="glass-card">
                <Card.Section p="md">
                  <Flex direction={{ base: "column", sm: "row" }} align={{ base: "stretch", sm: "center" }} justify="space-between" gap="sm">
                    <Text fw={600} size="lg">Vendors</Text>
                    <Button
                      size="xs"
                      fullWidth={{ base: true, sm: false }}
                      disabled={!canWrite}
                      onClick={() => {
                        setEditingVendor(undefined);
                        setVendorDialogOpen(true);
                      }}
                      leftSection={<Plus size={16} />}
                    >
                      Add Vendor
                    </Button>
                  </Flex>
                </Card.Section>
                <Card.Section p="md" pt={0}>
                  <div style={{ overflowX: "auto" }}>
                    <Table striped highlightOnHover>
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th style={{ width: 240 }}>Vendor Name</Table.Th>
                          <Table.Th>Contact Info</Table.Th>
                          <Table.Th style={{ width: 120, textAlign: "center" }}>Items</Table.Th>
                          <Table.Th style={{ width: 100 }} />
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {vendorsLoading ? (
                          Array.from({ length: 3 }).map((_, i) => (
                            <Table.Tr key={i}>
                              <Table.Td><Skeleton height={16} width={160} /></Table.Td>
                              <Table.Td><Skeleton height={16} width={224} /></Table.Td>
                              <Table.Td><Skeleton height={16} width={40} mx="auto" /></Table.Td>
                              <Table.Td><Skeleton height={32} width={80} /></Table.Td>
                            </Table.Tr>
                          ))
                        ) : totalVendors === 0 ? (
                          <Table.Tr>
                            <Table.Td colSpan={4} style={{ textAlign: "center", padding: "32px 0" }}>
                              <Text c="dimmed">No vendors yet</Text>
                            </Table.Td>
                          </Table.Tr>
                        ) : (
                          paginatedVendors.map((vendor) => (
                            <Table.Tr key={vendor.id}>
                              <Table.Td><Text fw={500}>{vendor.name}</Text></Table.Td>
                              <Table.Td>
                                <Text c="dimmed">{vendor.contact_info || "—"}</Text>
                              </Table.Td>
                              <Table.Td style={{ textAlign: "center" }}>
                                {vendorUsageCounts.get(vendor.id) || 0}
                              </Table.Td>
                              <Table.Td>
                                {canWrite && (
                                  <Group gap={4}>
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      onClick={() => {
                                        setEditingVendor(vendor);
                                        setVendorDialogOpen(true);
                                      }}
                                    >
                                      <Pencil size={16} />
                                    </Button>
                                    <Button
                                      variant="subtle"
                                      size="xs"
                                      p={4}
                                      color="red"
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: "vendor",
                                          id: vendor.id,
                                          name: vendor.name,
                                        })
                                      }
                                    >
                                      <Trash2 size={16} />
                                    </Button>
                                  </Group>
                                )}
                              </Table.Td>
                            </Table.Tr>
                          ))
                        )}
                      </Table.Tbody>
                    </Table>
                  </div>

                  {!vendorsLoading && vendors && (
                    <PageNavigation
                      totalItems={totalVendors}
                      page={vendorsPage}
                      pageSize={vendorsPageSize}
                      onPageChange={setVendorsPage}
                      itemLabel="vendors"
                    />
                  )}
                </Card.Section>
              </Card>
            </Stack>
          </Tabs.Panel>
        </Tabs>

        {/* Item Dialog */}
        <Modal
          opened={itemDialogOpen}
          onClose={() => setItemDialogOpen(false)}
          title={editingItem ? "Edit Item" : "Add New Item"}
          size="lg"
          styles={{ body: { maxHeight: "calc(90vh - 80px)", overflowY: "auto" } }}
        >
          <ItemForm
            item={editingItem}
            categories={categories}
            vendors={vendors}
            onSubmit={(data) => {
              if (editingItem) {
                const updatedFieldCount = Object.entries(data).filter(([field, value]) => {
                  const previousValue = editingItem[field as keyof Item];
                  return previousValue !== value;
                }).length;
                updateItem.mutate(
                  { ...data, original_item_code: editingItem.item_code },
                  {
                    onSuccess: () => {
                    },
                  }
                );
              } else {
                createItem.mutate(data);
              }
            }}
            onClose={() => setItemDialogOpen(false)}
          />
        </Modal>

        {/* Category Dialog */}
        <Modal
          opened={categoryDialogOpen}
          onClose={() => setCategoryDialogOpen(false)}
          title={editingCategory ? "Edit Category" : "Add New Category"}
        >
          <CategoryForm
            category={editingCategory}
            onSubmit={(name) => {
              if (editingCategory) {
                updateCategory.mutate(
                  { id: editingCategory.id, name },
                  {
                    onSuccess: () => {
                    },
                  }
                );
              } else {
                createCategory.mutate(name, {
                  onSuccess: () => {
                  },
                });
              }
            }}
            onClose={() => setCategoryDialogOpen(false)}
          />
        </Modal>

        {/* Project Dialog */}
        <Modal
          opened={projectDialogOpen}
          onClose={() => setProjectDialogOpen(false)}
          title={editingProject ? `Edit ${projectLabel || "Project"}` : `Add New ${projectLabel || "Project"}`}
        >
          <ProjectForm
            project={editingProject}
            projectLabel={projectLabel}
            onSubmit={(data) => {
              if (editingProject) {
                updateProject.mutate(
                  { ...data, project_id: editingProject.project_id },
                  {
                    onSuccess: () => {
                    },
                  }
                );
              } else {
                createProject.mutate(data, {
                  onSuccess: () => {
                  },
                });
              }
            }}
            onClose={() => setProjectDialogOpen(false)}
          />
        </Modal>

        {/* Vendor Dialog */}
        <Modal
          opened={vendorDialogOpen}
          onClose={() => setVendorDialogOpen(false)}
          title={editingVendor ? "Edit Vendor" : "Add New Vendor"}
        >
          <VendorForm
            vendor={editingVendor}
            onSubmit={(data) => {
              if (editingVendor) {
                updateVendor.mutate(
                  { id: editingVendor.id, ...data },
                  {
                    onSuccess: () => {
                    },
                  }
                );
              } else {
                createVendor.mutate(data, {
                  onSuccess: () => {
                  },
                });
              }
            }}
            onClose={() => setVendorDialogOpen(false)}
          />
        </Modal>

        {/* Restock Dialog */}
        <Modal
          opened={restockDialogOpen}
          onClose={() => setRestockDialogOpen(false)}
          title="Restock Item"
        >
          {restockingItem && (
            <RestockForm
              item={restockingItem}
              onSubmit={handleRestock}
              onClose={() => setRestockDialogOpen(false)}
            />
          )}
        </Modal>

        {/* Delete Confirmation */}
        <Modal
          opened={!!deleteConfirm}
          onClose={() => setDeleteConfirm(null)}
          title="Are you sure?"
          size="sm"
        >
          <Stack gap="md">
            <Text>
              This will permanently delete "{deleteConfirm?.name}". This action cannot be undone.
            </Text>
            <Flex justify="flex-end" gap="xs">
              <Button variant="outline" onClick={() => setDeleteConfirm(null)}>
                Cancel
              </Button>
              <Button color="red" onClick={handleDeleteConfirm}>
                Delete
              </Button>
            </Flex>
          </Stack>
        </Modal>

        {/* Item QR Code Dialog */}
        <QRCodeDialog
          open={qrDialogOpen}
          onOpenChange={setQrDialogOpen}
          qrValue={qrItem ? `Item code: ${qrItem.item_code}` : undefined}
          title={qrItem?.item_code}
          subtitle={qrItem?.description}
        />
      </Stack>
    </div>
  );
}