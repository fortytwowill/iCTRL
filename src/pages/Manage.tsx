import { useState, useRef, useEffect } from "react";
import { Package, Users, FolderKanban, Plus, Pencil, Trash2, RefreshCw, Tag, QrCode } from "lucide-react";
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
  useCreateItem,
  useUpdateItem,
  useDeleteItem,
  useRestockItem,
  usePersonnel,
  useCreatePersonnel,
  useUpdatePersonnel,
  useDeletePersonnel,
  useProjects,
  useCreateProject,
  useUpdateProject,
  useDeleteProject,
  useCategories,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useABCThresholds,
  useProjectLabel,
} from "@/hooks/useInventory";
import { Item, Personnel, Project, ABCClassification, Category, isLowStock } from "@/types/inventory";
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

// Item Form - Removed Current Quantity, uses only Initial Quantity
function ItemForm({
  item,
  categories,
  onSubmit,
  onClose,
}: {
  item?: Item;
  categories?: Category[];
  onSubmit: (data: Omit<Item, "created_at" | "updated_at">) => void;
  onClose: () => void;
}) {
  const [formData, setFormData] = useState({
    item_code: item?.item_code || "",
    external_item_code: item?.external_item_code || "",
    category: item?.category || "General",
    description: item?.description || "",
    amount: item?.amount || 0,
    initial_quantity: item?.initial_quantity || 0,
    restock_level: item?.restock_level || 0,
    abc_curve: item?.abc_curve || "C" as ABCClassification,
    optimal_inventory: item?.optimal_inventory || 10,
    unit_value: item?.unit_value || 0,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      ...formData,
      // Trim text fields
      item_code: formData.item_code.trim(),
      external_item_code: formData.external_item_code?.trim() || null,
      description: formData.description.trim(),
      // For new items, amount = initial_quantity
      amount: item ? formData.amount : formData.initial_quantity,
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
            disabled={!!item}
          />
        </div>
        <div>
          <Label htmlFor="external_item_code">External Code</Label>
          <Input
            id="external_item_code"
            value={formData.external_item_code}
            onChange={(e) => setFormData((f) => ({ ...f, external_item_code: e.target.value }))}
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
              type="number"
              min="0"
              value={formData.amount}
              onChange={(e) => setFormData((f) => ({ ...f, amount: parseInt(e.target.value) || 0 }))}
            />
          </div>
        ) : (
          <div>
            <Label htmlFor="initial_quantity">Initial Quantity *</Label>
            <Input
              id="initial_quantity"
              type="number"
              min="0"
              value={formData.initial_quantity}
              onChange={(e) => setFormData((f) => ({ ...f, initial_quantity: parseInt(e.target.value) || 0 }))}
              required
            />
          </div>
        )}
        <div>
          <Label htmlFor="optimal_inventory">Optimal Inventory</Label>
          <Input
            id="optimal_inventory"
            type="number"
            min="0"
            value={formData.optimal_inventory}
            onChange={(e) => setFormData((f) => ({ ...f, optimal_inventory: parseInt(e.target.value) || 0 }))}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="unit_value">Unit Value ($)</Label>
          <Input
            id="unit_value"
            type="number"
            min="0"
            step="0.01"
            value={formData.unit_value}
            onChange={(e) => setFormData((f) => ({ ...f, unit_value: parseFloat(e.target.value) || 0 }))}
          />
        </div>
        {item && (
          <div>
            <Label htmlFor="restock_level">Total Restocked</Label>
            <Input
              id="restock_level"
              type="number"
              min="0"
              value={formData.restock_level}
              disabled
              className="bg-muted"
            />
          </div>
        )}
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

// Personnel Form
function PersonnelForm({
  person,
  onSubmit,
  onClose,
}: {
  person?: Personnel;
  onSubmit: (data: Omit<Personnel, "person_id" | "created_at" | "updated_at">) => void;
  onClose: () => void;
}) {
  const [formData, setFormData] = useState({
    name: person?.name || "",
    person_barcode: person?.person_barcode || "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="name">Name</Label>
        <Input
          id="name"
          value={formData.name}
          onChange={(e) => setFormData((f) => ({ ...f, name: e.target.value }))}
          required
        />
      </div>
      <div>
        <Label htmlFor="person_barcode">Badge/Barcode ID</Label>
        <Input
          id="person_barcode"
          value={formData.person_barcode}
          onChange={(e) => setFormData((f) => ({ ...f, person_barcode: e.target.value }))}
          required
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{person ? "Update" : "Create"}</Button>
      </div>
    </form>
  );
}

// Project Form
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
  const [formData, setFormData] = useState({
    project_name: project?.project_name || "",
    project_barcode: project?.project_barcode || "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="project_name">{label} Name</Label>
        <Input
          id="project_name"
          value={formData.project_name}
          onChange={(e) => setFormData((f) => ({ ...f, project_name: e.target.value }))}
          required
        />
      </div>
      <div>
        <Label htmlFor="project_barcode">{label} Barcode</Label>
        <Input
          id="project_barcode"
          value={formData.project_barcode}
          onChange={(e) => setFormData((f) => ({ ...f, project_barcode: e.target.value }))}
          required
        />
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

// QR Code Dialog Component - Generic for Item, Personnel, and Project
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
            <title>Print QR Code - ${title}</title>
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
              <div class="item-code">${title}</div>
              ${subtitle ? `<div class="item-desc">${subtitle}</div>` : ''}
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
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [restockDialogOpen, setRestockDialogOpen] = useState(false);
  const [personDialogOpen, setPersonDialogOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | undefined>();
  const [restockingItem, setRestockingItem] = useState<Item | undefined>();
  const [editingPerson, setEditingPerson] = useState<Personnel | undefined>();
  const [editingProject, setEditingProject] = useState<Project | undefined>();
  const [editingCategory, setEditingCategory] = useState<Category | undefined>();
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: "item" | "person" | "project" | "category";
    id: string;
    name: string;
  } | null>(null);
  const [qrDialogOpen, setQrDialogOpen] = useState(false);
  const [qrItem, setQrItem] = useState<Item | undefined>();
  const [qrPersonDialogOpen, setQrPersonDialogOpen] = useState(false);
  const [qrPerson, setQrPerson] = useState<Personnel | undefined>();
  const [qrProjectDialogOpen, setQrProjectDialogOpen] = useState(false);
  const [qrProject, setQrProject] = useState<Project | undefined>();

  const { data: items, isLoading: itemsLoading } = useItems();
  const { data: personnel, isLoading: personnelLoading } = usePersonnel();
  const { data: projects, isLoading: projectsLoading } = useProjects();
  const { data: categories, isLoading: categoriesLoading } = useCategories();
  const { data: thresholds } = useABCThresholds();
  const { data: projectLabel } = useProjectLabel();

  const createItem = useCreateItem();
  const updateItem = useUpdateItem();
  const deleteItem = useDeleteItem();
  const restockItem = useRestockItem();
  const createPersonnel = useCreatePersonnel();
  const updatePersonnel = useUpdatePersonnel();
  const deletePersonnel = useDeletePersonnel();
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();

  const activeThresholds = thresholds || { A: 30, B: 20, C: 10 };

  const handleDeleteConfirm = () => {
    if (!deleteConfirm) return;
    if (deleteConfirm.type === "item") {
      deleteItem.mutate(deleteConfirm.id);
    } else if (deleteConfirm.type === "person") {
      deletePersonnel.mutate(deleteConfirm.id);
    } else if (deleteConfirm.type === "project") {
      deleteProject.mutate(deleteConfirm.id);
    } else if (deleteConfirm.type === "category") {
      deleteCategory.mutate(deleteConfirm.id);
    }
    setDeleteConfirm(null);
  };

  const handleRestock = (quantity: number) => {
    if (restockingItem) {
      restockItem.mutate({
        item_code: restockingItem.item_code,
        quantity,
      });
    }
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
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="items" className="flex items-center gap-2">
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline">Items</span>
            </TabsTrigger>
            <TabsTrigger value="categories" className="flex items-center gap-2">
              <Tag className="h-4 w-4" />
              <span className="hidden sm:inline">Categories</span>
            </TabsTrigger>
            <TabsTrigger value="personnel" className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Personnel</span>
            </TabsTrigger>
            <TabsTrigger value="projects" className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4" />
              <span className="hidden sm:inline">{projectLabel || "Projects"}</span>
            </TabsTrigger>
          </TabsList>

          {/* Items Tab */}
          <TabsContent value="items">
            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Inventory Items</CardTitle>
                <Dialog open={itemDialogOpen} onOpenChange={setItemDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingItem(undefined);
                        setItemDialogOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Add Item
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl max-h-[90vh] overflow-visible p-6">
                    <DialogHeader>
                      <DialogTitle>{editingItem ? "Edit Item" : "Add New Item"}</DialogTitle>
                    </DialogHeader>
                    <div className="overflow-y-auto max-h-[calc(90vh-80px)] pr-2 w-full">
                      <ItemForm
                        item={editingItem}
                        categories={categories}
                        onSubmit={(data) => {
                          if (editingItem) {
                            updateItem.mutate({ ...data, item_code: editingItem.item_code });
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
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[120px]">Code</TableHead>
                        <TableHead className="min-w-[250px] w-[40%]">Description</TableHead>
                        <TableHead className="hidden md:table-cell w-[180px]">Category</TableHead>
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
                            <TableCell><Skeleton className="h-6 w-8 mx-auto" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-12 ml-auto" /></TableCell>
                            <TableCell className="hidden lg:table-cell"><Skeleton className="h-4 w-16 ml-auto" /></TableCell>
                            <TableCell><Skeleton className="h-8 w-24" /></TableCell>
                          </TableRow>
                        ))
                      ) : items?.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                            No items yet
                          </TableCell>
                        </TableRow>
                      ) : (
                        items?.map((item) => (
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
                            <TableCell className="hidden md:table-cell">
                              <Badge variant="secondary" className="text-xs">{item.category}</Badge>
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
                                  }}
                                  title="Generate QR Code"
                                >
                                  <QrCode className="h-4 w-4" />
                                </Button>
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
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Categories Tab */}
          <TabsContent value="categories">
            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Categories</CardTitle>
                <Dialog open={categoryDialogOpen} onOpenChange={setCategoryDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      size="sm"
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
                          updateCategory.mutate({ id: editingCategory.id, name });
                        } else {
                          createCategory.mutate(name);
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
                      ) : categories?.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={2} className="text-center py-8 text-muted-foreground">
                            No categories yet
                          </TableCell>
                        </TableRow>
                      ) : (
                        categories?.map((cat) => (
                          <TableRow key={cat.id}>
                            <TableCell className="font-medium">{cat.name}</TableCell>
                            <TableCell>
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
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Personnel Tab */}
          <TabsContent value="personnel">
            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Personnel</CardTitle>
                <Dialog open={personDialogOpen} onOpenChange={setPersonDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingPerson(undefined);
                        setPersonDialogOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Add Person
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{editingPerson ? "Edit Person" : "Add New Person"}</DialogTitle>
                    </DialogHeader>
                    <PersonnelForm
                      person={editingPerson}
                      onSubmit={(data) => {
                        if (editingPerson) {
                          updatePersonnel.mutate({ ...data, person_id: editingPerson.person_id });
                        } else {
                          createPersonnel.mutate(data);
                        }
                      }}
                      onClose={() => setPersonDialogOpen(false)}
                    />
                  </DialogContent>
                </Dialog>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Badge ID</TableHead>
                        <TableHead className="w-24" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {personnelLoading ? (
                        Array.from({ length: 3 }).map((_, i) => (
                          <TableRow key={i}>
                            <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                            <TableCell><Skeleton className="h-8 w-16" /></TableCell>
                          </TableRow>
                        ))
                      ) : personnel?.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                            No personnel yet
                          </TableCell>
                        </TableRow>
                      ) : (
                        personnel?.map((person) => (
                          <TableRow key={person.person_id}>
                            <TableCell className="font-medium">{person.name}</TableCell>
                            <TableCell className="font-mono text-muted-foreground">
                              {person.person_barcode}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-blue-500 hover:text-blue-600 hover:bg-blue-500/10"
                                  onClick={() => {
                                    setQrPerson(person);
                                    setQrPersonDialogOpen(true);
                                  }}
                                  title="Generate QR Code"
                                >
                                  <QrCode className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => {
                                    setEditingPerson(person);
                                    setPersonDialogOpen(true);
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
                                      type: "person",
                                      id: person.person_id,
                                      name: person.name,
                                    })
                                  }
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Projects Tab */}
          <TabsContent value="projects">
            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>{projectLabel || "Projects"}</CardTitle>
                <Dialog open={projectDialogOpen} onOpenChange={setProjectDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      size="sm"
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
                          updateProject.mutate({ ...data, project_id: editingProject.project_id });
                        } else {
                          createProject.mutate(data);
                        }
                      }}
                      onClose={() => setProjectDialogOpen(false)}
                    />
                  </DialogContent>
                </Dialog>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{projectLabel || "Project"} Name</TableHead>
                        <TableHead>Barcode</TableHead>
                        <TableHead className="w-24" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {projectsLoading ? (
                        Array.from({ length: 3 }).map((_, i) => (
                          <TableRow key={i}>
                            <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                            <TableCell><Skeleton className="h-8 w-16" /></TableCell>
                          </TableRow>
                        ))
                      ) : projects?.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                            No {projectLabel || "projects"} yet
                          </TableCell>
                        </TableRow>
                      ) : (
                        projects?.map((project) => (
                          <TableRow key={project.project_id}>
                            <TableCell className="font-medium">{project.project_name}</TableCell>
                            <TableCell className="font-mono text-muted-foreground">
                              {project.project_barcode}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-blue-500 hover:text-blue-600 hover:bg-blue-500/10"
                                  onClick={() => {
                                    setQrProject(project);
                                    setQrProjectDialogOpen(true);
                                  }}
                                  title="Generate QR Code"
                                >
                                  <QrCode className="h-4 w-4" />
                                </Button>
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
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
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

        {/* Personnel QR Code Dialog */}
        <QRCodeDialog
          open={qrPersonDialogOpen}
          onOpenChange={setQrPersonDialogOpen}
          qrValue={qrPerson ? `Person: ${qrPerson.person_barcode}` : undefined}
          title={qrPerson?.name}
          subtitle={qrPerson?.person_barcode}
        />

        {/* Project QR Code Dialog */}
        <QRCodeDialog
          open={qrProjectDialogOpen}
          onOpenChange={setQrProjectDialogOpen}
          qrValue={qrProject ? `Project: ${qrProject.project_barcode}` : undefined}
          title={qrProject?.project_name}
          subtitle={qrProject?.project_barcode}
        />
      </div>
    </TooltipProvider>
  );
}
