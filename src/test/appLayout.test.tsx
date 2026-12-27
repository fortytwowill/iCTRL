import { describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, within } from "./render";
import { AppLayout } from "@/components/layout/AppLayout";
import { navigationFor } from "@/components/layout/navigation";
import "@/i18n";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "ada@example.test" },
    profile: null,
    canWrite: true,
    isAdmin: false,
    isMasterAdmin: false,
    signOut: vi.fn(),
  }),
}));

describe("the app shell", () => {
  it("opens the bug report from the side menu, the only account menu a phone has", async () => {
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={null} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(within(screen.getByRole("navigation", { hidden: true })).getByText("Report a Bug"));
    expect(await screen.findByRole("button", { name: "Submit Report", hidden: true })).toBeInTheDocument();
  });

  it.each([
    [{ canWrite: true, isAdmin: false, isMasterAdmin: false }, []],
    [{ canWrite: true, isAdmin: true, isMasterAdmin: false }, ["/manage"]],
    [{ canWrite: true, isAdmin: true, isMasterAdmin: true }, ["/manage", "/configurations"]],
  ])("offers settings by role: %j", (access, expected) => {
    const offered = navigationFor(access).sections.flatMap(({ items }) => items.map(({ path }) => path));
    expect(offered.filter((path) => !path.startsWith("/logs"))).toEqual(expected);
  });
});
