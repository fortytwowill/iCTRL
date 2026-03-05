import posthog from 'posthog-js';

const POSTHOG_API_KEY = (import.meta.env.VITE_POSTHOG_API_KEY ?? '').trim();
const POSTHOG_HOST = (import.meta.env.VITE_POSTHOG_HOST ?? 'https://app.posthog.com').trim();
const PLACEHOLDER_KEYS = new Set(['', 'phc_example_key', 'your_posthog_api_key_here']);
const ANALYTICS_ENABLED = !PLACEHOLDER_KEYS.has(POSTHOG_API_KEY);
let hasInitialized = false;

function safeCapture(event: string, properties?: Record<string, unknown>) {
  if (!ANALYTICS_ENABLED) return;
  posthog.capture(event, properties);
}

export const initPostHog = () => {
  if (!ANALYTICS_ENABLED || hasInitialized) return;
  posthog.init(POSTHOG_API_KEY, {
    api_host: POSTHOG_HOST,
    capture_pageview: true,
    capture_pageleave: true,
    persistence: 'localStorage',
  });
  hasInitialized = true;
};

export const identifyUser = (userId: string, userProperties?: Record<string, unknown>) => {
  if (!ANALYTICS_ENABLED) return;
  posthog.identify(userId, userProperties);
};

export const setUserProperties = (properties: Record<string, unknown>) => {
  if (!ANALYTICS_ENABLED) return;
  posthog.people.set(properties);
};

export const resetAnalyticsIdentity = () => {
  if (!ANALYTICS_ENABLED) return;
  posthog.reset();
};

// ============ EVENT TYPES ============

export type ScanType = 'input' | 'output';

export type SubscriptionTier = 'starter' | 'business' | 'enterprise';
export type BillingPeriod = 'monthly' | 'yearly';
export type ExportType = 'excel' | 'pdf' | 'csv';
export type LogType = 'input' | 'output';

export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'none';

export type UserRole = 'master_admin' | 'admin' | 'user' | 'read_only';

export type EffectivePlanTier = SubscriptionTier | 'trial' | 'pending' | 'expired' | 'none';

// ============ ANALYTICS EVENTS ============

// --- Authentication Events ---
export const trackLogin = (method?: string) => {
  safeCapture('user_logged_in', { method });
};

export const trackLoginFailed = (reason?: string) => {
  safeCapture('user_login_failed', { reason });
};

export const trackLogout = () => {
  safeCapture('user_logged_out');
};

export const trackSignup = () => {
  safeCapture('user_signed_up');
};

// --- Scanner Events ---
export const trackScanStarted = () => {
  safeCapture('scan_started');
};

export const trackScanSuccess = (props: {
  scanType: ScanType;
  scanDurationMs?: number;
  itemCount: number;
}) => {
  safeCapture('scan_success', props);
};

export const trackScanFailed = (props: {
  errorType: string;
  scanType?: ScanType;
}) => {
  safeCapture('scan_failed', props);
};

export const trackScanTypeChanged = (newType: ScanType, previousType: ScanType) => {
  safeCapture('scan_type_changed', { newType, previousType });
};

export const trackSessionCompleted = (props: {
  totalItems: number;
  sessionDurationMs: number;
  scanType: ScanType;
}) => {
  safeCapture('scan_session_completed', props);
};

// --- Setup Wizard Events ---
export const trackWizardStepStarted = (step: number, stepName: string) => {
  safeCapture('wizard_step_started', { step, stepName });
};

export const trackWizardStepCompleted = (step: number, stepName: string) => {
  safeCapture('wizard_step_completed', { step, stepName });
};

export const trackWizardAbandoned = (props: {
  lastCompletedStep?: number;
  totalTimeSpentMs?: number;
}) => {
  safeCapture('wizard_abandoned', props);
};

export const trackWizardCompleted = (props: {
  totalSteps: number;
  totalTimeSpentMs: number;
}) => {
  safeCapture('wizard_completed', props);
};

// --- Subscription Events ---
export const trackSubscriptionViewed = () => {
  safeCapture('subscription_viewed');
};

export const trackPlanSelected = (plan: SubscriptionTier) => {
  safeCapture('plan_selected', { plan });
};

export const trackCheckoutStarted = (props: {
  plan: SubscriptionTier;
  billingPeriod: BillingPeriod;
}) => {
  safeCapture('checkout_started', props);
};

export const trackCheckoutCompleted = (props: {
  plan: SubscriptionTier;
  billingPeriod: BillingPeriod;
  amount: number;
}) => {
  safeCapture('checkout_completed', props);
};

export const trackTrialStarted = (props?: { source?: string }) => {
  safeCapture('trial_started', props);
};

export const trackTrialConverted = (props?: { convertedToPlan?: SubscriptionTier }) => {
  safeCapture('trial_converted', props);
};

export const trackTrialExpired = (props?: { previousPlan?: 'trial' | 'pending' }) => {
  safeCapture('trial_expired', props);
};

export const trackSubscriptionCanceled = (props?: { plan?: SubscriptionTier }) => {
  safeCapture('subscription_canceled', props);
};

