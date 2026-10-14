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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { exportProjectItemsToExcel } from "@/lib/exportExcel";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useCanWrite } from "@/hooks/useCanWrite";
import { getPlanLimitsSnapshot, isItemLimitReached } from "@/lib/planLimits";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";
import {
  trackCategoryCreated,
  trackExportRequested,
  trackItemDeleted,
  trackItemUpdated,
  trackProjectCreated,
  trackQRCodeGenerated,
  trackSearchPerformed,
  trackCategoryDeleted,
  trackCategoryUpdated,
  trackItemRestocked,
  trackProjectDeleted,
  trackProjectItemsExported,
  trackProjectUpdated,
  trackVendorCreated,
  trackVendorUpdated,
} from "@/lib/analytics";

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
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="item_code">Item Code *</Label>
          <Input
            id="item_code"
            value={formData.item_code}
            onChange={(e) => setFormData((f) => ({ ...f, item_code: e.target.value }))}
            required
          />
        </div>
        <div>
          <Label htmlFor="vendor_code">Vendor Code</Label>
          <Input
            id="vendor_code"
            value={formData.vendor_code}
            onChange={(e) => setFormData((f) => ({ ...f, vendor_code: e.target.value }))}
          />
        </div>
      </div>

      <div>
        <Label htmlFor="description">Description *</Label>
        <Input
          id="description"
          value={formData.description}
          onChange={(e) => setFormData((f) => ({ ...f, description: e.target.value }))}
          required
        />
      </div>

      <div>
        <Label htmlFor="vendor_id">Vendor</Label>
        <Select
          value={formData.vendor_id || "__none__"}
          onValueChange={(value) =>
            setFormData((f) => ({ ...f, vendor_id: value === "__none__" ? null : value }))
          }
        >
          <SelectTrigger id="vendor_id">
            <SelectValue placeholder="Select vendor" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">No vendor</SelectItem>
            {vendors?.map((vendor) => (
              <SelectItem key={vendor.id} value={vendor.id}>
                {vendor.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
 <div>
 <Label htmlFor="location_id">Location</Label>
 <Select
 value={formData.location_id || "__none__"}
 onValueChange={(value) =>
 setFormData((f) => ({ ...f, location_id: value === "__none__" ? null : value }))
 }
 >
 <SelectTrigger id="location_id">
 <SelectValue placeholder="Select location" />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="__none__">No location</SelectItem>
 {locations?.map((loc) => (
 <SelectItem key={loc.id} value={loc.id}>
 {loc.name}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="category">Category</Label>
          <Select
            value={formData.category}
            onValueChange={(value) => setFormData((f) => ({ ...f, category: value }))}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {categories?.map((cat) => (
                <SelectItem key={cat.id} value={cat.name}>{cat.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="abc_curve">ABC Classification</Label>
          <Select
            value={formData.abc_curve}
            onValueChange={(value) => setFormData((f) => ({ ...f, abc_curve: value as ABCClassification }))}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="A">A - High Priority</SelectItem>
              <SelectItem value="B">B - Medium Priority</SelectItem>
              <SelectItem value="C">C - Low Priority</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {/* Show Initial Quantity for new items, Current Amount for editing */}
        {item ? (
          <div>
            <Label htmlFor="amount">Current Quantity</Label>
            <Input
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
          </div>
        ) : (
          <div>
            <Label htmlFor="initial_quantity">Initial Quantity *</Label>
            <Input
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
          </div>
        )}
        <div>
          <Label htmlFor="optimal_inventory">Optimal Inventory</Label>
          <Input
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
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {item ? (
          <div>
            <Label htmlFor="initial_quantity">Initial Quantity</Label>
            <Input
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
          </div>
        ) : null}
        <div>
          <Label htmlFor="unit_value">Unit Value ($)</Label>
          <Input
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
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{item ? "Update" : "Create"}</Button>
      </div>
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <p className="text-sm text-muted-foreground mb-4">
          Restocking: <strong>{item.description}</strong>
          <br />
          Current stock: <strong>{item.amount}</strong> units
          <br />
          Total restocked: <strong>{item.restock_level || 0}</strong> units
        </p>
        <Label htmlFor="restock_qty">Quantity to Add</Label>
        <Input
          id="restock_qty"
          type="number"
          min="1"
          value={quantity}
          onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
          required
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" className="bg-green-600 hover:bg-green-700">
          <RefreshCw className="h-4 w-4 mr-2" />
          Restock +{quantity}
        </Button>
      </div>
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="category_name">Category Name</Label>
        <Input
          id="category_name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{category ? "Update" : "Create"}</Button>
      </div>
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="vendor_name">Vendor Name</Label>
        <Input
          id="vendor_name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>
      <div>
        <Label htmlFor="vendor_contact_info">Contact Info</Label>
        <Input
          id="vendor_contact_info"
          value={contactInfo}
          onChange={(e) => setContactInfo(e.target.value)}
          placeholder="Phone, email, or address"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{vendor ? "Update" : "Create"}</Button>
      </div>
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="project_name">{label} Name</Label>
        <Input
          id="project_name"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          required
        />
      </div>
      <div className="space-y-2 rounded-md border border-border/60 p-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="project_is_active" className="cursor-pointer text-sm font-medium">
            Active
          </Label>
          <Switch
            id="project_is_active"
            checked={projectIsActive}
            onCheckedChange={setProjectIsActive}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Only active {label.toLowerCase()} entries appear in Scanner checkout selection.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{project ? "Update" : "Create"}</Button>
      </div>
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>QR Code</DialogTitle>
        </DialogHeader>
        {qrValue && (
          <div className="flex flex-col items-center space-y-4">
            <div className="bg-white p-4 rounded-lg border">
              <QRCodeCanvas
                ref={qrRef}
                value={qrValue}
                size={200}
                level="M"
                includeMargin={false}
              />
            </div>
            <div className="text-center">
              <p className="font-mono font-bold text-lg">{title}</p>
              {subtitle && <p className="text-muted-foreground text-sm">{subtitle}</p>}
            </div>
            <Button
              onClick={handlePrint}
              className="w-full"
              disabled={!qrDataUrl}
            >
              <QrCode className="h-4 w-4 mr-2" />
              Print QR Code
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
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
        const snapshot = await getPlanLimitsSnapshot();
        const reached = isItemLimitReached(snapshot);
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
      trackSearchPerformed({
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
          trackItemDeleted({ itemCount: 1 });
        },
      });
    } else if (deleteConfirm.type === "project") {
      deleteProject.mutate(deleteConfirm.id, {
        onSuccess: () => {
          trackProjectDeleted({ projectId: deleteConfirm.id });
        },
      });
    } else if (deleteConfirm.type === "category") {
      deleteCategory.mutate(deleteConfirm.id, {
        onSuccess: () => {
          trackCategoryDeleted({ categoryId: deleteConfirm.id });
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
          trackItemRestocked({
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
      toast.error(`Failed to export ${project.project_name}: ${error.message}`);
      return;
    }

    if (!data || data.length === 0) {
      toast.error(`No items found for ${project.project_name}`);
      return;
    }

    trackProjectItemsExported({
      projectName: project.project_name,
      itemCount: data.length,
    });
    trackExportRequested({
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
      className={cn(
        "font-bold text-xs",
        curve === "A" && "border-destructive text-destructive",
        curve === "B" && "border-warning text-warning",
        curve === "C" && "border-muted-foreground"
      )}
    >
      {curve}
    </Badge>
  );

  return (
    <TooltipProvider>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold gradient-text">Management</h1>
          <p className="text-muted-foreground">Add and edit inventory data</p>
        </div>

        <Tabs defaultValue="items" className="space-y-4">
          <TabsList className="grid w-full grid-cols-4 gap-1 p-1">
            <TabsTrigger value="items" className="flex min-w-0 items-center justify-center gap-2 px-2">
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline">Items</span>
            </TabsTrigger>
            <TabsTrigger value="categories" className="flex min-w-0 items-center justify-center gap-2 px-2">
              <Tag className="h-4 w-4" />
              <span className="hidden sm:inline">Categories</span>
            </TabsTrigger>
            <TabsTrigger value="projects" className="flex min-w-0 items-center justify-center gap-2 px-2">
              <FolderKanban className="h-4 w-4" />
              <span className="hidden sm:inline">{projectLabel || "Projects"}</span>
            </TabsTrigger>
            <TabsTrigger value="vendors" className="flex min-w-0 items-center justify-center gap-2 px-2">
              <Truck className="h-4 w-4" />
              <span className="hidden sm:inline">Vendors</span>
            </TabsTrigger>
          </TabsList>

          {/* Items Tab */}
          <TabsContent value="items">
            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {!itemsLoading && filteredItems ? (
                  <p className="text-sm text-muted-foreground">
                    Showing {filteredItems.length} of {items?.length ?? 0} items
                  </p>
                ) : (
                  <div />
                )}
                <PageSizeSelector
                  pageSize={itemsPageSize}
                  onPageSizeChange={(size) => {
                    setItemsPageSize(size);
                    setItemsPage(1);
                  }}
                  className="justify-end"
                />
              </div>

              <Card className="glass-card">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle>Inventory Items</CardTitle>
                  <Dialog open={itemDialogOpen} onOpenChange={setItemDialogOpen}>
                    <DialogTrigger asChild>
                      <Button
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={itemLimitReached || !canWrite}
                        onClick={() => {
                          if (itemLimitReached) {
                            toast.error(itemLimitMessage || "Plan item limit reached. Upgrade to add more items.");
                            return;
                          }
                          setEditingItem(undefined);
                          setItemDialogOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Item
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[90vh] overflow-visible p-4 sm:w-full sm:p-6">
                      <DialogHeader>
                        <DialogTitle>{editingItem ? "Edit Item" : "Add New Item"}</DialogTitle>
                      </DialogHeader>
                      <div className="max-h-[calc(90vh-80px)] overflow-y-auto overflow-x-visible px-1 py-2 sm:px-3 sm:py-3 w-full">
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
                                  trackItemUpdated({ fieldCount: Math.max(1, updatedFieldCount) });
                                },
                              }
                            );
                            } else {
                              createItem.mutate(data);
                            }
                          }}
                          onClose={() => setItemDialogOpen(false)}
                        />
                      </div>
                    </DialogContent>
                  </Dialog>
                </CardHeader>
              <CardContent>
                {itemLimitReached && (
                  <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                    {itemLimitMessage}
                  </div>
                )}

                {/* Search bar */}
                <div className="relative mb-4">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search by code, description, or vendor code..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-10 pr-10"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[120px]">Code</TableHead>
                        <TableHead className="min-w-[250px] w-[40%]">Description</TableHead>
                        <TableHead className="hidden md:table-cell w-[160px]">Category</TableHead>
 <TableHead className="hidden md:table-cell w-[120px]">Location</TableHead>
                        <TableHead className="hidden lg:table-cell w-[180px]">Vendor</TableHead>
                        <TableHead className="text-center w-[50px]">ABC</TableHead>
                        <TableHead className="text-right w-[60px]">Qty</TableHead>
                        <TableHead className="text-right hidden lg:table-cell w-[100px]">Value</TableHead>
                        <TableHead className="w-[120px]" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {itemsLoading ? (
                        Array.from({ length: 3 }).map((_, i) => (
                          <TableRow key={i}>
                            <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-full" /></TableCell>
 <TableCell className="hidden md:table-cell"><Skeleton className="h-4 w-16" /></TableCell>
                            <TableCell className="hidden md:table-cell"><Skeleton className="h-4 w-16" /></TableCell>
                            <TableCell className="hidden lg:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                            <TableCell><Skeleton className="h-6 w-8 mx-auto" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-12 ml-auto" /></TableCell>
                            <TableCell className="hidden lg:table-cell"><Skeleton className="h-4 w-16 ml-auto" /></TableCell>
                            <TableCell><Skeleton className="h-8 w-24" /></TableCell>
                          </TableRow>
                        ))
                      ) : totalFilteredItems === 0 ? (
                        <TableRow>
 <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                            {search ? "No items match your search" : "No items yet"}
                          </TableCell>
                        </TableRow>
                      ) : (
                        paginatedItems.map((item) => (
                          <TableRow key={item.item_code}>
                            <TableCell className="font-mono text-sm">{item.item_code}</TableCell>
                            <TableCell className="max-w-[250px]">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="block truncate cursor-help">
                                    {item.description}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="max-w-[300px]">
                                  <p>{item.description}</p>
                                </TooltipContent>
                              </Tooltip>
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-xs text-muted-foreground truncate max-w-[100px]" title={item.category || "-"}>
                              {item.category || "-"}
 <TableCell className="hidden md:table-cell text-xs text-muted-foreground truncate max-w-[120px]" title={item.locations?.name || "-"}>
 {item.locations?.name || "-"}
 </TableCell>
                            <TableCell className="hidden lg:table-cell text-xs text-muted-foreground truncate max-w-[180px]" title={item.vendors?.name || "-"}>
                              {item.vendors?.name || "-"}
                            </TableCell>
                            <TableCell className="text-center">
                              <ABCBadge curve={item.abc_curve} />
                            </TableCell>
                            <TableCell
                              className={cn(
                                "text-right font-bold",
                                item.amount === 0 && "text-destructive",
                                isLowStock(item, activeThresholds) && item.amount > 0 && "text-warning"
                              )}
                            >
                              {item.amount}
                            </TableCell>
                            <TableCell className="text-right hidden lg:table-cell">
                              ${(item.amount * item.unit_value).toFixed(2)}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-blue-500 hover:text-blue-600 hover:bg-blue-500/10"
                                  onClick={() => {
                                    setQrItem(item);
                                    setQrDialogOpen(true);
                                    trackQRCodeGenerated({
                                      sourcePage: "manage",
                                      itemCode: item.item_code,
                                    });
                                  }}
                                  title="Generate QR Code"
                                >
                                  <QrCode className="h-4 w-4" />
                                </Button>
                                {canWrite && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-green-500 hover:text-green-600 hover:bg-green-500/10"
                                      onClick={() => {
                                        setRestockingItem(item);
                                        setRestockDialogOpen(true);
                                      }}
                                      title="Restock"
                                    >
                                      <RefreshCw className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8"
                                      onClick={() => {
                                        setEditingItem(item);
                                        setItemDialogOpen(true);
                                      }}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-destructive"
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: "item",
                                          id: item.item_code,
                                          name: item.description,
                                        })
                                      }
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {!itemsLoading && filteredItems && (
                  <PageNavigation
                    className="mt-4"
                    totalItems={totalFilteredItems}
                    page={itemsPage}
                    pageSize={itemsPageSize}
                    onPageChange={setItemsPage}
                    itemLabel="items"
                  />
                )}
              </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Categories Tab */}
          <TabsContent value="categories">
            <div className="space-y-3">
              <div className="flex justify-end">
                <PageSizeSelector
                  pageSize={categoriesPageSize}
                  onPageSizeChange={(size) => {
                    setCategoriesPageSize(size);
                    setCategoriesPage(1);
                  }}
                  className="justify-end"
                />
              </div>

              <Card className="glass-card">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle>Categories</CardTitle>
                  <Dialog open={categoryDialogOpen} onOpenChange={setCategoryDialogOpen}>
                    <DialogTrigger asChild>
                      <Button
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={!canWrite}
                        onClick={() => {
                          setEditingCategory(undefined);
                          setCategoryDialogOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Category
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>{editingCategory ? "Edit Category" : "Add New Category"}</DialogTitle>
                      </DialogHeader>
                      <CategoryForm
                        category={editingCategory}
                        onSubmit={(name) => {
                          if (editingCategory) {
                            updateCategory.mutate(
                              { id: editingCategory.id, name },
                              {
                                onSuccess: () => {
                                  trackCategoryUpdated({ categoryId: editingCategory.id });
                                },
                              }
                            );
                          } else {
                            createCategory.mutate(name, {
                              onSuccess: () => {
                                trackCategoryCreated();
                              },
                            });
                          }
                        }}
                        onClose={() => setCategoryDialogOpen(false)}
                      />
                    </DialogContent>
                  </Dialog>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Category Name</TableHead>
                          <TableHead className="w-24" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {categoriesLoading ? (
                          Array.from({ length: 3 }).map((_, i) => (
                            <TableRow key={i}>
                              <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                              <TableCell><Skeleton className="h-8 w-16" /></TableCell>
                            </TableRow>
                          ))
                        ) : totalCategories === 0 ? (
                          <TableRow>
                            <TableCell colSpan={2} className="text-center py-8 text-muted-foreground">
                              No categories yet
                            </TableCell>
                          </TableRow>
                        ) : (
                          paginatedCategories.map((cat) => (
                            <TableRow key={cat.id}>
                              <TableCell className="font-medium">{cat.name}</TableCell>
                              <TableCell>
                                {canWrite && (
                                  <div className="flex gap-1">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8"
                                      onClick={() => {
                                        setEditingCategory(cat);
                                        setCategoryDialogOpen(true);
                                      }}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-destructive"
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: "category",
                                          id: cat.id,
                                          name: cat.name,
                                        })
                                      }
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                )}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  {!categoriesLoading && categories && (
                    <PageNavigation
                      className="mt-4"
                      totalItems={totalCategories}
                      page={categoriesPage}
                      pageSize={categoriesPageSize}
                      onPageChange={setCategoriesPage}
                      itemLabel="categories"
                    />
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Projects Tab */}
          <TabsContent value="projects">
            <div className="space-y-3">
              <div className="flex justify-end">
                <PageSizeSelector
                  pageSize={projectsPageSize}
                  onPageSizeChange={(size) => {
                    setProjectsPageSize(size);
                    setProjectsPage(1);
                  }}
                  className="justify-end"
                />
              </div>

              <Card className="glass-card">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle>{projectLabel || "Projects"}</CardTitle>
                  <Dialog open={projectDialogOpen} onOpenChange={setProjectDialogOpen}>
                    <DialogTrigger asChild>
                      <Button
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={!canWrite}
                        onClick={() => {
                          setEditingProject(undefined);
                          setProjectDialogOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add {projectLabel || "Project"}
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>
                          {editingProject ? `Edit ${projectLabel || "Project"}` : `Add New ${projectLabel || "Project"}`}
                        </DialogTitle>
                      </DialogHeader>
                      <ProjectForm
                        project={editingProject}
                        projectLabel={projectLabel}
                        onSubmit={(data) => {
                          if (editingProject) {
                            updateProject.mutate(
                              { ...data, project_id: editingProject.project_id },
                              {
                                onSuccess: () => {
                                  trackProjectUpdated({ projectId: editingProject.project_id });
                                },
                              }
                            );
                          } else {
                            createProject.mutate(data, {
                              onSuccess: () => {
                                trackProjectCreated();
                              },
                            });
                          }
                        }}
                        onClose={() => setProjectDialogOpen(false)}
                      />
                    </DialogContent>
                  </Dialog>
                </CardHeader>
                <CardContent>
                  <div className="mb-4 flex items-center gap-3">
                    <Switch
                      id="active_only_projects"
                      checked={activeOnlyProjects}
                      onCheckedChange={setActiveOnlyProjects}
                    />
                    <Label htmlFor="active_only_projects" className="cursor-pointer text-sm font-medium">
                      Show only active
                    </Label>
                  </div>

                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{projectLabel || "Project"} Name</TableHead>
                          <TableHead className="w-[140px]">Status</TableHead>
                          <TableHead className="w-24" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {projectsLoading ? (
                          Array.from({ length: 3 }).map((_, i) => (
                            <TableRow key={i}>
                              <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                              <TableCell><Skeleton className="h-6 w-20" /></TableCell>
                              <TableCell><Skeleton className="h-8 w-16" /></TableCell>
                            </TableRow>
                          ))
                        ) : totalProjects === 0 ? (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                              No {projectLabel || "projects"} yet
                            </TableCell>
                          </TableRow>
                        ) : (
                          paginatedProjects.map((project) => {
                            const isActive = project.is_active !== false;
                            return (
                            <TableRow key={project.project_id}>
                              <TableCell className="font-medium">{project.project_name}</TableCell>
                              <TableCell>
                                <Badge
                                  variant={isActive ? "outline" : "secondary"}
                                  className={cn(
                                    "text-xs",
                                    isActive
                                      ? "border-green-500 text-green-500 bg-green-500/10"
                                      : "text-muted-foreground"
                                  )}
                                >
                                  {isActive ? "Active" : "Inactive"}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div className="flex gap-1">
                                  {canWrite && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8"
                                      onClick={() => {
                                        setEditingProject(project);
                                        setProjectDialogOpen(true);
                                      }}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-blue-500 hover:text-blue-600 hover:bg-blue-500/10"
                                    onClick={() => handleExportProjectItems(project)}
                                    title={`Export ${project.project_name} items`}
                                  >
                                    <Download className="h-4 w-4" />
                                  </Button>
                                  {canWrite && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-destructive"
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: "project",
                                          id: project.project_id,
                                          name: project.project_name,
                                        })
                                      }
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  {!projectsLoading && projects && (
                    <PageNavigation
                      className="mt-4"
                      totalItems={totalProjects}
                      page={projectsPage}
                      pageSize={projectsPageSize}
                      onPageChange={setProjectsPage}
                      itemLabel={(projectLabel || "projects").toLowerCase()}
                    />
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="vendors">
            <div className="space-y-3">
              <div className="flex justify-end">
                <PageSizeSelector
                  pageSize={vendorsPageSize}
                  onPageSizeChange={(size) => {
                    setVendorsPageSize(size);
                    setVendorsPage(1);
                  }}
                  className="justify-end"
                />
              </div>

              <Card className="glass-card">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle>Vendors</CardTitle>
                  <Dialog open={vendorDialogOpen} onOpenChange={setVendorDialogOpen}>
                    <DialogTrigger asChild>
                      <Button
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={!canWrite}
                        onClick={() => {
                          setEditingVendor(undefined);
                          setVendorDialogOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Vendor
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>{editingVendor ? "Edit Vendor" : "Add New Vendor"}</DialogTitle>
                      </DialogHeader>
                      <VendorForm
                        vendor={editingVendor}
                        onSubmit={(data) => {
                          if (editingVendor) {
                            updateVendor.mutate(
                              { id: editingVendor.id, ...data },
                              {
                                onSuccess: () => {
                                  trackVendorUpdated({ vendorId: editingVendor.id });
                                },
                              }
                            );
                          } else {
                            createVendor.mutate(data, {
                              onSuccess: () => {
                                trackVendorCreated({ vendorName: data.name });
                              },
                            });
                          }
                        }}
                        onClose={() => setVendorDialogOpen(false)}
                      />
                    </DialogContent>
                  </Dialog>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[240px]">Vendor Name</TableHead>
                          <TableHead>Contact Info</TableHead>
                          <TableHead className="w-[120px] text-center">Items</TableHead>
                          <TableHead className="w-[100px]" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {vendorsLoading ? (
                          Array.from({ length: 3 }).map((_, i) => (
                            <TableRow key={i}>
                              <TableCell><Skeleton className="h-4 w-40" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-56" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-10 mx-auto" /></TableCell>
                              <TableCell><Skeleton className="h-8 w-20" /></TableCell>
                            </TableRow>
                          ))
                        ) : totalVendors === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                              No vendors yet
                            </TableCell>
                          </TableRow>
                        ) : (
                          paginatedVendors.map((vendor) => (
                            <TableRow key={vendor.id}>
                              <TableCell className="font-medium">{vendor.name}</TableCell>
                              <TableCell className="text-muted-foreground">
                                {vendor.contact_info || "—"}
                              </TableCell>
                              <TableCell className="text-center">
                                {vendorUsageCounts.get(vendor.id) || 0}
                              </TableCell>
                              <TableCell>
                                {canWrite && (
                                  <div className="flex gap-1">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8"
                                      onClick={() => {
                                        setEditingVendor(vendor);
                                        setVendorDialogOpen(true);
                                      }}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-destructive"
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: "vendor",
                                          id: vendor.id,
                                          name: vendor.name,
                                        })
                                      }
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                )}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  {!vendorsLoading && vendors && (
                    <PageNavigation
                      className="mt-4"
                      totalItems={totalVendors}
                      page={vendorsPage}
                      pageSize={vendorsPageSize}
                      onPageChange={setVendorsPage}
                      itemLabel="vendors"
                    />
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        {/* Restock Dialog */}
        <Dialog open={restockDialogOpen} onOpenChange={setRestockDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Restock Item</DialogTitle>
            </DialogHeader>
            {restockingItem && (
              <RestockForm
                item={restockingItem}
                onSubmit={handleRestock}
                onClose={() => setRestockDialogOpen(false)}
              />
            )}
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation */}
        <AlertDialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Are you sure?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete "{deleteConfirm?.name}". This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeleteConfirm}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Item QR Code Dialog */}
        <QRCodeDialog
          open={qrDialogOpen}
          onOpenChange={setQrDialogOpen}
          qrValue={qrItem ? `Item code: ${qrItem.item_code}` : undefined}
          title={qrItem?.item_code}
          subtitle={qrItem?.description}
        />
      </div>
    </TooltipProvider>
  );
}
