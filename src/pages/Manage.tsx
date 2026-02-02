import { useState } from "react";
import { Package, Users, FolderKanban, Plus, Pencil, Trash2 } from "lucide-react";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useItems,
  useCreateItem,
  useUpdateItem,
  useDeleteItem,
  usePersonnel,
  useCreatePersonnel,
  useUpdatePersonnel,
  useDeletePersonnel,
  useProjects,
  useCreateProject,
  useUpdateProject,
  useDeleteProject,
} from "@/hooks/useInventory";
import { Item, Personnel, Project } from "@/types/inventory";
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

// Item Form
function ItemForm({
  item,
  onSubmit,
  onClose,
}: {
  item?: Item;
  onSubmit: (data: Omit<Item, "created_at" | "updated_at">) => void;
  onClose: () => void;
}) {
  const [formData, setFormData] = useState({
    item_code: item?.item_code || "",
    description: item?.description || "",
    amount: item?.amount || 0,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="item_code">Item Code</Label>
        <Input
          id="item_code"
          value={formData.item_code}
          onChange={(e) => setFormData((f) => ({ ...f, item_code: e.target.value }))}
          required
          disabled={!!item}
        />
      </div>
      <div>
        <Label htmlFor="description">Description</Label>
        <Input
          id="description"
          value={formData.description}
          onChange={(e) => setFormData((f) => ({ ...f, description: e.target.value }))}
          required
        />
      </div>
      <div>
        <Label htmlFor="amount">Quantity</Label>
        <Input
          id="amount"
          type="number"
          min="0"
          value={formData.amount}
          onChange={(e) => setFormData((f) => ({ ...f, amount: parseInt(e.target.value) || 0 }))}
          required
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{item ? "Update" : "Create"}</Button>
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
}: {
  project?: Project;
  onSubmit: (data: Omit<Project, "project_id" | "created_at" | "updated_at">) => void;
  onClose: () => void;
}) {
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
        <Label htmlFor="project_name">Project Name</Label>
        <Input
          id="project_name"
          value={formData.project_name}
          onChange={(e) => setFormData((f) => ({ ...f, project_name: e.target.value }))}
          required
        />
      </div>
      <div>
        <Label htmlFor="project_barcode">Project Barcode</Label>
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

export default function Manage() {
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [personDialogOpen, setPersonDialogOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | undefined>();
  const [editingPerson, setEditingPerson] = useState<Personnel | undefined>();
  const [editingProject, setEditingProject] = useState<Project | undefined>();
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: "item" | "person" | "project";
    id: string;
    name: string;
  } | null>(null);

  const { data: items, isLoading: itemsLoading } = useItems();
  const { data: personnel, isLoading: personnelLoading } = usePersonnel();
  const { data: projects, isLoading: projectsLoading } = useProjects();

  const createItem = useCreateItem();
  const updateItem = useUpdateItem();
  const deleteItem = useDeleteItem();
  const createPersonnel = useCreatePersonnel();
  const updatePersonnel = useUpdatePersonnel();
  const deletePersonnel = useDeletePersonnel();
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();

  const handleDeleteConfirm = () => {
    if (!deleteConfirm) return;
    if (deleteConfirm.type === "item") {
      deleteItem.mutate(deleteConfirm.id);
    } else if (deleteConfirm.type === "person") {
      deletePersonnel.mutate(deleteConfirm.id);
    } else if (deleteConfirm.type === "project") {
      deleteProject.mutate(deleteConfirm.id);
    }
    setDeleteConfirm(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold gradient-text">Management</h1>
        <p className="text-muted-foreground">Add and edit inventory data</p>
      </div>

      <Tabs defaultValue="items" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="items" className="flex items-center gap-2">
            <Package className="h-4 w-4" />
            <span className="hidden sm:inline">Items</span>
          </TabsTrigger>
          <TabsTrigger value="personnel" className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            <span className="hidden sm:inline">Personnel</span>
          </TabsTrigger>
          <TabsTrigger value="projects" className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4" />
            <span className="hidden sm:inline">Projects</span>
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
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{editingItem ? "Edit Item" : "Add New Item"}</DialogTitle>
                  </DialogHeader>
                  <ItemForm
                    item={editingItem}
                    onSubmit={(data) => {
                      if (editingItem) {
                        updateItem.mutate({ ...data, item_code: editingItem.item_code });
                      } else {
                        createItem.mutate(data);
                      }
                    }}
                    onClose={() => setItemDialogOpen(false)}
                  />
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="w-24" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itemsLoading ? (
                      Array.from({ length: 3 }).map((_, i) => (
                        <TableRow key={i}>
                          <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                          <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                          <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                          <TableCell><Skeleton className="h-8 w-16" /></TableCell>
                        </TableRow>
                      ))
                    ) : items?.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                          No items yet
                        </TableCell>
                      </TableRow>
                    ) : (
                      items?.map((item) => (
                        <TableRow key={item.item_code}>
                          <TableCell className="font-mono">{item.item_code}</TableCell>
                          <TableCell>{item.description}</TableCell>
                          <TableCell className="text-right font-bold">{item.amount}</TableCell>
                          <TableCell>
                            <div className="flex gap-1">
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
              <CardTitle>Projects</CardTitle>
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
                    Add Project
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>
                      {editingProject ? "Edit Project" : "Add New Project"}
                    </DialogTitle>
                  </DialogHeader>
                  <ProjectForm
                    project={editingProject}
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
                      <TableHead>Project Name</TableHead>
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
                          No projects yet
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
    </div>
  );
}
