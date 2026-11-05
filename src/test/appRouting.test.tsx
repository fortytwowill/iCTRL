import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "./render";
import App from "@/App";

/**
 * A guard against the whole application going dark.
 *
 * src/App.tsx was once reduced to two routes pointing at a placeholder page,
 * which left every real page unreachable and absent from the production
 * bundle. Nothing failed: typecheck, lint, tests and build all stayed green,
 * because unreachable code still compiles. These assertions fail instead.
 */

// No API is reachable under jsdom. AuthContext swallows the resulting error
// and settles into the signed-out state, which is exactly what we want here.
vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({ data: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
    signIn: { email: vi.fn() },
    signUp: { email: vi.fn() },
    changePassword: vi.fn(),
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("App routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mounts the real Home tree at / rather than a placeholder", async () => {
    renderAt("/");

    // Home resolves the session before choosing between the landing page and
    // the dashboard, and that request never settles under jsdom, so assert on
    // what is true either way: the real component is mounted. The placeholder
    // that replaced it rendered neither of these strings.
    await waitFor(() => {
      const text = document.body.textContent ?? "";
      expect(
        text.includes("Loading InventoryCTRL") || text.includes("Barcode scanning"),
      ).toBe(true);
    });

    expect(screen.queryByText("UI rendering confirmed. Database offline.")).toBeNull();
    expect(screen.queryByText("iCTRL is Online")).toBeNull();
  });

  it("renders a real 404 for an unknown path rather than falling through", async () => {
    renderAt("/no-such-page");

    await waitFor(() => {
      expect(screen.getByText("Oops! Page not found")).toBeInTheDocument();
    });
  });

  it("redirects a signed-out visitor away from a protected route", async () => {
    renderAt("/scanner");

    // ProtectedRoute sends unauthenticated callers to /login, so the scanner
    // must not render. Asserting absence of its heading keeps this honest
    // whether the destination is the login form or the landing page.
    await waitFor(() => {
      expect(screen.queryByText("Checkout Scanner")).not.toBeInTheDocument();
      expect(screen.queryByText("Inventory Return")).not.toBeInTheDocument();
    });
  });
});
