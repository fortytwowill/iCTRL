import { describe, expect, it, vi, beforeAll, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "./render";
import App from "@/App";
import { authClient } from "@/lib/authClient";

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

// A page is compiled the first time something loads it, which can take seconds
// on a busy machine. The pages these tests reach are slow on purpose, so that a
// test which waits on that load fails every time instead of now and then.
async function slowly(load: () => Promise<unknown>) {
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return load();
}
vi.mock("@/pages/Home", (load) => slowly(load));
vi.mock("@/pages/Login", (load) => slowly(load));
vi.mock("@/pages/NotFound", (load) => slowly(load));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("App routing", () => {
  // Load every page these tests reach before the first one runs. Otherwise the
  // load counts against the 1s that waitFor and findBy allow, and a load that
  // one test leaves running can freeze a later one: Home pulls in hundreds of
  // date-fns files.
  beforeAll(async () => {
    await Promise.all([import("@/pages/Home"), import("@/pages/Login"), import("@/pages/NotFound")]);
  }, 30_000);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mounts the real Home tree at / rather than a placeholder", async () => {
    renderAt("/");

    // A signed-out visitor gets the landing page. Waiting for its text rather
    // than accepting the loading screen proves the page itself arrived.
    await waitFor(() => {
      expect(document.body.textContent).toContain("Barcode scanning");
    });
  });

  it("renders a real 404 for an unknown path rather than falling through", async () => {
    renderAt("/no-such-page");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    // A cold URL has no in-app history, so there is nothing to go back to.
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull();
  });

  it("offers Go back on the 404 when the visitor came from inside the app", async () => {
    render(
      <MemoryRouter initialEntries={["/login", "/no-such-page"]} initialIndex={1}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Go back" }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Page not found" })).toBeNull();
    });
  });

  it("redirects a signed-out visitor away from a protected route", async () => {
    renderAt("/scanner");

    // ProtectedRoute sends unauthenticated callers to /login, so the scanner
    // must not render. The page no longer has a heading, so assert on the two
    // strings it always paints: the mode toggle and the scanned-items card.
    await waitFor(() => {
      expect(screen.queryByText("Return Items")).not.toBeInTheDocument();
      expect(screen.queryByText("Scanned Items")).not.toBeInTheDocument();
    });
  });

  it("shows an outage as an outage on the root page, not as signed out", async () => {
    vi.mocked(authClient.getSession).mockRejectedValueOnce(new Error("offline"));
    renderAt("/");

    expect(await screen.findByRole("heading", { name: "Can't reach iCTRL" })).toBeInTheDocument();
    expect(screen.queryByText(/Track every item leaving the warehouse/)).not.toBeInTheDocument();
  });
});

