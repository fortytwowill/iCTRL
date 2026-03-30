import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Check, Zap, Building2, Rocket, Package,
  Loader2, ArrowRight, Star, Shield, Users,
  AlertTriangle, CheckCircle2, Crown, Gift, Clock, X, Sparkles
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
  trackTrialStarted,
} from "@/lib/analytics";
import type { SubscriptionTier } from "@/lib/analytics";

// ─── Types ────────────────────────────────────────────────────────────────────
type PlanKey = SubscriptionTier;

interface Plan {
  key: PlanKey;
  name: string;
  price: number;
  annualPrice: number;
  description: string;
  icon: React.ReactNode;
  badge?: string;
  users: string;
  items: string;
  features: string[];
  highlight: boolean;
}

// ─── Plan Definitions ─────────────────────────────────────────────────────────
const PLANS: Plan[] = [
  {
    key: "starter",
    name: "Starter",
    price: 59.99,
    annualPrice: 590,
    description: "Built for small teams that need full inventory control.",
    icon: <Zap className="h-6 w-6" />,
    users: "Up to 5 users",
    items: "Up to 200 items",
    highlight: false,
    features: [
      "Unlimited Transactions",
      "QR Code scanning",
      "Critical Items Classification (ABC)",
      "Transaction logs",
      "Reports Export (Spreadsheet)",
      "User role management",
    ],
  },
  {
    key: "business",
    name: "Business",
    price: 99.99,
    annualPrice: 980,
    description: "For growing operations that need more users and inventory capacity.",
    icon: <Building2 className="h-6 w-6" />,
    badge: "Most Popular",
    users: "Up to 25 users",
    items: "Up to 700 items",
    highlight: true,
    features: [
      "Unlimited Transactions",
      "QR Code scanning",
      "Critical Items Classification (ABC)",
      "Transaction logs",
      "Reports Export (Spreadsheet)",
      "User role management",
    ],
  },
  {
    key: "enterprise",
    name: "Enterprise",
    price: 149.99,
    annualPrice: 1475,
    description: "Unlimited scale for organizations with advanced inventory workflows.",
    icon: <Rocket className="h-6 w-6" />,
    users: "Unlimited users",
    items: "Unlimited items",
    highlight: false,
    features: [
      "Unlimited Transactions",
      "QR Code scanning",
      "Critical Items Classification (ABC)",
      "Transaction logs",
      "Reports Export (Spreadsheet)",
      "User role management",
    ],
  },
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
        <Sparkles className="h-4 w-4 shrink-0" />
        <span>
          <strong>Subscription activated!</strong> Your account has been upgraded. Welcome aboard!
        </span>
      </div>
    </div>
  );
}

