import posthog from 'posthog-js';

// Configure PostHog - replace with your actual API key from PostHog
// You can get this from your PostHog project settings
const POSTHOG_API_KEY = import.meta.env.VITE_POSTHOG_API_KEY || 'phc_example_key';

export const initPostHog = () => {
  posthog.init(POSTHOG_API_KEY, {
    api_host: import.meta.env.VITE_POSTHOG_HOST || 'https://app.posthog.com',
    // Enable automatic event capture for page views
    capture_pageview: true,
    // Persist identity across sessions
    persistence: 'localStorage',
  });
};

export const identifyUser = (userId: string, userProperties?: Record<string, unknown>) => {
  posthog.identify(userId, userProperties);
};

export const setUserProperties = (properties: Record<string, unknown>) => {
  posthog.people.set(properties);
};

// ============ EVENT TYPES ============

export type ScanType = 'input' | 'output';

export type SubscriptionTier = 'free' | 'pro' | 'enterprise';

export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'none';

export type UserRole = 'master_admin' | 'admin' | 'manager' | 'user' | 'viewer';

// ============ ANALYTICS EVENTS ============

// --- Authentication Events ---
export const trackLogin = (method?: string) => {
  posthog.capture('user_logged_in', { method });
};

export const trackLoginFailed = (reason?: string) => {
  posthog.capture('user_login_failed', { reason });
};

export const trackLogout = () => {
  posthog.capture('user_logged_out');
};

export const trackSignup = () => {
  posthog.capture('user_signed_up');
};

// --- Scanner Events ---
export const trackScanStarted = () => {
  posthog.capture('scan_started');
};

export const trackScanSuccess = (props: {
  scanType: ScanType;
  scanDurationMs?: number;
  itemCount: number;
}) => {
  posthog.capture('scan_success', props);
};

export const trackScanFailed = (props: {
  errorType: string;
  scanType?: ScanType;
}) => {
  posthog.capture('scan_failed', props);
};

export const trackScanTypeChanged = (newType: ScanType, previousType: ScanType) => {
  posthog.capture('scan_type_changed', { newType, previousType });
};

export const trackSessionCompleted = (props: {
  totalItems: number;
  sessionDurationMs: number;
  scanType: ScanType;
}) => {
  posthog.capture('scan_session_completed', props);
};

// --- Setup Wizard Events ---
export const trackWizardStepStarted = (step: number, stepName: string) => {
  posthog.capture('wizard_step_started', { step, stepName });
};

export const trackWizardStepCompleted = (step: number, stepName: string) => {
  posthog.capture('wizard_step_completed', { step, stepName });
};

export const trackWizardAbandoned = (props: {
  lastCompletedStep?: number;
  totalTimeSpentMs?: number;
}) => {
  posthog.capture('wizard_abandoned', props);
};

export const trackWizardCompleted = (props: {
  totalSteps: number;
  totalTimeSpentMs: number;
}) => {
  posthog.capture('wizard_completed', props);
};

// --- Subscription Events ---
export const trackSubscriptionViewed = () => {
  posthog.capture('subscription_viewed');
};

export const trackPlanSelected = (plan: SubscriptionTier) => {
  posthog.capture('plan_selected', { plan });
};

export const trackCheckoutStarted = (props: {
  plan: SubscriptionTier;
  billingPeriod: 'monthly' | 'yearly';
}) => {
  posthog.capture('checkout_started', props);
};

export const trackCheckoutCompleted = (props: {
  plan: SubscriptionTier;
  billingPeriod: 'monthly' | 'yearly';
  amount: number;
}) => {
  posthog.capture('checkout_completed', props);
};

export const trackTrialStarted = () => {
  posthog.capture('trial_started');
};

export const trackTrialConverted = () => {
  posthog.capture('trial_converted');
};

export const trackTrialExpired = () => {
  posthog.capture('trial_expired');
};

export const trackSubscriptionCanceled = () => {
  posthog.capture('subscription_canceled');
};

// --- Inventory Management Events ---
export const trackItemCreated = (props: {
  itemCount: number;
  hasImage: boolean;
}) => {
  posthog.capture('item_created', props);
};

export const trackItemUpdated = (props: {
  fieldCount: number;
}) => {
  posthog.capture('item_updated', props);
};

export const trackItemDeleted = (props: {
  itemCount: number;
}) => {
  posthog.capture('item_deleted', props);
};

export const trackCategoryCreated = () => {
  posthog.capture('category_created');
};

export const trackPersonnelAdded = () => {
  posthog.capture('personnel_added');
};

export const trackProjectCreated = () => {
  posthog.capture('project_created');
};

export const trackQRCodeGenerated = () => {
  posthog.capture('qr_code_generated');
};

export const trackBulkOperation = (props: {
  operationType: string;
  affectedCount: number;
}) => {
  posthog.capture('bulk_operation', props);
};

// --- Logs & Reports Events ---
export const trackLogsViewed = (logType: 'input' | 'output') => {
  posthog.capture('logs_viewed', { logType });
};

export const trackFilterApplied = (props: {
  filterType: string;
  filterCount: number;
}) => {
  posthog.capture('filter_applied', props);
};

export const trackSearchPerformed = (props: {
  queryLength: number;
  resultCount?: number;
}) => {
  posthog.capture('search_performed', props);
};

export const trackExportRequested = (props: {
  exportType: 'excel' | 'pdf' | 'csv';
  recordCount: number;
  sourcePage: string;
}) => {
  posthog.capture('export_requested', props);
};

// --- Dashboard Events ---
export const trackDashboardViewed = () => {
  posthog.capture('dashboard_viewed');
};

export const trackDateRangeChanged = (props: {
  startDate: string;
  endDate: string;
}) => {
  posthog.capture('date_range_changed', props);
};

export const trackChartInteraction = (props: {
  chartType: string;
  action: 'zoom' | 'filter' | 'tooltip' | 'export';
}) => {
  posthog.capture('chart_interaction', props);
};

// --- Settings Events ---
export const trackSettingsChanged = (props: {
  settingCategory: string;
  settingKey: string;
}) => {
  posthog.capture('settings_changed', props);
};

export default posthog;
