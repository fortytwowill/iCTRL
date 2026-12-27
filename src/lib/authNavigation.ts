export type LoginMode = "signin" | "signup";

type LocationLike = {
  pathname?: string;
  search?: string;
  hash?: string;
};

const APP_ORIGIN = "https://inventoryctrl.local";

/** The path when it stays inside this app, else null: a crafted `?next=` must not lead elsewhere. */
export function getSafeInternalPath(path: string | null | undefined): string | null {
  if (!path?.startsWith("/") || !URL.canParse(path, APP_ORIGIN)) return null;

  const url = new URL(path, APP_ORIGIN);
  // `/x/..//host` normalises to `//host`, which a browser reads as another site.
  if (url.origin !== APP_ORIGIN || url.pathname.startsWith("//") || url.pathname === "/login") return null;

  return `${url.pathname}${url.search}${url.hash}`;
}

export function getSafePathFromLocation(locationLike: LocationLike | null | undefined): string | null {
  if (!locationLike) return null;
  const { pathname, search, hash } = locationLike;
  if (!pathname) return null;
  return getSafeInternalPath(`${pathname}${search ?? ""}${hash ?? ""}`);
}

export function buildLoginHref({
  mode,
  next,
  expired,
}: {
  mode?: LoginMode;
  next?: string | null;
  expired?: boolean;
}): string {
  const params = new URLSearchParams();
  if (mode && mode !== "signin") {
    params.set("mode", mode);
  }
  if (expired) params.set("expired", "1");
  const safeNext = getSafeInternalPath(next);
  if (safeNext) {
    params.set("next", safeNext);
  }
  const qs = params.toString();
  return `/login${qs ? `?${qs}` : ""}`;
}

export function getLoginMode(value: string | null | undefined): LoginMode {
  return value === "signup" ? "signup" : "signin";
}
