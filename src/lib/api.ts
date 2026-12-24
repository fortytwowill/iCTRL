import { buildLoginHref } from "@/lib/authNavigation";
/**
 * Relative by default so requests go through the Vite dev proxy and, in
 * production, the same origin that serves the app. An absolute
 * http://localhost:3001 made every call cross-origin, which `credentials:
 * 'include'` cannot carry a session cookie across without explicit CORS — and
 * 3001 is not this server's port any more.
 */
const API_BASE = import.meta.env.VITE_API_URL || "/api";

/**
 * Shapes below mirror what `server/routes/auth.ts` actually sends, which is
 * raw better-auth table rows under `user` / `organization` / `membership`.
 * They are deliberately partial: the endpoint does not yet return a label
 * format or a platform-admin flag, so those stay out of the contract instead
 * of being typed as present and arriving undefined.
 */
export interface MeResponse {
  user?: {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    /**
     * Parsed from `user.label_format` by GET /api/auth/me. Typed as unknown
     * because the column holds free-form JSON; AuthContext validates it.
     */
    labelFormat?: unknown;
    language?: string | null;
  } | null;
  organization?: { id: string; name?: string | null } | null;
  membership?: { id: string; organization_id: string; user_id: string; role: string } | null;
}

export interface ProfileResponse {
  user?: { id: string; name?: string | null; email?: string | null; image?: string | null } | null;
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

/** What an invited person is shown before joining. */
export interface InvitationPreview {
  organizationName: string;
  inviterName: string;
  inviterEmail: string;
  role: string;
}

/**
 * Bound on every API call: a hung server or dead connection must surface as an
 * error the UI can show, not a spinner that never ends. A caller that manages
 * its own cancellation passes a `signal`, which then replaces this default.
 */
export const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Sends the browser to sign-in when an answer says the session is gone. requireAuth
 * (server/lib/auth-middleware.ts) is the only source of 401 on the application's own routes, so
 * this one check covers every caller of failWithServerReason. A full navigation on purpose: the
 * query cache and the auth state leave with the page, so nothing of the old session stays on
 * screen. False on /login itself, where there is nowhere further to go.
 */
export function expireSessionOn401(status: number): boolean {
  if (status !== 401 || window.location.pathname === "/login") return false;
  const { pathname, search, hash } = window.location;
  window.location.assign(buildLoginHref({ expired: true, next: `${pathname}${search}${hash}` }));
  return true;
}

/**
 * Fails with the server's own reason, so a refusal the API took the trouble to
 * word ("Your role does not allow changes in this organization") reaches the
 * user. The fallback applies when the body is empty or is not the `{ error }`
 * shape, an HTML error page from a proxy for instance.
 */
export async function failWithServerReason(res: Response, fallback: string): Promise<never> {
  // The page is leaving for sign-in: never settle, so no caller toasts "Unauthorized" on the way out.
  if (expireSessionOn401(res.status)) return new Promise<never>(() => {});
  const reason = await res
    .json()
    .then((body: unknown) => {
      if (!body || typeof body !== "object") return null;
      if ("error" in body && typeof body.error === "string") return body.error;
      if ("message" in body && typeof body.message === "string") return body.message;
      return null;
    })
    .catch(() => null);
  throw new Error(reason || fallback);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function fetchAuth<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    signal: options?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    credentials: "include",
  });

  if (!res.ok) await failWithServerReason(res, `HTTP ${res.status}`);

  return res.json();
}

export const api = {
  users: {
    list: () => fetchAuth<OrganizationMember[]>("/users"),
    updateRole: (userId: string, role: string) =>
      fetchAuth<OrganizationMember>(`/users/${userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }),
    // Removes the membership, not the person: they may belong to other orgs.
    remove: (userId: string) => fetchAuth<{ success?: boolean }>(`/users/${userId}`, { method: "DELETE" }),
  },
  invitations: {
    list: () => fetchAuth<OrganizationInvitation[]>("/invitations"),
    create: (email: string, role: string) =>
      fetchAuth<InviteResult>("/invitations", { method: "POST", body: JSON.stringify({ email, role }) }),
    remove: (id: string) => fetchAuth<{ success?: boolean }>(`/invitations/${id}`, { method: "DELETE" }),
  },
  auth: {
    me: () => fetchAuth<MeResponse>("/auth/me"),
    updateProfile: (data: Record<string, unknown>) =>
      fetchAuth<ProfileResponse>("/auth/profile", { method: "PATCH", body: JSON.stringify(data) }),
    createOrganization: (data: { name: string; slug: string }) =>
      fetchAuth<{ id: string; name?: string | null; slug?: string | null }>("/auth/organization/create", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    invitation: (invitationId: string) =>
      fetchAuth<InvitationPreview>(`/auth/invitations/${encodeURIComponent(invitationId)}`),
    // The server route reads `invitationId` from the body, not `token`.
    acceptInvitation: (invitationId: string) =>
      fetchAuth<{ success?: boolean }>("/auth/invitations/accept", {
        method: "POST",
        body: JSON.stringify({ invitationId }),
      }),
  },
};
