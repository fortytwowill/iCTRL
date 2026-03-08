import { useState, useEffect, type ReactNode } from "react";
import { Link, useLocation, Outlet } from "react-router-dom";
import {
  Package, ScanLine, ClipboardList, Settings,
  ArrowDownLeft, ArrowUpRight, ChevronDown, Menu, LogOut,
  CreditCard, Zap, Clock, User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/theme-toggle";
import { getPlanDefinition, isPaidPlan } from "@/lib/planCatalog";
import { shouldShowBillingNav, shouldShowBillingPlanCta } from "@/lib/billingAccess";
import { fullWidthClassName } from "react-remove-scroll-bar";

const mainNavItems = [
  { path: "/", label: "Inventory", icon: Package },
  { path: "/scanner", label: "Scanner", icon: ScanLine },
];

const logSubItems = [
  { path: "/logs/output", label: "Output Log", icon: ArrowDownLeft },
  { path: "/logs/input", label: "Input Log", icon: ArrowUpRight },
];

const settingsSubItems = [
  { path: "/manage", label: "Management", icon: Package },
  { path: "/configurations", label: "Configurations", icon: Settings },
];

// ─── Trial / plan banner hook ────────────────────────────────────────────────
function usePlanStatus() {
  const [plan, setPlan]               = useState<string | null>(null);
  const [trialEndsAt, setTrialEndsAt] = useState<Date | null>(null);

  useEffect(() => {
    supabase.rpc("get_effective_plan").then(({ data }) => {
      if (data) setPlan(data as string);
    });
    supabase.rpc("get_trial_ends_at").then(({ data }) => {
      if (data) setTrialEndsAt(new Date(data as string));
    });
  }, []);

  const daysLeft = trialEndsAt
    ? Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000))
    : null;

  return { plan, daysLeft };
}

// ─── Plan Banner (handles trial, expired, pending states) ─────────────────────
function PlanBanner({
  plan,
  daysLeft,
  showBillingCta,
}: {
  plan: string;
  daysLeft: number | null;
  showBillingCta: boolean;
}) {
  // Active trial with days remaining
  if (plan === "trial" && daysLeft !== null) {
    const urgent = daysLeft <= 3;
    return (
      <div className={cn(
        "flex items-center justify-between px-4 py-2 text-sm",
        urgent
          ? "bg-destructive/10 border-b border-destructive/20 text-destructive"
          : "bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400"
      )}>
        <div className="flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>
            {`Free trial — ${daysLeft} day${daysLeft === 1 ? "" : "s"} remaining.`}
          </span>
        </div>
        {showBillingCta && (
          <Link
            to="/subscribe"
            className={cn(
              "flex items-center gap-1 font-semibold ml-4 shrink-0 hover:underline",
              urgent ? "text-destructive" : "text-amber-700 dark:text-amber-400"
            )}
          >
            <Zap className="h-3 w-3" /> Upgrade now
          </Link>
        )}
      </div>
    );
  }

  // Trial expired — read-only mode
  if (plan === "expired") {
    return (
      <div className="flex items-center justify-between px-4 py-2 text-sm bg-destructive/10 border-b border-destructive/20 text-destructive">
        <div className="flex items-center gap-2">
          <Zap className="h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Trial expired.</strong> Your data is safe — subscribe to restore full access and editing.
          </span>
        </div>
        {showBillingCta && (
          <Link
            to="/subscribe"
            className="flex items-center gap-1 font-semibold ml-4 shrink-0 hover:underline text-destructive"
          >
            Subscribe now →
          </Link>
        )}
      </div>
    );
  }

  return null;
}