// --- Inventory Management Events ---
export const trackItemCreated = (props: {
  itemCount: number;
  hasImage: boolean;
}) => {
  safeCapture('item_created', props);
};

export const trackItemUpdated = (props: {
  fieldCount: number;
}) => {
  safeCapture('item_updated', props);
};

export const trackItemDeleted = (props: {
  itemCount: number;
}) => {
  safeCapture('item_deleted', props);
};

export const trackCategoryCreated = () => {
  safeCapture('category_created');
};

export const trackPersonnelAdded = () => {
  safeCapture('personnel_added');
};

export const trackProjectCreated = () => {
  safeCapture('project_created');
};

export const trackQRCodeGenerated = (props?: {
  sourcePage: 'dashboard' | 'manage';
  itemCode?: string;
}) => {
  safeCapture('qr_code_generated', props);
};

export const trackBulkOperation = (props: {
  operationType: string;
  affectedCount: number;
}) => {
  safeCapture('bulk_operation', props);
};

// --- Logs & Reports Events ---
export const trackLogsViewed = (logType: 'input' | 'output') => {
  safeCapture('logs_viewed', { logType });
};

export const trackFilterApplied = (props: {
  filterType: string;
  filterCount: number;
}) => {
  safeCapture('filter_applied', props);
};

export const trackSearchPerformed = (props: {
  queryLength: number;
  resultCount?: number;
}) => {
  safeCapture('search_performed', props);
};

export const trackExportRequested = (props: {
  exportType: ExportType;
  recordCount: number;
  sourcePage: string;
}) => {
  safeCapture('export_requested', props);
};

// --- Dashboard Events ---
export const trackDashboardViewed = (props?: {
  viewMode?: 'table' | 'grid';
}) => {
  safeCapture('dashboard_viewed', props);
};

export const trackDateRangeChanged = (props: {
  startDate: string;
  endDate: string;
}) => {
  safeCapture('date_range_changed', props);
};

export const trackChartInteraction = (props: {
  chartType: string;
  action: 'zoom' | 'filter' | 'tooltip' | 'export';
}) => {
  safeCapture('chart_interaction', props);
};

// --- Settings Events ---
export const trackSettingsChanged = (props: {
  settingCategory: string;
  settingKey: string;
}) => {
  safeCapture('settings_changed', props);
};

// --- Billing & Plan Management Events ---
export const trackBillingPlanViewed = (props?: {
  plan?: SubscriptionTier;
  status?: string;
}) => {
  safeCapture('billing_plan_viewed', props);
};

export const trackPlanUpgradeStarted = (props: {
  fromPlan: SubscriptionTier;
  toPlan: SubscriptionTier;
}) => {
  safeCapture('plan_upgrade_started', props);
};

export const trackPlanDowngradeScheduled = (props: {
  fromPlan: SubscriptionTier;
  toPlan: SubscriptionTier;
}) => {
  safeCapture('plan_downgrade_scheduled', props);
};

export const trackPlanCancelInitiated = (props: {
  fromPlan: SubscriptionTier;
}) => {
  safeCapture('plan_cancel_initiated', props);
};

// --- Inventory Management (Expanded) ---
export const trackItemRestocked = (props: {
  itemCode: string;
  quantity: number;
}) => {
  safeCapture('item_restocked', props);
};

export const trackVendorCreated = (props: {
  vendorName: string;
}) => {
  safeCapture('vendor_created', props);
};

export const trackVendorUpdated = (props: {
  vendorId: string;
}) => {
  safeCapture('vendor_updated', props);
};

export const trackCategoryUpdated = (props: {
  categoryId: string;
}) => {
  safeCapture('category_updated', props);
};

export const trackCategoryDeleted = (props: {
  categoryId: string;
}) => {
  safeCapture('category_deleted', props);
};

export const trackProjectUpdated = (props: {
  projectId: string;
}) => {
  safeCapture('project_updated', props);
};

export const trackProjectDeleted = (props: {
  projectId: string;
}) => {
  safeCapture('project_deleted', props);
};

export const trackProjectItemsExported = (props: {
  projectName: string;
  itemCount: number;
}) => {
  safeCapture('project_items_exported', props);
};

// --- Organization & Team ---
export const trackInvitationSent = (props: {
  role: UserRole;
}) => {
  safeCapture('invitation_sent', props);
};

export const trackInvitationCanceled = (props: {
  invitationId: string;
}) => {
  safeCapture('invitation_canceled', props);
};

export const trackInvitationAccepted = (props: {
  invitationId?: string;
  role?: UserRole;
}) => {
  safeCapture('invitation_accepted', props);
};

export const trackUserRoleChanged = (props: {
  targetRole: UserRole;
  previousRole: UserRole;
}) => {
  safeCapture('user_role_changed', props);
};

export const trackUserRemoved = (props: {
  targetUserId: string;
}) => {
  safeCapture('user_removed', props);
};

// --- Profile & Security ---
export const trackProfileNameUpdated = () => {
  safeCapture('profile_name_updated');
};

export const trackPasswordChanged = () => {
  safeCapture('password_changed');
};

export const trackPasswordResetRequested = () => {
  safeCapture('password_reset_requested');
};

export default posthog;
