import { describe, expect, it, beforeEach, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { ProtectedRoute } from "@/components/ProtectedRoute";

const useAuthMock = vi.fn();
const maybeSingleMock = vi.fn();
const rpcMock = vi.fn();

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
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

function TermsLocation() {
  const location = useLocation();
  return <div>{`Terms gate ${location.search}`}</div>;
}

describe("legal route guards", () => {
  beforeEach(() => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null });
    rpcMock.mockResolvedValue({ data: "trial", error: null });
  });

  it("redirects authenticated users without accepted terms to the terms gate", async () => {
    useAuthMock.mockReturnValue({
      user: { id: "user-1" },
      isLoading: false,
      requiresInvitationCompletion: false,
      pendingInvitationToken: null,
      profile: { organization_id: "org-1", role: "admin" },
      termsStatus: {
        isLoading: false,
        needsAcceptance: true,
        acceptedAt: null,
        error: null,
        source: "remote",
        document: {
          id: "doc-1",
          documentKey: "platform_terms",
          version: "2026-03-08",
          title: "Terms",
          bodyMarkdown: "# Terms",
          summaryBullets: [],
          effectiveAt: "2026-03-08T00:00:00.000Z",
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/scanner?mode=checkout"]}>
        <Routes>
          <Route
            path="/scanner"
            element={
              <ProtectedRoute>
                <div>Scanner</div>
              </ProtectedRoute>
            }
          />
          <Route
            path="/legal/accept"
            element={
              <ProtectedRoute>
                <TermsLocation />
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Terms gate ?next=%2Fscanner%3Fmode%3Dcheckout")).toBeInTheDocument();
    });
    expect(screen.queryByText("Scanner")).not.toBeInTheDocument();
  });

  it("allows the dedicated terms acceptance route while acceptance is pending", async () => {
    useAuthMock.mockReturnValue({
      user: { id: "user-2" },
      isLoading: false,
      requiresInvitationCompletion: false,
      pendingInvitationToken: null,
      profile: { organization_id: "org-1", role: "user" },
      termsStatus: {
        isLoading: false,
        needsAcceptance: true,
        acceptedAt: null,
        error: null,
        source: "remote",
        document: {
          id: "doc-1",
          documentKey: "platform_terms",
          version: "2026-03-08",
          title: "Terms",
          bodyMarkdown: "# Terms",
          summaryBullets: [],
          effectiveAt: "2026-03-08T00:00:00.000Z",
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/legal/accept"]}>
        <Routes>
          <Route
            path="/legal/accept"
            element={
              <ProtectedRoute>
                <div>Terms acceptance page</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Terms acceptance page")).toBeInTheDocument();
    });
  });

  it("keeps invitation completion ahead of terms acceptance", async () => {
    useAuthMock.mockReturnValue({
      user: { id: "user-3" },
      isLoading: false,
      requiresInvitationCompletion: true,
      pendingInvitationToken: "invite-token",
      profile: { organization_id: "org-1", role: "read_only" },
      termsStatus: {
        isLoading: false,
        needsAcceptance: true,
        acceptedAt: null,
        error: null,
        source: "fallback",
        document: null,
      },
    });

    render(
      <MemoryRouter initialEntries={["/scanner"]}>
        <Routes>
          <Route
            path="/scanner"
            element={
              <ProtectedRoute>
                <div>Scanner</div>
              </ProtectedRoute>
            }
          />
          <Route path="/accept-invitation" element={<TermsLocation />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Terms gate ?token=invite-token")).toBeInTheDocument();
    });
    expect(screen.queryByText("Scanner")).not.toBeInTheDocument();
  });
});
