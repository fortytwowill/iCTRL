import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Check,
  CreditCard,
  Loader2,
  Package,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { parseFunctionInvokeError } from "@/lib/supabaseFunctionError";
import { getPlanLimitsSnapshot, type PlanLimitsSnapshot } from "@/lib/planLimits";
import { canManageBilling, getBillingPermissionMessage } from "@/lib/billingAccess";
import {
  getNextTier,
  getNextTierComparison,
  getPlanDefinition,
  isPaidPlan,
  type PaidPlanTier,
} from "@/lib/planCatalog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type OrgSubscriptionRow = {
  plan: string;
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  migration_addon_status: string | null;
  migration_addon_tier: string | null;
};

const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function formatUsage(current: number, max: number | null) {
  if (max === null) return `${current} / Unlimited`;
  return `${current} / ${max}`;
}

function formatDate(value: string | null) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function BillingPlan() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [effectivePlan, setEffectivePlan] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<OrgSubscriptionRow | null>(null);
  const [snapshot, setSnapshot] = useState<PlanLimitsSnapshot | null>(null);

  const loadBillingData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const [{ data: planData, error: planError }, { data: subscriptionData, error: subscriptionError }] =
        await Promise.all([
          supabase.rpc("get_effective_plan"),
          supabase.rpc("get_org_subscription"),
        ]);

      if (planError) throw planError;
      if (subscriptionError) throw subscriptionError;

      const nextSubscription = Array.isArray(subscriptionData)
        ? (subscriptionData[0] as OrgSubscriptionRow | undefined) ?? null
        : null;

      setEffectivePlan((planData as string | null) ?? null);
      setSubscription(nextSubscription);

      const nextSnapshot = await getPlanLimitsSnapshot();
      setSnapshot(nextSnapshot);
    } catch (loadError) {
      setError((loadError as Error).message || "Failed to load billing details.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBillingData().catch(() => {
      // Error is handled in loadBillingData state.
    });
  }, [loadBillingData]);

  const activePaidPlan = useMemo<PaidPlanTier | null>(() => {
    if (isPaidPlan(effectivePlan)) return effectivePlan;
    if (isPaidPlan(subscription?.plan)) return subscription.plan;
    return null;
  }, [effectivePlan, subscription?.plan]);

  useEffect(() => {
    if (!isLoading && !error && !activePaidPlan) {
      navigate("/subscribe", { replace: true });
    }
  }, [activePaidPlan, error, isLoading, navigate]);

  const currentPlan = activePaidPlan ? getPlanDefinition(activePaidPlan) : null;
  const nextTier = activePaidPlan ? getNextTier(activePaidPlan) : null;
  const nextComparison = activePaidPlan ? getNextTierComparison(activePaidPlan) : null;
  const canUpgrade = canManageBilling(role) && Boolean(nextTier);

  const seatsUsed = snapshot ? snapshot.currentUsers + snapshot.pendingInvitations : 0;

  const handleUpgrade = async () => {
    if (!nextTier || !canUpgrade) return;

    setIsUpgrading(true);
    setError(null);
    setSuccess(null);

    try {
      const { data: initialSessionData } = await supabase.auth.getSession();
      if (!initialSessionData.session) throw new Error("Not authenticated");

      const now = Math.floor(Date.now() / 1000);
      const expiresAt = initialSessionData.session.expires_at ?? 0;
      const shouldRefresh = expiresAt - now < 60;

      const { data: refreshedData } = shouldRefresh
        ? await supabase.auth.refreshSession()
        : { data: initialSessionData };
      const activeSession = refreshedData.session ?? initialSessionData.session;
      if (!activeSession?.access_token) {
        throw new Error("Session expired. Please sign in again.");
      }

      const response = await supabase.functions.invoke("upgrade-subscription-plan", {
        body: { targetPlan: nextTier },
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${activeSession.access_token}`,
        },
      });

      if (response.error) {
        const parsed = await parseFunctionInvokeError(response.error);
        throw new Error(parsed.message || response.error.message);
      }

      setSuccess(`Plan upgraded to ${nextTier}.`);
      await loadBillingData();
    } catch (upgradeError) {
      setError((upgradeError as Error).message || "Failed to upgrade plan.");
    } finally {
      setIsUpgrading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!currentPlan) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error || "No paid plan found for this account."}
        </div>
        <Button onClick={() => navigate("/subscribe")}>Go to Subscribe</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold gradient-text">Billing & Plan</h1>
        <p className="text-muted-foreground">Review your current subscription and plan capacity.</p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-700 dark:text-green-400">
          {success}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-primary" />
              Current Plan
            </CardTitle>
            <CardDescription>{currentPlan.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Tier</span>
              <Badge>{currentPlan.name}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Price</span>
              <span className="font-medium">${currentPlan.price.toFixed(2)}/mo</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Status</span>
              <span className="font-medium capitalize">{subscription?.status ?? "active"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Renewal Date</span>
              <span className="font-medium">{formatDate(subscription?.current_period_end ?? null)}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader>
            <CardTitle>Usage</CardTitle>
            <CardDescription>Current usage against your tier limits.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Users className="h-4 w-4" />
                Users (active + pending)
              </span>
              <span className="font-medium">
                {snapshot ? formatUsage(seatsUsed, snapshot.maxUsers) : "N/A"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Package className="h-4 w-4" />
                Items
              </span>
              <span className="font-medium">
                {snapshot ? formatUsage(snapshot.currentItems, snapshot.maxItems) : "N/A"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="glass-card">
        <CardHeader>
          <CardTitle>Included Perks</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {currentPlan.features.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm">
                <Check className="h-4 w-4 text-green-500" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card className="glass-card">
        <CardHeader>
          <CardTitle>Upgrade</CardTitle>
          <CardDescription>
            {nextComparison
              ? `Upgrade from ${nextComparison.current.name} to ${nextComparison.next.name}.`
              : "You are already on the highest available tier."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {nextComparison ? (
            <>
              <div className="rounded-md border bg-muted/30 p-4 text-sm space-y-2">
                <p>
                  <strong>Users:</strong> {nextComparison.next.usersLabel} ({nextComparison.gainedUsers})
                </p>
                <p>
                  <strong>Items:</strong> {nextComparison.next.itemsLabel} ({nextComparison.gainedItems})
                </p>
              </div>
              {!canManageBilling(role) && (
                <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>{getBillingPermissionMessage(role)}</span>
                </div>
              )}
              <Button
                className="w-full sm:w-auto"
                onClick={handleUpgrade}
                disabled={!canUpgrade || isUpgrading}
              >
                {isUpgrading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUpRight className="mr-2 h-4 w-4" />
                )}
                {isUpgrading ? "Upgrading..." : `Upgrade to ${nextComparison.next.name}`}
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Enterprise includes the highest available limits and feature set.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