export function AppLayout({ children }: { children?: ReactNode }) {
  const location = useLocation();
  const { signOut, user, profile, isAdmin, isReadOnly, role } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { plan, daysLeft } = usePlanStatus();
  const visibleMainNavItems = isReadOnly
    ? mainNavItems.filter((item) => item.path !== "/scanner")
    : mainNavItems;

  const isLogsActive = location.pathname.startsWith("/logs");
  const isSettingsActive = location.pathname === "/manage" || location.pathname === "/configurations";
  const showPlanBanner = plan !== null && ["trial", "expired"].includes(plan);
  const canSeeBillingNav = shouldShowBillingNav(role);
  const canSeeBillingCta = shouldShowBillingPlanCta(role);
  const billingBadgeLabel =
    plan === "trial"
      ? "Trial"
      : plan === "expired"
        ? "Expired"
        : isPaidPlan(plan)
          ? getPlanDefinition(plan)?.name ?? null
          : null;
  const userDisplayName = profile?.full_name?.trim() || user?.email?.split("@")[0] || "User";

  const NavLink = ({ path, label, icon: Icon, onClick }: { path: string; label: string; icon: React.ElementType; onClick?: () => void }) => {
    const isActive = location.pathname === path;
    return (
      <Link
        to={path}
        onClick={onClick}
        className={cn(
          "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all",
          isActive
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground hover:bg-secondary"
        )}
      >
        <Icon className="h-4 w-4" />
        {label}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-background industrial-grid">
      {/* Header */}
      <header className="sticky top-0 z-50 glass-card border-b" style={{ top: 0 }}>
        {showPlanBanner && plan && (
          <PlanBanner plan={plan} daysLeft={daysLeft} showBillingCta={canSeeBillingCta} />
        )}
        <div className="container flex h-14 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <Package className="h-5 w-5 text-primary-foreground" />
            </div>
            <span className="text-lg font-bold gradient-text">InventoryCTRL</span>
          </Link>
          
          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-1">
            {visibleMainNavItems.map((item) => (
              <NavLink key={item.path} {...item} />
            ))}

            {/* Logs Dropdown */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 h-auto text-sm font-medium",
                    isLogsActive
                      ? "bg-primary text-primary-foreground hover:bg-primary/90"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                  )}
                >
                  <ClipboardList className="h-4 w-4" />
                  Logs
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {logSubItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <DropdownMenuItem key={item.path} asChild>
                      <Link to={item.path} className="flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Settings Dropdown - Only visible to admins */}
            {isAdmin && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 h-auto text-sm font-medium",
                      isSettingsActive
                        ? "bg-primary text-primary-foreground hover:bg-primary/90"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                    )}
                  >
                    <Settings className="h-4 w-4" />
                    Settings
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {settingsSubItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <DropdownMenuItem key={item.path} asChild>
                        <Link to={item.path} className="flex items-center gap-2">
                          <Icon className="h-4 w-4" />
                          {item.label}
                        </Link>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <ThemeToggle />

            {/* User Menu */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 px-4 py-2 h-auto text-sm font-medium">
                  <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center text-xs font-medium">
                    {user?.email?.charAt(0).toUpperCase() || "U"}
                  </div>
                  <span className="hidden lg:inline">{userDisplayName}</span>
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-1.5 text-sm text-muted-foreground">
                  {user?.email}
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/profile-settings" className="flex items-center gap-2">
                    <User className="h-4 w-4" />
                    Profile Settings
                  </Link>
                </DropdownMenuItem>
                {canSeeBillingNav && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link to="/billing-plan" className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4" />
                        Billing & Plan
                        {billingBadgeLabel && (
                          <span className="ml-auto text-xs text-amber-500 font-medium">{billingBadgeLabel}</span>
                        )}
                      </Link>
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onClick={() => signOut()}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>

          {/* Mobile Menu Button */}
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild className="md:hidden">
              <Button variant="ghost" size="icon">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-64">
              <nav className="flex flex-col gap-2 mt-6">
                <div className="flex items-center justify-between px-4 pb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Theme
                  </span>
                  <ThemeToggle />
                </div>

                {visibleMainNavItems.map((item) => (
                  <NavLink key={item.path} {...item} onClick={() => setMobileMenuOpen(false)} />
                ))}
                
                <div className="border-t my-2" />
                <span className="px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Logs
                </span>
                {logSubItems.map((item) => (
                  <NavLink key={item.path} {...item} onClick={() => setMobileMenuOpen(false)} />
                ))}
                
                {isAdmin && (
                  <>
                    <div className="border-t my-2" />
                    <span className="px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Settings
                    </span>
                    {settingsSubItems.map((item) => (
                      <NavLink key={item.path} {...item} onClick={() => setMobileMenuOpen(false)} />
                    ))}
                  </>
                )}
                
                <div className="border-t my-2" />
                <span className="px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Account
                </span>
                <NavLink
                  path="/profile-settings"
                  label="Profile Settings"
                  icon={User}
                  onClick={() => setMobileMenuOpen(false)}
                />
                {canSeeBillingNav && (
                  <NavLink
                    path="/billing-plan"
                    label="Billing & Plan"
                    icon={CreditCard}
                    onClick={() => setMobileMenuOpen(false)}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    signOut();
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </header>

      {/* Main Content */}
      <main className="container px-4 sm:px-6 py-6 pb-24 md:pb-6 overflow-x-hidden page-enter">
        {children ?? <Outlet />}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className={cn("fixed bottom-0 left-0 right-0 z-50 glass-card border-t md:hidden", fullWidthClassName)}>
        <div className="flex items-center justify-around py-2">
          {[
            { path: "/", label: "Inventory", icon: Package },
            ...(isReadOnly ? [] : [{ path: "/scanner", label: "Scanner", icon: ScanLine }]),
            { path: "/logs/output", label: "Logs", icon: ClipboardList },
            ...(isAdmin ? [{ path: "/manage", label: "Manage", icon: Settings }] : []),
          ].map((item) => {
            const Icon = item.icon;
            const isActive = item.path === "/logs/output" 
              ? location.pathname.startsWith("/logs")
              : item.path === "/manage"
              ? location.pathname === "/manage" || location.pathname === "/configurations"
              : location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  "flex flex-col items-center gap-1 px-4 py-2 rounded-lg transition-all",
                  isActive
                    ? "text-primary"
                    : "text-muted-foreground"
                )}
              >
                <Icon className={cn("h-5 w-5", isActive && "text-primary")} />
                <span className="text-xs font-medium">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
