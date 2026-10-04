import { ReactNode, useState } from "react";
import { Link, useLocation, Outlet } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Users, BarChart3, LogOut, Menu, Shield } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/theme-toggle";

interface AdminLayoutProps {
  children?: ReactNode;
}

export function AdminLayout({ children }: AdminLayoutProps) {
  const { user } = useAuth();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);

  const navItems = [
    { label: "Accounts", href: "/admin/accounts", icon: Users },
    { label: "Statistics", href: "/admin/statistics", icon: BarChart3 },
    { label: "Admins", href: "/admin/admins", icon: Shield },
  ];

  const NavLinks = () => (
    <nav className="space-y-2">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = location.pathname === item.href;
        return (
          <Link
            key={item.href}
            to={item.href}
            onClick={() => setIsOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Icon className="h-5 w-5" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-background industrial-grid">
      {/* Mobile Header */}
      <div className="md:hidden fixed top-0 left-0 right-0 h-16 glass-card border-b border-border/50 flex items-center justify-between px-4 z-50">
        <h2 className="text-lg font-bold text-foreground">Admin Panel</h2>
        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon">
              <Menu className="h-6 w-6" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-64 p-6">
            <h2 className="mb-6 text-xl font-bold text-foreground">Admin Panel</h2>
            <NavLinks />
            <div className="mt-4">
              <ThemeToggle />
            </div>
            <div className="mt-8 pt-8 border-t">
              <Link to="/" className="flex items-center gap-3 text-sm text-muted-foreground hover:text-foreground">
                <LogOut className="h-5 w-5" />
                Back to App
              </Link>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* Sidebar */}
      <aside className="w-64 border-r border-border/50 glass-card hidden md:block fixed h-full">
        <div className="p-6">
          <h2 className="mb-6 text-xl font-bold text-foreground">Admin Panel</h2>
          <NavLinks />
          <div className="mt-8 pt-8 border-t">
            <Link to="/" className="flex items-center gap-3 text-sm text-muted-foreground hover:text-foreground">
              <LogOut className="h-5 w-5" />
              Back to App
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:ml-64 p-4 md:p-8 mt-16 md:mt-0">
        <header className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h1 className="text-2xl font-bold gradient-text">Platform Administration</h1>
          <div className="flex items-center gap-4">
            <ThemeToggle />
            <span className="text-sm text-muted-foreground">{user?.email}</span>
            <Button variant="outline" size="sm" asChild>
              <Link to="/">Exit Admin</Link>
            </Button>
          </div>
        </header>
        {children ?? <Outlet />}
      </main>
    </div>
  );
}