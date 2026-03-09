import { describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import {
  BillingSubscribeRoute,
  MasterAdminBillingRoute,
} from "@/components/ProtectedRoute";

const useAuthMock = vi.fn();
const maybeSingleMock = vi.fn();
const acceptedTerms = {
  isLoading: false,
  needsAcceptance: false,
  acceptedAt: "2026-03-08T00:00:00.000Z",
  error: null,
  source: "remote",
  document: null,
};

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: (...args: unknown[]) => maybeSingleMock(...args),
        })),
      })),
    })),
    rpc: vi.fn(),
  },
}));

describe("billing route guards", () => {
  it("renders billing plan for master_admin users", () => {
    useAuthMock.mockReturnValue({
      user: { id: "user-1" },
      isLoading: false,
      role: "master_admin",
      termsStatus: acceptedTerms,
    });

    render(
      <MemoryRouter initialEntries={["/billing-plan"]}>
        <Routes>
          <Route
            path="/billing-plan"
            element={
              <MasterAdminBillingRoute>
                <div>Billing page</div>
              </MasterAdminBillingRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Billing page")).toBeInTheDocument();
  });

  it("redirects non-master users away from the billing plan page", () => {
    useAuthMock.mockReturnValue({
      user: { id: "user-2" },
      isLoading: false,
      role: "admin",
      termsStatus: acceptedTerms,
    });

    render(
      <MemoryRouter initialEntries={["/billing-plan"]}>
        <Routes>
          <Route path="/" element={<div>Dashboard</div>} />
          <Route
            path="/billing-plan"
            element={
              <MasterAdminBillingRoute>
                <div>Billing page</div>
              </MasterAdminBillingRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Billing page")).not.toBeInTheDocument();
  });

  it("allows preserved billing-owner recovery access to subscribe", async () => {
    useAuthMock.mockReturnValue({
      user: { id: "user-3" },
      isLoading: false,
      role: "read_only",
      profile: { organization_id: "org-1" },
      termsStatus: acceptedTerms,
    });
    maybeSingleMock.mockResolvedValue({
      data: {
        subscription_status: "expired",
        billing_owner_user_id: "user-3",
      },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/subscribe"]}>
        <Routes>
          <Route
            path="/subscribe"
            element={
              <BillingSubscribeRoute>
                <div>Subscribe page</div>
              </BillingSubscribeRoute>
            }
          />
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Subscribe page")).toBeInTheDocument();
    });
  });

  it("redirects normal non-master users away from subscribe", async () => {
    useAuthMock.mockReturnValue({
      user: { id: "user-4" },
      isLoading: false,
      role: "user",
      profile: { organization_id: "org-2" },
      termsStatus: acceptedTerms,
    });
    maybeSingleMock.mockResolvedValue({
      data: {
        subscription_status: "expired",
        billing_owner_user_id: "someone-else",
      },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/subscribe"]}>
        <Routes>
          <Route
            path="/subscribe"
            element={
              <BillingSubscribeRoute>
                <div>Subscribe page</div>
              </BillingSubscribeRoute>
            }
          />
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Dashboard")).toBeInTheDocument();
    });
    expect(screen.queryByText("Subscribe page")).not.toBeInTheDocument();
  });
});
