import type { LabelFormat } from "@shared/label-format";
import type { OrgRole } from "@shared/org-roles";
import i18n from "@/i18n";
import { buildLoginHref } from "@/lib/authNavigation";

/** GET /api/auth/me, server/routes/auth.ts. */
export interface MeResponse {
  user?: {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    /** Free-form JSON in the database; AuthContext validates it. */
    labelFormat?: unknown;
    language?: string | null;
  } | null;
  organization?: { id: string; name?: string | null } | null;
  membership?: { id: string; organization_id: string; user_id: string; role: string } | null;
}

interface ProfileResponse {
  user?: Pick<NonNullable<MeResponse["user"]>, "id" | "name" | "labelFormat"> | null;
}

/** A member of the current organisation, as GET /api/users returns them. */
export interface OrganizationMember {
  id: string;
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string;
  created_at: string | null;
}

export interface OrganizationInvitation {
  id: string;
  email: string;
  role: string;
  status: string;
  expires_at: string | null;
  created_at: string | null;
}

/**
 * The invite endpoint answers with a `code` instead of failing outright when
 * the row was written but the mail was not sent, so the UI can say "saved, not
 * delivered" rather than implying the whole thing failed.
 */
export interface InviteResult {
  code?: "already_pending" | "email_failed";
  invitation?: OrganizationInvitation;
}

export interface InvitationPreview {
  organizationName: string;
  inviterName: string;
  inviterEmail: string;
  role: string;
}

const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Sends the browser to sign-in when an answer says the session is gone. requireAuth
 * (server/lib/auth-middleware.ts) is the only source of 401 on the application's own routes. A full navigation on purpose: the
 * query cache and the auth state leave with the page, so nothing of the old session stays on
 * screen. False on /login itself, where there is nowhere further to go.
 */
export function expireSessionOn401(status: number): boolean {
  if (status !== 401 || window.location.pathname === "/login") return false;
  const { pathname, search, hash } = window.location;
  window.location.assign(buildLoginHref({ expired: true, next: `${pathname}${search}${hash}` }));
  return true;
}

/** The server's own reason for a refusal; null when the body is not ours, a proxy's error page for instance. */
export async function serverReason(res: Response): Promise<string | null> {
  const body: unknown = await res.json().catch(() => null);
  if (!body || typeof body !== "object") return null;
  if ("error" in body && typeof body.error === "string") return body.error;
  if ("message" in body && typeof body.message === "string") return body.message;
  return null;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /**
   * Whether to give up after 15 seconds. On for reads. Off for writes unless asked for: the
   * server may have finished a write whose answer never came, and a second try would repeat it.
   */
  timeout?: boolean;
}

export async function request<T>(
  path: string,
  { method = "GET", body, signal, timeout = method === "GET" }: RequestOptions = {},
): Promise<T> {
  const signals = [signal, timeout ? AbortSignal.timeout(REQUEST_TIMEOUT_MS) : undefined].filter(
    (s) => s !== undefined,
  );
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "include",
    signal: signals.length > 0 ? AbortSignal.any(signals) : undefined,
    headers: body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (!res.ok) {
    // The page is leaving for sign-in: never settle, so no caller toasts "Unauthorized" on the way out.
    if (expireSessionOn401(res.status)) return new Promise<never>(() => {});
    throw new ApiError(
      (await serverReason(res)) || i18n.t("misc.requestFailed", { status: res.status }),
      res.status,
    );
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  users: {
    list: (signal?: AbortSignal) => request<OrganizationMember[]>("/users", { signal }),
    updateRole: (memberId: string, role: OrgRole) =>
      request<OrganizationMember>(`/users/${memberId}/role`, {
        method: "PATCH",
        body: { role },
        timeout: true,
      }),
    // Removes the membership, not the person: they may belong to other orgs.
    remove: (memberId: string) => request<unknown>(`/users/${memberId}`, { method: "DELETE", timeout: true }),
  },
  invitations: {
    list: (signal?: AbortSignal) => request<OrganizationInvitation[]>("/invitations", { signal }),
    create: (email: string, role: OrgRole) =>
      request<InviteResult>("/invitations", { method: "POST", body: { email, role }, timeout: true }),
    remove: (id: string) => request<unknown>(`/invitations/${id}`, { method: "DELETE", timeout: true }),
  },
  auth: {
    me: () => request<MeResponse>("/auth/me"),
    updateProfile: (data: { name?: string; language?: string; labelFormat?: LabelFormat }) =>
      request<ProfileResponse>("/auth/profile", { method: "PATCH", body: data, timeout: true }),
    createOrganization: (data: { name: string; slug: string }) =>
      request<unknown>("/auth/organization/create", { method: "POST", body: data, timeout: true }),
    invitation: (invitationId: string) =>
      request<InvitationPreview>(`/auth/invitations/${encodeURIComponent(invitationId)}`),
    acceptInvitation: (invitationId: string) =>
      request<unknown>("/auth/invitations/accept", { method: "POST", body: { invitationId }, timeout: true }),
  },
};
