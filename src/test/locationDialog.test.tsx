import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "./render";
import { MantineProvider } from "@mantine/core";
import { MemoryRouter } from "react-router-dom";
import Locations from "@/pages/Locations";
import { theme } from "@/theme";


vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ currentOrg: { id: "org-1" }, canWrite: true }),
}));

const depot = { id: "loc-1", name: "Depot", address: "1 Main St", is_active: true };

let replies: Array<(status: number) => void>;

beforeEach(() => {
  replies = [];
  vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => {
    if ((init?.method ?? "GET") === "GET") return Promise.resolve(Response.json([depot]));
    return new Promise<Response>((resolve) => {
      replies.push((status) => resolve(Response.json({ error: "Name already used" }, { status })));
    });
  });
});

afterEach(() => vi.unstubAllGlobals());

function renderPage() {
  const client = new QueryClient();
  // env="test" drops the closing animation, which would keep a closed dialog on
  // screen long enough for these assertions to pass.
  render(
    <MemoryRouter>
      <MantineProvider theme={theme} env="test">
        <QueryClientProvider client={client}>
          <Locations />
        </QueryClientProvider>
      </MantineProvider>
    </MemoryRouter>,
  );
  return client;
}

const nameBox = () => screen.findByRole("textbox", { name: /^Name/ });

async function openCreate(name: string) {
  fireEvent.click(screen.getByRole("button", { name: "Add location" }));
  fireEvent.change(await nameBox(), { target: { value: name } });
}

const submit = (label: "Create" | "Update") => fireEvent.click(screen.getByRole("button", { name: label }));

async function reply(client: QueryClient, status: number) {
  await waitFor(() => expect(replies).toHaveLength(1));
  replies.shift()!(status);
  await waitFor(() => expect(client.isMutating()).toBe(0));
}

describe("location dialog", () => {
  it("stays open while saving and closes once the server accepts", async () => {
    const client = renderPage();
    await openCreate("Yard");
    submit("Create");

    await waitFor(() => expect(replies).toHaveLength(1));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();

    await reply(client, 200);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps what was typed when a new location is refused", async () => {
    const client = renderPage();
    await openCreate("Yard");
    submit("Create");
    await reply(client, 409);

    expect(screen.getByRole("textbox", { name: /^Name/ })).toHaveValue("Yard");
    expect(screen.getByRole("button", { name: "Create" })).toBeEnabled();
  });

  it("keeps what was typed when an edit is refused", async () => {
    const client = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /edit/i }));
    fireEvent.change(await nameBox(), { target: { value: "Depot North" } });
    submit("Update");
    await reply(client, 409);

    expect(screen.getByRole("textbox", { name: /^Name/ })).toHaveValue("Depot North");
  });

  it("does not close a newer dialog when a dismissed save finishes", async () => {
    const client = renderPage();
    await openCreate("Yard");
    submit("Create");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await openCreate("Shed");

    await reply(client, 200);

    expect(screen.getByRole("textbox", { name: /^Name/ })).toHaveValue("Shed");
  });
});
