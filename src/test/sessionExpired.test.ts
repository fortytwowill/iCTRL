import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";

const assign = vi.fn();

function answer(pathname: string, search: string, status: number, error: string) {
  vi.stubGlobal("location", { pathname, search, hash: "", assign });
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ error }, { status })));
}

describe("an API call after the session is gone", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("leaves for sign-in and never settles", async () => {
    answer("/locations", "?tab=1", 401, "Unauthorized");
    const settled = vi.fn();
    void api.users.list().then(settled, settled);

    await vi.waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/login?expired=1&next=%2Flocations%3Ftab%3D1"),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).not.toHaveBeenCalled();
  });

  it("only fails on the sign-in page", async () => {
    answer("/login", "", 401, "Unauthorized");
    await expect(api.users.list()).rejects.toThrow("Unauthorized");
    expect(assign).not.toHaveBeenCalled();
  });

  it("leaves other failures to the caller", async () => {
    answer("/locations", "", 500, "Database unavailable");
    await expect(api.users.list()).rejects.toThrow("Database unavailable");
    expect(assign).not.toHaveBeenCalled();
  });
});
