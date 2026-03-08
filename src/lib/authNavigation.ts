import { isPaidPlan, type PaidPlanTier } from "@/lib/planCatalog";

export type LoginMode = "signin" | "signup";

type LocationLike = {
  pathname?: string;
  search?: string;
  hash?: string;
};

const APP_ORIGIN = "https://inventoryctrl.local";
const BLOCKED_POST_ACCEPTANCE_PATHS = new Set(["/login", "/legal/accept"]);

export function getSafeInternalPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//")) {
    return null;
  }

  const url = new URL(path, APP_ORIGIN);
  if (url.origin !== APP_ORIGIN || url.pathname === "/login") {
    return null;
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

export function getSafePathFromLocation(locationLike: LocationLike | null | undefined): string | null {
  if (!locationLike?.pathname) {
    return null;
  }

  return getSafeInternalPath(
    `${locationLike.pathname}${locationLike.search ?? ""}${locationLike.hash ?? ""}`,
  );
}

export function appendPlanToSubscribePath(
  path: string,
  plan: PaidPlanTier | null | undefined,
): string {
  const safePath = getSafeInternalPath(path);
  if (!safePath) {
    return "/";
  }

  if (!plan) {
    return safePath;
  }

  const url = new URL(safePath, APP_ORIGIN);
  if (url.pathname !== "/subscribe") {
    return safePath;
  }

  if (!url.searchParams.has("plan")) {
    url.searchParams.set("plan", plan);
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

export function getSafePostTermsPath(path: string | null | undefined): string {
  const safePath = getSafeInternalPath(path);
  if (!safePath) {
    return "/";
  }

  const url = new URL(safePath, APP_ORIGIN);
  if (BLOCKED_POST_ACCEPTANCE_PATHS.has(url.pathname)) {
    return "/";
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

export function buildTermsAcceptanceHref(next: string | null | undefined): string {
  const safeNext = getSafePostTermsPath(next);
  const params = new URLSearchParams();

  if (safeNext !== "/") {
    params.set("next", safeNext);
  }

  const query = params.toString();
  return query ? `/legal/accept?${query}` : "/legal/accept";
}

export function buildLoginHref({
  mode,
  next,
  plan,
}: {
  mode: LoginMode;
  next?: string | null;
  plan?: PaidPlanTier | null;
}): string {
  const params = new URLSearchParams();
  params.set("mode", mode);

  const safeNext = getSafeInternalPath(next);
  if (safeNext) {
    params.set("next", safeNext);
  }

  if (plan) {
    params.set("plan", plan);
  }

  return `/login?${params.toString()}`;
}

export function getLoginMode(value: string | null | undefined): LoginMode {
  return value === "signup" ? "signup" : "signin";
}

export function getPaidPlanParam(value: string | null | undefined): PaidPlanTier | null {
  return isPaidPlan(value) ? value : null;
}
