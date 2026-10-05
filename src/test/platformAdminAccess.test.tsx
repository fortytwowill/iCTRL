import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { PlatformAdminRoute, ProtectedRoute } from "@/components/ProtectedRoute";

const onAuthStateChangeMock = vi.fn();
const getSessionMock = vi.fn();
const fromMock = vi.fn();
const rpcMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (...args: unknown[]) => onAuthStateChangeMock(...args),
      getSession: (...args: unknown[]) => getSessionMock(...args),
    },
    from: (...args: unknown[]) => fromMock(...args),
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

vi.mock("@/lib/analytics", () => ({
  identifyUser: vi.fn(),
  resetAnalyticsIdentity: vi.fn(),
  setUserProperties: vi.fn(),
  trackLogin: vi.fn(),
  trackLoginFailed: vi.fn(),
  trackLogout: vi.fn(),
  trackSignup: vi.fn(),
}));

// Mirrors the supabase query chains AuthProvider uses (select/eq/order/limit
// then single/maybeSingle), resolving each terminal call with a fixed result.
function queryChain(result: unknown) {
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    order: () => chain,
    limit: () => chain,
    single: () => Promise.resolve({ data: result, error: null }),
    maybeSingle: () => Promise.resolve({ data: result, error: null }),
  };
  return chain;
}

const acceptedTermsRow = {
  accepted_at: "2026-01-01T00:00:00.000Z",
  body_markdown: "# Terms and Conditions\nA valid active document for the route regression.",
  document_id: "doc-1",
  document_key: "platform_terms",
  effective_at: "2026-01-01T00:00:00.000Z",
  needs_acceptance: false,
  summary_bullets: [],
  title: "Terms",
  version: "1",
};

const masterProfileBase = {
  id: "user-1",
  organization_id: "org-1",
  role: "master_admin",
  full_name: "Will",
};

let currentProfileRow: Record<string, unknown>;

// Renders inside the gated /admin route so assertions exercise the real
// AuthContext values (org perms + platform flag), not just route placement.
function AdminAccessProbe() {
  const { isMasterAdmin, isAdmin, isPlatformAdmin } = useAuth();
  return (
    <div>{`master:${isMasterAdmin} admin:${isAdmin} platform:${isPlatformAdmin}`}</div>
  );
}

function renderAdminRoute() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            path="/admin"
            element={
              <PlatformAdminRoute>
                <AdminAccessProbe />
              </PlatformAdminRoute>
            }
          />
          <Route path="/" element={<div>Home</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("platform admin route access", () => {
  beforeEach(() => {
    onAuthStateChangeMock.mockImplementation(
      (callback: (event: string, session: unknown) => void) => {
        callback("INITIAL_SESSION", {
          user: { id: "user-1", email: "will@capyco.test" },
        });
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    );
    getSessionMock.mockResolvedValue({
      data: { session: { user: { id: "user-1" } } },
    });
    fromMock.mockImplementation((table: string) => {
      if (table === "profiles") return queryChain(currentProfileRow);
      if (table === "organizations") return queryChain({ name: "CapyCo" });
      if (table === "organization_invitations") return queryChain(null);
      return queryChain(null);
    });
    rpcMock.mockResolvedValue({ data: [acceptedTermsRow], error: null });
  });

  it("keeps master_admin org permissions while the platform flag grants /admin", async () => {
    currentProfileRow = { ...masterProfileBase, is_platform_admin: true };

    renderAdminRoute();

    await waitFor(() => {
      expect(
        screen.getByText("master:true admin:true platform:true"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("Home")).not.toBeInTheDocument();
  });

  it("denies /admin to an org-only master_admin without the platform flag", async () => {
    currentProfileRow = { ...masterProfileBase, is_platform_admin: false };

    renderAdminRoute();

    await waitFor(() => {
      expect(screen.getByText("Home")).toBeInTheDocument();
    });
    expect(screen.queryByText("master:true admin:true platform:true")).not.toBeInTheDocument();
  });

  it("denies /admin to an org admin without the platform flag", async () => {
    currentProfileRow = { ...masterProfileBase, role: "admin", is_platform_admin: false };

    renderAdminRoute();

    await waitFor(() => {
      expect(screen.getByText("Home")).toBeInTheDocument();
    });
    expect(screen.queryByText("master:true admin:true platform:true")).not.toBeInTheDocument();
  });
});

// Regression: get_required_terms_status RETURNS TABLE exposes the document id
// as document_id; AuthProvider must map it onto the `id` key the legal-terms
// normaliser expects before deciding needsAcceptance. An accepted user must
// reach a protected org route; a pending user must be sent to /legal/accept.
describe("legal terms acceptance gating", () => {
  let currentTermsRow: Record<string, unknown>;

  beforeEach(() => {
    onAuthStateChangeMock.mockImplementation(
      (callback: (event: string, session: unknown) => void) => {
        callback("INITIAL_SESSION", {
          user: { id: "user-1", email: "will@capyco.test" },
        });
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    );
    getSessionMock.mockResolvedValue({
      data: { session: { user: { id: "user-1" } } },
    });
    fromMock.mockImplementation((table: string) => {
      if (table === "profiles") return queryChain(currentProfileRow);
      if (table === "organizations") return queryChain({ name: "CapyCo" });
      if (table === "organization_invitations") return queryChain(null);
      return queryChain(null);
    });
    currentTermsRow = {
      ...acceptedTermsRow,
      accepted_at: "2026-01-01T00:00:00.000Z",
      needs_acceptance: false,
    };
    rpcMock.mockImplementation((fn: string) => {
      if (fn === "get_required_terms_status") {
        return Promise.resolve({ data: [currentTermsRow], error: null });
      }
      if (fn === "get_effective_plan") {
        return Promise.resolve({ data: "starter", error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });
  });

  function renderProtectedOrgRoute() {
    return render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <div>org-dashboard</div>
                </ProtectedRoute>
              }
            />
            <Route path="/legal/accept" element={<div>LegalAccept</div>} />
            <Route path="/" element={<div>Home</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
  }

  it("sends a user whose terms are accepted to the protected org route", async () => {
    currentProfileRow = { ...masterProfileBase, is_platform_admin: false };

    renderProtectedOrgRoute();

    await waitFor(() => {
      expect(screen.getByText("org-dashboard")).toBeInTheDocument();
    });
    expect(screen.queryByText("LegalAccept")).not.toBeInTheDocument();
  });

  it("redirects a user with pending terms acceptance to /legal/accept", async () => {
    currentProfileRow = { ...masterProfileBase, is_platform_admin: false };
    currentTermsRow = { ...currentTermsRow, accepted_at: null, needs_acceptance: true };

    renderProtectedOrgRoute();

    await waitFor(() => {
      expect(screen.getByText("LegalAccept")).toBeInTheDocument();
    });
    expect(screen.queryByText("org-dashboard")).not.toBeInTheDocument();
  });
});
