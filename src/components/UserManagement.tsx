import { useState, useEffect } from "react";
import { Users, Crown, Shield, User, Loader2, AlertCircle } from "lucide-react";
import { useAuth, OrganizationUser, UserRole } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";

const roleLabels: Record<UserRole, { label: string; icon: React.ReactNode; color: string }> = {
  master_admin: { label: "Master Admin", icon: <Crown className="h-3 w-3" />, color: "bg-amber-500" },
  admin: { label: "Admin", icon: <Shield className="h-3 w-3" />, color: "bg-blue-500" },
  user: { label: "User", icon: <User className="h-3 w-3" />, color: "bg-green-500" },
};

export default function UserManagement() {
  const { fetchOrganizationUsers, updateUserRole, user, isMasterAdmin } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState<OrganizationUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    setIsLoading(true);
    const data = await fetchOrganizationUsers();
    setUsers(data);
    setIsLoading(false);
  };

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    setUpdatingId(userId);
    const { error } = await updateUserRole(userId, newRole);
    
    if (error) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    } else {
      toast({
        title: "Success",
        description: "User role updated successfully",
      });
      await loadUsers();
    }
    
    setUpdatingId(null);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  if (!isMasterAdmin) {
    return (
      <Card className="glass-card">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <CardTitle>User Management</CardTitle>
          </div>
          <CardDescription>
            Manage users in your organization
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 p-4 bg-muted rounded-lg">
            <AlertCircle className="h-5 w-5 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              You need to be a Master Admin to manage user roles.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass-card">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <CardTitle>User Management</CardTitle>
        </div>
        <CardDescription>
          Manage users in your organization. Only Master Admins can change user roles.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : users.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No users found in your organization.
          </div>
        ) : (
          <div className="space-y-3">
            {users.map((orgUser) => {
              const isCurrentUser = orgUser.id === user?.id;
              const roleInfo = roleLabels[orgUser.role];
              
              return (
                <div
                  key={orgUser.id}
                  className="flex items-center justify-between p-4 border rounded-lg bg-card hover:bg-accent/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                      {roleInfo.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-medium">
                          {orgUser.full_name || "Unknown"}
                        </p>
                        {isCurrentUser && (
                          <Badge variant="outline" className="text-xs">
                            You
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {orgUser.email}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Joined {formatDate(orgUser.created_at)}
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <Badge className={`${roleInfo.color} text-white`}>
                      {roleInfo.icon}
                      <span className="ml-1">{roleInfo.label}</span>
                    </Badge>
                    
                    {!isCurrentUser && (
                      <Select
                        value={orgUser.role}
                        onValueChange={(value) => handleRoleChange(orgUser.id, value as UserRole)}
                        disabled={updatingId === orgUser.id}
                      >
                        <SelectTrigger className="w-32">
                          {updatingId === orgUser.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <SelectValue />
                          )}
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="master_admin">
                            <div className="flex items-center gap-2">
                              <Crown className="h-3 w-3" />
                              Master Admin
                            </div>
                          </SelectItem>
                          <SelectItem value="admin">
                            <div className="flex items-center gap-2">
                              <Shield className="h-3 w-3" />
                              Admin
                            </div>
                          </SelectItem>
                          <SelectItem value="user">
                            <div className="flex items-center gap-2">
                              <User className="h-3 w-3" />
                              User
                            </div>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
