import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Check, X, Zap, Building2, Rocket, Package,
  Loader2, ArrowRight, Star, Shield, Users,
  ChevronDown, ChevronUp, Upload, Sparkles,
  AlertTriangle, CheckCircle2, Crown, Gift, Clock
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  trackSubscriptionViewed,
  trackPlanSelected,
  trackCheckoutStarted,
  trackCheckoutCompleted,
  trackTrialStarted,
  trackTrialConverted,
} from "@/lib/analytics";
import type { SubscriptionTier } from "@/lib/analytics";

// ─── Types ────────────────────────────────────────────────────────────────────
type PlanKey = "starter" | "business" | "enterprise";
type MigrationTier = "tier1" | "tier2" | "tier3" | null;

interface Plan {
  key: PlanKey;
  name: string;
  price: number;
  description: string;
  icon: React.ReactNode;
  badge?: string;
  users: string;
  locations: string;
  items: string;
  features: { label: string; included: boolean }[];
  highlight: boolean;
}

// ─── Plan Definitions ─────────────────────────────────────────────────────────
const PLANS: Plan[] = [
  {
    key: "starter",
    name: "Starter",
    price: 29,
    description: "Perfect for small teams getting started with inventory management.",
    icon: <Zap className="h-6 w-6" />,
    users: "Up to 5 users",
    locations: "1 location",
    items: "Up to 200 items",
    highlight: false,
    features: [
      { label: "Unlimited transactions", included: true },
      { label: "Barcode scanning", included: true },
      { label: "ABC classification", included: true },
      { label: "Transaction logs", included: true },
      { label: "Full reports & Excel export", included: true },
      { label: "Email support", included: true },
      { label: "User role management", included: false },
      { label: "Multi-location support", included: false },
      { label: "API access", included: false },
    ],
  },
  {
    key: "business",
    name: "Business",
    price: 79,
    description: "For growing operations that need team management and more capacity.",
    icon: <Building2 className="h-6 w-6" />,
    badge: "Most Popular",
    users: "Up to 25 users",
    locations: "Up to 5 locations",
    items: "Up to 700 items",
    highlight: true,
    features: [
      { label: "Unlimited transactions", included: true },
      { label: "Barcode scanning", included: true },
      { label: "ABC classification", included: true },
      { label: "Transaction logs", included: true },
      { label: "Full reports & Excel export", included: true },
      { label: "Priority email support", included: true },
      { label: "User role management", included: true },
      { label: "Multi-location support", included: true },
      { label: "API access", included: false },
    ],
  },
  {
    key: "enterprise",
    name: "Enterprise",
    price: 179,
    description: "Unlimited scale for established businesses with complex operations.",
    icon: <Rocket className="h-6 w-6" />,
    users: "Unlimited users",
    locations: "Unlimited locations",
    items: "Unlimited items",
    highlight: false,
    features: [
      { label: "Unlimited transactions", included: true },
      { label: "Barcode scanning", included: true },
      { label: "ABC classification", included: true },
      { label: "Transaction logs", included: true },
      { label: "Full reports & Excel export", included: true },
      { label: "Dedicated support + SLA", included: true },
      { label: "User role management", included: true },
      { label: "Multi-location support", included: true },
      { label: "API access", included: true },
    ],
  },
];

// ─── Migration Tier Definitions ───────────────────────────────────────────────
const MIGRATION_TIERS = [
  { key: "tier1" as MigrationTier, label: "Up to 200 items", price: 99 },
  { key: "tier2" as MigrationTier, label: "201 – 1,000 items", price: 199 },
  { key: "tier3" as MigrationTier, label: "1,001 – 2,000 items", price: 399 },
];

// ─── Trial Active Banner (already in trial) ───────────────────────────────────
function TrialBanner({ trialEndsAt }: { trialEndsAt: string | null }) {
  if (!trialEndsAt) return null;
  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  );
  if (daysLeft <= 0) return null;

  return (
    <div className="w-full max-w-5xl mx-auto mb-6">
      <div className="flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-600 dark:text-amber-400">
        <Clock className="h-4 w-4 shrink-0" />
        <span>
          You're on a <strong>14-day free trial</strong> — <strong>{daysLeft} day{daysLeft !== 1 ? "s" : ""}</strong> remaining.
          Subscribe now to keep full access and unlock all features.
        </span>
      </div>
    </div>
  );
}

// ─── Success Banner (after Stripe redirect) ───────────────────────────────────
function SuccessBanner() {
  return (
    <div className="w-full max-w-5xl mx-auto mb-6">
      <div className="flex items-center gap-3 rounded-lg border border-green-500/40 bg-green-500/10 px-4 py-3 text-sm text-green-700 dark:text-green-400">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>
          🎉 <strong>Subscription activated!</strong> Your account has been upgraded. Welcome aboard!
        </span>
      </div>
    </div>
  );
}

