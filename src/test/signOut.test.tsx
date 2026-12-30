import { useQueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import type * as ApiModule from "@/lib/api";
import { fireEvent, render, screen, waitFor } from "./render";

const signOut = vi.fn();

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn().mockResolvedValue({
      data: { session: { id: "s1" }, user: { id: "user-1", email: "owner@example.invalid" } },
    }),
    signOut: () => signOut(),
  },
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  api: { auth: { me: vi.fn(), updateProfile: vi.fn().mockResolvedValue({}) } },
}));

function Probe() {
  const auth = useAuth();
  const cached = useQueryClient().getQueryData(["items"]);
  return (
    <button type="button" onClick={() => void auth.signOut()}>
      {`${auth.user ? "in" : "out"} write:${auth.canWrite} cache:${cached ? "full" : "empty"}`}
    </button>
  );
}

function CacheSeed() {
  useQueryClient().setQueryData(["items"], ["secret"]);
  return null;
}

function start(role: string | null) {
  vi.mocked(api.auth.me).mockResolvedValue({
    user: { id: "user-1", language: "en" },
    organization: null,
    membership: role === null ? null : { id: "m1", organization_id: "o1", user_id: "user-1", role },
  });
  render(
    <>
      <CacheSeed />
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </>,
  );
}

describe("signing out", () => {
  beforeEach(() => {
    signOut.mockReset();
  });

  it("clears the account and everything it had loaded", async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    start("user");
    fireEvent.click(await screen.findByText("in write:true cache:full"));
    expect(await screen.findByText("out write:false cache:empty")).toBeInTheDocument();
  });

  it("stays signed in when the server refuses, because the session still works", async () => {
    signOut.mockResolvedValue({ data: null, error: { message: "Try later", status: 500 } });
    start("user");
    fireEvent.click(await screen.findByText("in write:true cache:full"));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(screen.getByRole("button")).toHaveTextContent("in write:true cache:full");
  });
});

describe("write access on screen", () => {
  it.each([null, "read_only", "member"])("is off for the membership role %j", async (role) => {
    start(role);
    expect(await screen.findByText("in write:false cache:full")).toBeInTheDocument();
  });
});