// ─── Main Subscribe Page ──────────────────────────────────────────────────────
export default function Subscribe() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, profile, isMasterAdmin, refreshProfile } = useAuth();

  const [selectedPlan, setSelectedPlan] = useState<PlanKey>("business");
  const [billingInterval, setBillingInterval] = useState<"month" | "year">("month");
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
    if (isSuccessRedirect && user) {
      setIsSuccess(true);
      
      // Actively poll the database for subscription activation
      const pollInterval = setInterval(async () => {
        try {
          const { data, error } = await supabase
            .from("organizations")
            .select("subscription_status")
            .single();
            
          // If the webhook has flipped the status to active, trigger the redirect
          if (!error && (data?.subscription_status === "active" || data?.subscription_status === "trialing")) {
            clearInterval(pollInterval);
            // Refresh the AuthContext so ProtectedRoute immediately recognizes the new state
            await refreshProfile();
            navigate("/");
          }
        } catch (e) {
          console.error("Polling error:", e);
        }
      }, 2000); // Check every 2 seconds
      
      // Fallback timeout inside useEffect just in case Stripe takes unusually long
      const fallbackTimer = setTimeout(async () => {
        clearInterval(pollInterval);
        await refreshProfile();
        navigate("/");
      }, 15000);

      return () => {
        clearInterval(pollInterval);
        clearTimeout(fallbackTimer);
      };
    }
  }, [isSuccessRedirect, navigate, user, refreshProfile]);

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
      // Return to the app through client-side navigation (no full-page reload).
      navigate("/", { replace: true });
    } catch (err) {
      setTrialError((err as Error).message || "Could not start trial. Please try again.");
      setIsStartingTrial(false);
    }
  };

  const selectedPlanConfig = PLANS.find((p) => p.key === selectedPlan)!;
  const totalPrice = billingInterval === "year" ? selectedPlanConfig.annualPrice : selectedPlanConfig.price;

  const handleSubscribe = async () => {
    if (!user) return;
    setIsLoading(true);
    setError(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      // Track checkout started
      trackCheckoutStarted({
        plan: selectedPlan,
        billingPeriod: billingInterval === "year" ? 'yearly' : 'monthly',
      });

      const successUrl = `${window.location.origin}/subscribe?success=true`;
      const cancelUrl = `${window.location.origin}/subscribe?canceled=true`;

      const response = await supabase.functions.invoke("create-checkout-session", {
        body: {
          plan: selectedPlan,
          interval: billingInterval,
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
      <div className="max-w-5xl mx-auto px-3 py-10 sm:px-4 sm:py-12 space-y-8 sm:space-y-10">

        {/* ── Header ── */}
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary">
              <Package className="h-7 w-7 text-primary-foreground" />
            </div>
          </div>
          <h1 className="text-3xl font-bold gradient-text sm:text-4xl">Choose Your Plan</h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            All plans include unlimited locations, full reporting, and no hidden fees.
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
            <div className="relative rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/5 to-primary/10 p-4 sm:p-8">
              <div className="mb-3 flex justify-center sm:absolute sm:-top-3.5 sm:left-1/2 sm:mb-0 sm:-translate-x-1/2">
                <span className="inline-flex max-w-full rounded-full bg-primary px-3 py-1 text-center text-xs font-bold text-primary-foreground shadow sm:px-4">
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
                    and explore everything InventoryCTRL has to offer. No credit card required.
                  </p>

                  <div className="flex flex-wrap gap-3 pt-1">
                    {[
                      "Full master_admin access",
                      "Unlimited transactions",
                      "QR code scanning",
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

        {/* ── Billing Toggle ── */}
        <div className="flex justify-center mb-6">
          <div className="inline-flex items-center justify-center p-1.5 rounded-full bg-secondary/80 border shadow-inner">
            <button
              type="button"
              className={cn(
                "rounded-full px-6 py-2.5 text-sm font-semibold transition-all duration-200",
                billingInterval === "month"
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              )}
              onClick={() => setBillingInterval("month")}
            >
              Billed Monthly
            </button>
            <button
              type="button"
              className={cn(
                "rounded-full px-6 py-2.5 text-sm font-semibold transition-all duration-200 flex items-center gap-2",
                billingInterval === "year"
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              )}
              onClick={() => setBillingInterval("year")}
            >
              Billed Annually
              <Badge variant="secondary" className={cn(
                "px-1.5 py-0 text-[10px] font-bold", 
                billingInterval === "year" 
                  ? "bg-green-500/15 text-green-700 dark:text-green-400" 
                  : "bg-green-500/10 text-green-600 dark:text-green-500"
              )}>
                Save 18%
              </Badge>
            </button>
          </div>
        </div>

        {/* ── Plan Cards ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLANS.map((plan) => (
            <PlanCard
              key={plan.key}
              plan={plan}
              billingInterval={billingInterval}
              isSelected={selectedPlan === plan.key}
              onSelect={() => {
                setSelectedPlan(plan.key);
                trackPlanSelected(plan.key);
              }}
            />
          ))}
        </div>

        {/* ── Order Summary + CTA ── */}
        <Card className="glass-card">
          <CardContent className="pt-6">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">You selected:</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-lg capitalize">{selectedPlan} Plan</span>
                  <span className="text-muted-foreground">
                    — ${totalPrice.toFixed(2)}/{billingInterval === "year" ? "yr" : "mo"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Billed {billingInterval === "year" ? "annually" : "monthly"} · Cancel anytime
                </p>
              </div>

              <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:items-end">
                {error && (
                  <p className="max-w-xs text-xs text-destructive sm:text-right">{error}</p>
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
                  {isLoading ? "Redirecting to Stripe..." : `Subscribe — $${totalPrice.toFixed(2)}/${billingInterval === "year" ? "yr" : "mo"}`}
                  {!isLoading && <ArrowRight className="h-4 w-4" />}
                </Button>
                <p className="text-xs text-muted-foreground sm:text-right">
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
  billingInterval,
  onSelect,
}: {
  plan: Plan;
  isSelected: boolean;
  billingInterval: "month" | "year";
  onSelect: () => void;
}) {
  const displayPrice = billingInterval === "year" ? plan.annualPrice : plan.price;
  const effectiveMonthly = billingInterval === "year" ? (plan.annualPrice / 12).toFixed(2) : null;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "relative min-w-0 rounded-xl border p-4 text-left transition-all hover:border-primary/50 focus:outline-none sm:p-6",
        isSelected
          ? "border-primary bg-primary/5 ring-2 ring-primary shadow-lg shadow-primary/10"
          : "border-border bg-card hover:bg-accent/30",
        plan.highlight && !isSelected && "border-primary/40 bg-primary/[0.02]"
      )}
    >
      {/* Badge */}
      {plan.badge && (
        <div className="mb-3 inline-flex sm:absolute sm:-top-3 sm:left-1/2 sm:mb-0 sm:-translate-x-1/2">
          <Badge className="max-w-full bg-primary px-3 py-0.5 text-xs text-primary-foreground shadow">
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
          <h3 className="font-bold text-base break-words">{plan.name}</h3>
          <p className="text-xs text-muted-foreground break-words">{plan.description}</p>
        </div>
      </div>

      {/* Price */}
      <div className="mb-4">
        {billingInterval === "year" ? (
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-extrabold">${effectiveMonthly}</span>
              <span className="text-muted-foreground text-sm">/mo</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Billed ${displayPrice.toFixed(2)} annually
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-extrabold">${displayPrice}</span>
              <span className="text-muted-foreground text-sm">/mo</span>
            </div>
          </div>
        )}
      </div>

      {/* Capacity */}
      <div className="space-y-1.5 mb-4">
        {[
          { icon: <Users className="h-3.5 w-3.5" />, label: plan.users },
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
          <li key={f} className="flex items-center gap-2 text-xs">
            <Check className="h-3.5 w-3.5 text-green-500 shrink-0" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
    </button>
  );
}
