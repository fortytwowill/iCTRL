import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { render, screen } from "./render";
import { AdminRoute, MasterAdminRoute } from "@/components/ProtectedRoute";
import "@/i18n";

const auth = { user: { id: "u-1" }, isLoading: false, sessionLoadFailed: false, isAdmin: false, isMasterAdmin: false };

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

const open = (route: React.ReactNode) => render(<MemoryRouter>{route}</MemoryRouter>);

describe("a page the role does not include", () => {
  beforeEach(() => {
    auth.isAdmin = false;
    auth.isMasterAdmin = false;
  });

  it("says so to a non-admin, with a way home", () => {
    open(<AdminRoute>secret</AdminRoute>);
    expect(screen.getByRole("heading", { name: "No access" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
  });

  it("says so to an admin on a master admin page", () => {
    auth.isAdmin = true;
    open(<MasterAdminRoute>secret</MasterAdminRoute>);
    expect(screen.getByRole("heading", { name: "No access" })).toBeInTheDocument();
  });

  it("shows the page to a role that has it", () => {
    auth.isAdmin = true;
    open(<AdminRoute>secret</AdminRoute>);
    expect(screen.getByText("secret")).toBeInTheDocument();
  });
});
