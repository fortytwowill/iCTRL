import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import Login from "@/pages/Login";
import { AuthCallbackRedirector } from "@/components/AuthCallbackRedirector";

const useAuthMock = vi.fn();
const onAuthStateChangeMock = vi.fn();
const getUserMock = vi.fn();
const getSessionMock = vi.fn();
const setSessionMock = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (...args: unknown[]) => onAuthStateChangeMock(...args),
      getUser: (...args: unknown[]) => getUserMock(...args),
      getSession: (...args: unknown[]) => getSessionMock(...args),
      setSession: (...args: unknown[]) => setSessionMock(...args),
    },
  },
}));

function RecoveryRoutingHarness() {
  return (
    <MemoryRouter initialEntries={["/#type=recovery"]}>
      <AuthCallbackRedirector />
      <Routes>
        <Route path="/" element={<div>Dashboard</div>} />
        <Route path="/login" element={<Login />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("password recovery routing", () => {
  beforeEach(() => {
    useAuthMock.mockReturnValue({
      signIn: vi.fn(),
      signUp: vi.fn(),
      resetPassword: vi.fn(),
      updatePassword: vi.fn(),
      checkOrganizationNameExists: vi.fn(),
    });
    getUserMock.mockResolvedValue({ data: { user: null } });
    getSessionMock.mockResolvedValue({
      data: {
        session: {
          access_token: "active-token",
        },
      },
    });
    setSessionMock.mockResolvedValue({ error: null });
    onAuthStateChangeMock.mockReturnValue({
      data: {
        subscription: {
          unsubscribe: vi.fn(),
        },
      },
    });
  });

  it("shows the password reset form for hash-based recovery links", async () => {
    render(
      <MemoryRouter initialEntries={["/login#access_token=token&refresh_token=refresh&type=recovery"]}>
        <Login />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Set New Password" })).toBeInTheDocument();
    });
    expect(setSessionMock).toHaveBeenCalledWith({
      access_token: "token",
      refresh_token: "refresh",
    });
  });

  it("shows the password reset form for internal recovery redirects", async () => {
    render(
      <MemoryRouter initialEntries={["/login?recovery=1"]}>
        <Login />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Set New Password" })).toBeInTheDocument();
    });
  });

  it("redirects recovery callbacks on the dashboard route back to login", async () => {
    render(<RecoveryRoutingHarness />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Set New Password" })).toBeInTheDocument();
    });
    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
    expect(setSessionMock).toHaveBeenCalledWith({
      access_token: "token",
      refresh_token: "refresh",
    });
  });
});
