import { useEffect, useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

const onAuthStateChangeMock = vi.fn();
const getSessionMock = vi.fn();
const updateUserMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (...args: unknown[]) => onAuthStateChangeMock(...args),
      getSession: (...args: unknown[]) => getSessionMock(...args),
      updateUser: (...args: unknown[]) => updateUserMock(...args),
    },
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

function PasswordRecoveryProbe() {
  const { updatePassword } = useAuth();
  const [result, setResult] = useState("pending");

  useEffect(() => {
    void updatePassword("NewPassword123").then(({ error }) => {
      setResult(error?.message ?? "success");
    });
  }, [updatePassword]);

  return <div>{result}</div>;
}

describe("password recovery password update", () => {
  beforeEach(() => {
    onAuthStateChangeMock.mockImplementation((callback: (event: string, session: null) => void) => {
      callback("INITIAL_SESSION", null);
      return {
        data: {
          subscription: {
            unsubscribe: vi.fn(),
          },
        },
      };
    });
    getSessionMock.mockResolvedValue({
      data: {
        session: {
          access_token: "token",
        },
      },
    });
    updateUserMock.mockResolvedValue({ error: null });
  });

  it("updates the password when a recovery session already exists", async () => {
    render(
      <AuthProvider>
        <PasswordRecoveryProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("success")).toBeInTheDocument();
    });
    expect(getSessionMock).toHaveBeenCalled();
    expect(updateUserMock).toHaveBeenCalledWith({ password: "NewPassword123" });
  });
});