// ─── Main Subscribe Page ──────────────────────────────────────────────────────
export default function Subscribe() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, profile, isMasterAdmin } = useAuth();

  const [selectedPlan, setSelectedPlan] = useState<PlanKey>("business");
  const [selectedMigration, setSelectedMigration] = useState<MigrationTier>(null);
  const [showMigrationAddon, setShowMigrationAddon] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isStartingTrial, setIsStartingTrial] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [currentPlan, setCurrentPlan] = useState<string | null>(null);

  const isSuccessRedirect = searchParams.get("success") === "true";
  const isCancelRedirect = searchParams.get("canceled") === "true";

  // Fetch current plan + trial info and track page view
  useEffect(() => {
    if (!user) return;
    supabase.rpc("get_effective_plan").then(({ data }) => {
      if (data) setCurrentPlan(data as string);
    });
    supabase.rpc("get_trial_ends_at").then(({ data }) => {
      if (data) setTrialEndsAt(data);
    });
    // Track subscription page viewed
    trackSubscriptionViewed();
  }, [user]);

  // Handle Stripe redirect back
  useEffect(() => {
    if (isSuccessRedirect) {
      setIsSuccess(true);
      // After a short delay, redirect to dashboard
      const timer = setTimeout(() => navigate("/"), 4000);
      return () => clearTimeout(timer);
    }
  }, [isSuccessRedirect, navigate]);

  // Start free trial handler
  const handleStartTrial = async () => {
    if (!user) return;
    setIsStartingTrial(true);
    setTrialError(null);
    try {
      const { data, error } = await supabase.rpc("start_trial");
      if (error) throw error;
      const result = (data as unknown) as { success: boolean; error?: string };
      if (!result.success) throw new Error(result.error || "Failed to start trial");
      // Track trial started
      trackTrialStarted();
      // Reload to refresh auth context (profile role changed)
      window.location.href = "/";
    } catch (err) {
      setTrialError((err as Error).message || "Could not start trial. Please try again.");
      setIsStartingTrial(false);
    }
  };

  const totalPrice =
    PLANS.find((p) => p.key === selectedPlan)!.price +
    (selectedMigration ? MIGRATION_TIERS.find((t) => t.key === selectedMigration)!.price : 0);

  const handleSubscribe = async () => {
    if (!user) return;
    setIsLoading(true);
    setError(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      // Track checkout started
      trackCheckoutStarted({
        plan: selectedPlan as SubscriptionTier,
        billingPeriod: 'monthly',
      });

      const successUrl = `${window.location.origin}/subscribe?success=true`;
      const cancelUrl = `${window.location.origin}/subscribe?canceled=true`;

      const response = await supabase.functions.invoke("create-checkout-session", {
        body: {
          plan: selectedPlan,
          migrationTier: selectedMigration,
          successUrl,
          cancelUrl,
        },
      });

      if (response.error) throw new Error(response.error.message);

      const { url } = response.data;
      if (url) {
        window.location.href = url;
      } else {
        throw new Error("No checkout URL returned");
      }
    } catch (err) {
      setError((err as Error).message || "Failed to start checkout. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background industrial-grid">
      <div className="max-w-5xl mx-auto px-4 py-12 space-y-10">

        {/* ── Header ── */}
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary">
              <Package className="h-7 w-7 text-primary-foreground" />
            </div>
          </div>
          <h1 className="text-4xl font-bold gradient-text">Choose Your Plan</h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            All plans include unlimited transactions and full reporting. No hidden fees.
            Cancel anytime.
          </p>
          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Shield className="h-3.5 w-3.5" />
            <span>Secured by Stripe · 256-bit SSL encryption</span>
          </div>
        </div>

        {/* ── Banners ── */}
        {isSuccess && <SuccessBanner />}
        {isCancelRedirect && !isSuccess && (
          <div className="w-full max-w-5xl mx-auto mb-2">
            <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <X className="h-4 w-4 shrink-0" />
              <span>Checkout was canceled. Your plan has not changed.</span>
            </div>
          </div>
        )}

        {/* ── Trial expired banner ── */}
        {currentPlan === "expired" && (
          <div className="w-full max-w-5xl mx-auto mb-4">
            <div className="flex items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                <strong>Your trial has expired.</strong> You can still view your inventory, but all write operations are locked.
                Subscribe to a plan below to restore full access.
              </span>
            </div>
          </div>
        )}

        {/* ── Free Trial Hero Card (only shown when status is 'pending') ── */}
        {currentPlan === "pending" && !isSuccess && (
          <div className="w-full max-w-5xl mx-auto">
            <div className="relative rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/5 to-primary/10 p-8">
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                <span className="rounded-full bg-primary px-4 py-1 text-xs font-bold text-primary-foreground shadow">
                  ✨ Recommended — Start here
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/15">
                  <Gift className="h-8 w-8 text-primary" />
                </div>

                <div className="flex-1 space-y-2">
                  <h2 className="text-2xl font-bold">Start Your Free 14-Day Trial</h2>
                  <p className="text-muted-foreground max-w-lg">
                    Get full <strong>master_admin</strong> access — add items, manage your team, run transactions,
                    and explore everything InventoryCtrl has to offer. No credit card required.
                  </p>

                  <div className="flex flex-wrap gap-3 pt-1">
                    {[
                      "Full master_admin access",
                      "Unlimited transactions",
                      "Inventory import wizard",
                      "No credit card needed",
                    ].map((f) => (
                      <span key={f} className="flex items-center gap-1.5 text-xs font-medium text-primary">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {f}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col items-center gap-2 shrink-0 w-full sm:w-auto">
                  <Button
                    size="lg"
                    className="w-full sm:w-auto gap-2 text-base px-8"
                    onClick={handleStartTrial}
                    disabled={isStartingTrial}
                  >
                    {isStartingTrial ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Gift className="h-5 w-5" />
                    )}
                    {isStartingTrial ? "Starting trial..." : "Start Free Trial"}
                  </Button>
                  <p className="text-xs text-muted-foreground text-center">
                    14 days · No card required · Cancel anytime
                  </p>
                  {trialError && (
                    <p className="text-xs text-destructive max-w-xs text-center">{trialError}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Divider */}
            <div className="flex items-center gap-4 my-8">
              <div className="flex-1 border-t" />
              <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                Or subscribe to a paid plan
              </span>
              <div className="flex-1 border-t" />
            </div>
          </div>
        )}

        <TrialBanner trialEndsAt={trialEndsAt} />

        {/* ── Back to Dashboard (shown for trial/active users visiting from "Upgrade now") ── */}
        {currentPlan !== null && currentPlan !== "pending" && !isSuccess && (
          <div className="flex justify-start">
            <Button
              variant="ghost"
              size="sm"
              className="gap-2 text-muted-foreground hover:text-foreground"
              onClick={() => navigate("/")}
            >
              ← Back to Dashboard
            </Button>
          </div>
        )}

        {/* ── Plan Cards ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLANS.map((plan) => (
            <PlanCard
              key={plan.key}
              plan={plan}
              isSelected={selectedPlan === plan.key}
              onSelect={() => setSelectedPlan(plan.key)}
            />
          ))}
        </div>

        {/* ── Migration Add-on ── */}
        <Card className={cn("transition-all", showMigrationAddon && "ring-2 ring-primary/30")}>
          <CardHeader
            className="cursor-pointer select-none"
            onClick={() => setShowMigrationAddon((v) => !v)}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                  <Upload className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    Onboarding Setup Add-on
                    <Badge variant="secondary" className="text-xs">One-time</Badge>
                    {selectedMigration && (
                      <Badge className="text-xs bg-primary/20 text-primary">
                        +${MIGRATION_TIERS.find((t) => t.key === selectedMigration)!.price}
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription className="text-sm mt-0.5">
                    We migrate your existing inventory data, generate SKU codes, and set up ABC classification.
                  </CardDescription>
                </div>
              </div>
              {showMigrationAddon ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </div>
          </CardHeader>

          {showMigrationAddon && (
            <CardContent className="pt-0 space-y-6">
              <Separator />

              {/* What's included */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { icon: <Upload className="h-4 w-4 text-primary" />, label: "Import from CSV or Excel" },
                  { icon: <Sparkles className="h-4 w-4 text-primary" />, label: "Auto-generate Internal SKU codes" },
                  { icon: <Star className="h-4 w-4 text-primary" />, label: "ABC classification assignment" },
                  { icon: <CheckCircle2 className="h-4 w-4 text-primary" />, label: "Data validation & error report" },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-2 text-sm">
                    {item.icon}
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>

              {/* Tier selection */}
              <div>
                <p className="text-sm font-medium mb-3">Select your item count tier:</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {MIGRATION_TIERS.map((tier) => (
                    <button
                      key={tier.key}
                      type="button"
                      onClick={() =>
                        setSelectedMigration(selectedMigration === tier.key ? null : tier.key)
                      }
                      className={cn(
                        "rounded-lg border p-4 text-left transition-all hover:border-primary/50",
                        selectedMigration === tier.key
                          ? "border-primary bg-primary/10 ring-1 ring-primary"
                          : "border-border bg-card"
                      )}
                    >
                      <p className="font-semibold text-sm">${tier.price}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{tier.label}</p>
                      {selectedMigration === tier.key && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-primary mt-2" />
                      )}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Need more than 2,000 items?{" "}
                  <a href="mailto:support@inventoryctrl.com" className="text-primary underline">
                    Contact us for a custom quote.
                  </a>
                </p>
                {selectedMigration && (
                  <button
                    type="button"
                    onClick={() => setSelectedMigration(null)}
                    className="mt-2 text-xs text-muted-foreground hover:text-foreground underline"
                  >
                    Remove add-on
                  </button>
                )}
              </div>
            </CardContent>
          )}
        </Card>

        {/* ── Order Summary + CTA ── */}
        <Card className="glass-card">
          <CardContent className="pt-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">You selected:</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-lg capitalize">{selectedPlan} Plan</span>
                  <span className="text-muted-foreground">
                    — ${PLANS.find((p) => p.key === selectedPlan)!.price}/mo
                  </span>
                  {selectedMigration && (
                    <>
                      <span className="text-muted-foreground">+</span>
                      <Badge variant="secondary">
                        Onboarding Add-on (+${MIGRATION_TIERS.find((t) => t.key === selectedMigration)!.price})
                      </Badge>
                    </>
                  )}
                </div>
                {selectedMigration ? (
                  <p className="text-xs text-muted-foreground">
                    First charge: <strong>${totalPrice}</strong> (subscription + one-time setup)
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Billed monthly · Cancel anytime
                  </p>
                )}
              </div>

              <div className="flex flex-col items-end gap-2 w-full sm:w-auto">
                {error && (
                  <p className="text-xs text-destructive max-w-xs text-right">{error}</p>
                )}
                <Button
                  size="lg"
                  className="w-full sm:w-auto gap-2"
                  onClick={handleSubscribe}
                  disabled={isLoading || isSuccess}
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Crown className="h-4 w-4" />
                  )}
                  {isLoading ? "Redirecting to Stripe..." : `Subscribe — $${totalPrice}${selectedMigration ? "" : "/mo"}`}
                  {!isLoading && <ArrowRight className="h-4 w-4" />}
                </Button>
                <p className="text-xs text-muted-foreground">
                  You'll be redirected to Stripe's secure checkout
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── Navigation links ── */}
        <div className="text-center space-y-2">
          {(isMasterAdmin || currentPlan === "expired") && (
            <Button variant="ghost" onClick={() => navigate("/")}>
              ← Back to Dashboard
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Plan Card Component ──────────────────────────────────────────────────────
function PlanCard({
  plan,
  isSelected,
  onSelect,
}: {
  plan: Plan;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "relative rounded-xl border p-6 text-left transition-all hover:border-primary/50 focus:outline-none",
        isSelected
          ? "border-primary bg-primary/5 ring-2 ring-primary shadow-lg shadow-primary/10"
          : "border-border bg-card hover:bg-accent/30",
        plan.highlight && !isSelected && "border-primary/40 bg-primary/[0.02]"
      )}
    >
      {/* Badge */}
      {plan.badge && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <Badge className="bg-primary text-primary-foreground text-xs px-3 py-0.5 shadow">
            <Star className="h-3 w-3 mr-1" />
            {plan.badge}
          </Badge>
        </div>
      )}

      {/* Selected indicator */}
      {isSelected && (
        <div className="absolute top-3 right-3">
          <CheckCircle2 className="h-5 w-5 text-primary" />
        </div>
      )}

      {/* Icon + Name */}
      <div className="flex items-center gap-3 mb-3">
        <div
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-lg",
            isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
          )}
        >
          {plan.icon}
        </div>
        <div>
          <h3 className="font-bold text-base">{plan.name}</h3>
          <p className="text-xs text-muted-foreground">{plan.description}</p>
        </div>
      </div>

      {/* Price */}
      <div className="mb-4">
        <span className="text-3xl font-extrabold">${plan.price}</span>
        <span className="text-muted-foreground text-sm">/mo</span>
      </div>

      {/* Capacity */}
      <div className="space-y-1.5 mb-4">
        {[
          { icon: <Users className="h-3.5 w-3.5" />, label: plan.users },
          { icon: <Building2 className="h-3.5 w-3.5" />, label: plan.locations },
          { icon: <Package className="h-3.5 w-3.5" />, label: plan.items },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-2 text-xs font-medium">
            <span className="text-primary">{item.icon}</span>
            <span>{item.label}</span>
          </div>
        ))}
      </div>

      <Separator className="my-3" />

      {/* Features */}
      <ul className="space-y-1.5">
        {plan.features.map((f) => (
          <li key={f.label} className="flex items-center gap-2 text-xs">
            {f.included ? (
              <Check className="h-3.5 w-3.5 text-green-500 shrink-0" />
            ) : (
              <X className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
            )}
            <span className={f.included ? "" : "text-muted-foreground/60"}>{f.label}</span>
          </li>
        ))}
      </ul>
    </button>
  );
}
