import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CreditCard,
  FileText,
  Loader2,
  Package,
  Users,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { parseFunctionInvokeError } from "@/lib/supabaseFunctionError";
import { getPlanLimitsSnapshot, type PlanLimitsSnapshot } from "@/lib/planLimits";
import { canManageBilling } from "@/lib/billingAccess";
import {
  getDowngradeTierComparison,
  getLowerTierOptions,
  getNextTier,
  getNextTierComparison,
  getPlanDefinition,
  isPaidPlan,
  type PaidPlanTier,
} from "@/lib/planCatalog";
import {
  trackBillingPlanViewed,
  trackPlanCancelInitiated,
  trackPlanDowngradeScheduled,
  trackPlanUpgradeStarted,
  trackSubscriptionCanceled,
} from "@/lib/analytics";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type OrgSubscriptionRow = {
  plan: string;
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  migration_addon_status: string | null;
  migration_addon_tier: string | null;
  pending_downgrade_plan: "starter" | "business" | null;
  pending_downgrade_effective_at: string | null;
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
  const [isDowngrading, setIsDowngrading] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [effectivePlan, setEffectivePlan] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<OrgSubscriptionRow | null>(null);
  const [snapshot, setSnapshot] = useState<PlanLimitsSnapshot | null>(null);
  const [selectedDowngradePlan, setSelectedDowngradePlan] = useState<PaidPlanTier | null>(null);
  const [upgradeInterval, setUpgradeInterval] = useState<"month" | "year">("month");
  const [downgradeInterval, setDowngradeInterval] = useState<"month" | "year">("month");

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

      setSnapshot(await getPlanLimitsSnapshot());
    } catch (loadError) {
      setError((loadError as Error).message || "Failed to load billing details.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const getAccessToken = useCallback(async () => {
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

    return activeSession.access_token;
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
    if (!activePaidPlan) return;
    trackBillingPlanViewed({
      plan: activePaidPlan,
      status: subscription?.status ?? undefined,
    });
  }, [activePaidPlan, subscription?.status]);

  const lowerTierOptions = useMemo(
    () => (activePaidPlan ? getLowerTierOptions(activePaidPlan) : []),
    [activePaidPlan]
  );

  useEffect(() => {
    setSelectedDowngradePlan((previousPlan) => {
      if (!lowerTierOptions.length) return null;
      if (previousPlan && lowerTierOptions.includes(previousPlan)) return previousPlan;
      return lowerTierOptions[0] ?? null;
    });
  }, [lowerTierOptions]);

  useEffect(() => {
    if (!isLoading && !error && !activePaidPlan) {
      navigate("/subscribe", { replace: true });
    }
  }, [activePaidPlan, error, isLoading, navigate]);

  const currentPlan = activePaidPlan ? getPlanDefinition(activePaidPlan) : null;
  const nextTier = activePaidPlan ? getNextTier(activePaidPlan) : null;
  const nextComparison = activePaidPlan ? getNextTierComparison(activePaidPlan) : null;
  const downgradeComparison =
    activePaidPlan && selectedDowngradePlan
      ? getDowngradeTierComparison(activePaidPlan, selectedDowngradePlan)
      : null;

  const seatsUsed = snapshot ? snapshot.currentUsers + snapshot.pendingInvitations : 0;
  const hasPendingDowngrade = Boolean(subscription?.pending_downgrade_plan);
  const hasPendingCancellation = Boolean(subscription?.cancel_at_period_end);
  const hasPendingChange = hasPendingDowngrade || hasPendingCancellation;

  const downgradeBlockers = useMemo(() => {
    if (!snapshot || !downgradeComparison) return [] as string[];

    const blockers: string[] = [];
    if (downgradeComparison.target.maxUsers !== null && seatsUsed > downgradeComparison.target.maxUsers) {
      blockers.push(
        `Users exceed ${downgradeComparison.target.name} limit (${seatsUsed}/${downgradeComparison.target.maxUsers}).`
      );
    }
    if (downgradeComparison.target.maxItems !== null && snapshot.currentItems > downgradeComparison.target.maxItems) {
      blockers.push(
        `Items exceed ${downgradeComparison.target.name} limit (${snapshot.currentItems}/${downgradeComparison.target.maxItems}).`
      );
    }

    return blockers;
  }, [downgradeComparison, seatsUsed, snapshot]);

  const canUpgrade = canManageBilling(role) && Boolean(nextTier) && !hasPendingChange;
  const canDowngrade =
    canManageBilling(role) &&
    Boolean(downgradeComparison) &&
    !hasPendingCancellation &&
    downgradeBlockers.length === 0;
  const canCancel = canManageBilling(role) && !hasPendingCancellation;

  const handleUpgrade = async () => {
    if (!nextTier || !canUpgrade) return;

    setIsUpgrading(true);
    setError(null);
    setSuccess(null);

    try {
      if (activePaidPlan) {
        trackPlanUpgradeStarted({
          fromPlan: activePaidPlan,
          toPlan: nextTier,
        });
      }

      const accessToken = await getAccessToken();
      const response = await supabase.functions.invoke("upgrade-subscription-plan", {
        body: { targetPlan: nextTier, interval: upgradeInterval },
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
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

  const handleScheduleDowngrade = async () => {
    if (!selectedDowngradePlan || !canDowngrade) return;

    setIsDowngrading(true);
    setError(null);
    setSuccess(null);

    try {
      const accessToken = await getAccessToken();
      const response = await supabase.functions.invoke("schedule-subscription-downgrade", {
        body: { targetPlan: selectedDowngradePlan, interval: downgradeInterval },
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (response.error) {
        const parsed = await parseFunctionInvokeError(response.error);
        throw new Error(parsed.message || response.error.message);
      }

      setSuccess(
        `Downgrade to ${selectedDowngradePlan} scheduled for ${formatDate(
          subscription?.current_period_end ?? null
        )}.`
      );
      if (activePaidPlan) {
        trackPlanDowngradeScheduled({
          fromPlan: activePaidPlan,
          toPlan: selectedDowngradePlan,
        });
      }
      await loadBillingData();
    } catch (downgradeError) {
      setError((downgradeError as Error).message || "Failed to schedule downgrade.");
    } finally {
      setIsDowngrading(false);
    }
  };

  const handleCancel = async () => {
    if (!canCancel) return;

    setIsCanceling(true);
    setError(null);
    setSuccess(null);

    try {
      if (activePaidPlan) {
        trackPlanCancelInitiated({ fromPlan: activePaidPlan });
      }

      const accessToken = await getAccessToken();
      const response = await supabase.functions.invoke("cancel-subscription", {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (response.error) {
        const parsed = await parseFunctionInvokeError(response.error);
        throw new Error(parsed.message || response.error.message);
      }

      setSuccess("Cancellation scheduled for period end.");
      trackSubscriptionCanceled({ plan: activePaidPlan ?? undefined });
      await loadBillingData();
    } catch (cancelError) {
      setError((cancelError as Error).message || "Failed to schedule cancellation.");
    } finally {
      setIsCanceling(false);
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
        <p className="text-muted-foreground">Review your subscription, limits, and upcoming billing changes.</p>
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

      {hasPendingChange && (
        <Card className="glass-card border-amber-500/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <XCircle className="h-5 w-5 text-amber-500" />
              Pending Billing Change
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {hasPendingDowngrade && subscription?.pending_downgrade_plan && (
              <p>
                Downgrade to{" "}
                <strong>
                  {getPlanDefinition(subscription.pending_downgrade_plan)?.name ?? subscription.pending_downgrade_plan}
                </strong>{" "}
                is scheduled for <strong>{formatDate(subscription.pending_downgrade_effective_at)}</strong>.
                You keep your current paid tier until then, but user/item limits are enforced immediately at the target tier.
              </p>
            )}
            {hasPendingCancellation && (
              <p>
                Cancellation is scheduled for <strong>{formatDate(subscription?.current_period_end ?? null)}</strong>.
                Paid access remains active until that date.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-primary" />
              Current Plan Tier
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
            <CardDescription>Current usage against active enforcement limits.</CardDescription>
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
            {snapshot && snapshot.enforcementPlan !== snapshot.plan && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Enforcement lock active: limits are currently enforced as {snapshot.enforcementPlan}.
              </p>
            )}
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
                <div className="pt-2">
                  <span className="text-xs font-semibold uppercase text-muted-foreground mr-3">Billing Cycle</span>
                  <Select
                    value={upgradeInterval}
                    onValueChange={(val) => setUpgradeInterval(val as "month" | "year")}
                  >
                    <SelectTrigger className="w-[180px] h-8 text-xs inline-flex">
                      <SelectValue placeholder="Billing interval" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="month">Monthly (${nextComparison.next.price.toFixed(2)}/mo)</SelectItem>
                      <SelectItem value="year">Annually (${nextComparison.next.annualPrice.toFixed(2)}/yr)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {hasPendingChange && (
                <p className="text-sm text-muted-foreground">
                  Clear pending downgrade/cancellation before upgrading.
                </p>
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

      <Card className="glass-card">
        <CardHeader>
          <CardTitle>Downgrade</CardTitle>
          <CardDescription>
            Downgrades apply at period end, but lower-tier user/item limits are enforced immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {lowerTierOptions.length > 0 ? (
            <>
              <div className="max-w-xs flex flex-col gap-3">
                <Select
                  value={selectedDowngradePlan ?? undefined}
                  onValueChange={(value) => setSelectedDowngradePlan(value as PaidPlanTier)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select target tier" />
                  </SelectTrigger>
                  <SelectContent>
                    {lowerTierOptions.map((tier) => {
                      const tierDef = getPlanDefinition(tier);
                      return (
                        <SelectItem key={tier} value={tier}>
                          {tierDef?.name ?? tier}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>

                {selectedDowngradePlan && (
                  <Select
                    value={downgradeInterval}
                    onValueChange={(val) => setDowngradeInterval(val as "month" | "year")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Billing interval" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="month">Monthly (${getPlanDefinition(selectedDowngradePlan)?.price.toFixed(2)}/mo)</SelectItem>
                      <SelectItem value="year">Annually (${getPlanDefinition(selectedDowngradePlan)?.annualPrice.toFixed(2)}/yr)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>

              {downgradeComparison && (
                <div className="rounded-md border bg-muted/30 p-4 text-sm space-y-2">
                  <p>
                    <strong>Target:</strong> {downgradeComparison.target.name}
                  </p>
                  <p>
                    <strong>Users:</strong> {downgradeComparison.target.usersLabel} ({downgradeComparison.lostUsers})
                  </p>
                  <p>
                    <strong>Items:</strong> {downgradeComparison.target.itemsLabel} ({downgradeComparison.lostItems})
                  </p>
                </div>
              )}

              {downgradeBlockers.length > 0 && (
                <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive space-y-1">
                  {downgradeBlockers.map((blocker) => (
                    <p key={blocker}>{blocker}</p>
                  ))}
                </div>
              )}

              {hasPendingCancellation && (
                <p className="text-sm text-muted-foreground">
                  Cancellation is already scheduled. Downgrade is unavailable until cancellation is removed.
                </p>
              )}

              <Button
                className="w-full sm:w-auto"
                variant="outline"
                onClick={handleScheduleDowngrade}
                disabled={!canDowngrade || isDowngrading}
              >
                {isDowngrading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <ArrowDownLeft className="mr-2 h-4 w-4" />
                )}
                {isDowngrading ? "Scheduling..." : "Schedule Downgrade"}
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No lower paid tier is available from your current plan.</p>
          )}
        </CardContent>
      </Card>

      <Card className="glass-card">
        <CardHeader>
          <CardTitle>Cancel Subscription</CardTitle>
          <CardDescription>Cancel at period end and keep paid access until your current cycle closes.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasPendingCancellation ? (
            <p className="text-sm text-muted-foreground">
              Cancellation already scheduled for {formatDate(subscription?.current_period_end ?? null)}.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Your plan will remain active until {formatDate(subscription?.current_period_end ?? null)}.
            </p>
          )}

          <Button
            className="w-full sm:w-auto"
            variant="destructive"
            onClick={handleCancel}
            disabled={!canCancel || isCanceling}
          >
            {isCanceling ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <XCircle className="mr-2 h-4 w-4" />
            )}
            {isCanceling ? "Scheduling..." : "Cancel at Period End"}
          </Button>
        </CardContent>
      </Card>
      <div className="flex items-center justify-center pt-2 pb-4">
        <Link
          to="/legal/terms"
          className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <FileText className="h-4 w-4" />
          Terms and Conditions
        </Link>
        <span aria-hidden="true" className="text-muted-foreground">&middot;</span>
        <Link
          to="/legal/privacy"
          className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <FileText className="h-4 w-4" />
          Privacy Policy
        </Link>
      </div>
    </div>
  );
}
