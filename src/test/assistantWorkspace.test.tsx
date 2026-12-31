import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor, within } from "./render";
import Assistant from "@/pages/Assistant";
import type * as Api from "@/lib/api";
import { request } from "@/lib/api";
import type * as AiConversations from "@/lib/aiConversations";
import { sendConversationMessage } from "@/lib/aiConversations";
import type { AiMessageData, AiStreamEvent } from "@shared/ai";
import "@/i18n";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof Api>()),
  request: vi.fn(),
}));
vi.mock("@/lib/aiConversations", async (importOriginal) => ({
  ...(await importOriginal<typeof AiConversations>()),
  sendConversationMessage: vi.fn(),
}));
vi.mock("@/lib/notify", () => ({ notifySuccess: vi.fn(), notifyError: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "ada@example.test" },
    currentOrg: { id: "org-1" },
    currentOrgUser: { role: "master_admin" },
  }),
}));
vi.mock("@/hooks/useOrgSettings", () => ({
  useSettings: () => ({ data: { ai_assistant_enabled: true }, isPending: false, isError: false }),
}));

const INPUT = "Ask about your inventory...";

interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sequence: number;
  data?: AiMessageData | null;
  createdAt: string;
}
interface ShareBody {
  userId: string;
}
interface RequestOptions {
  method?: string;
  body?: unknown;
}

const stored = (
  id: string,
  role: StoredMessage["role"],
  content: string,
  sequence: number,
  data?: AiMessageData,
): StoredMessage => ({
  id,
  role,
  content,
  sequence,
  data: data ?? null,
  createdAt: "2026-12-31T10:00:00.000Z",
});

const itemCard = {
  kind: "item",
  id: "i1",
  code: "A-1",
  title: "Bolt",
  status: "low",
  amount: 1,
  optimal: 10,
  category: "Fasteners",
  location: "Depot",
  vendor: "Acme",
  unitValue: 2,
} as const;

const returnDraft = {
  kind: "return",
  project: { id: "p1", name: "Site" },
  item: { itemCode: "A-1", description: "Bolt" },
  quantity: 1,
  allocated: 2,
} as const;

/** A small fake of the conversation API, keyed on method and path. It records what was sent. */
function fakeApi(owner = "u-1") {
  const state = {
    messages: [] as StoredMessage[],
    shares: [
      { id: null, userId: "u-2", name: "Grace", shared: false },
      { id: null, userId: "u-1", name: "Ada", shared: false },
    ],
    failures: 0,
    sent: [] as string[],
    shareCalls: [] as { method: string; userId: string }[],
    answerData: undefined as AiMessageData | undefined,
    sendHandler: undefined as
      | ((content: string, signal: AbortSignal, onEvent: (event: AiStreamEvent) => void) => Promise<{ ok: true } | { ok: false; error: string }>)
      | undefined,
  };
  const summary = { id: "c1", title: "Stock check", ownerUserId: owner, createdAt: "", updatedAt: "" };
  const fake = async (path: string, options?: RequestOptions) => {
    const method = options?.method ?? "GET";
    if (method === "GET" && path === "/ai/usage") return { month: "2026-12", cap: 1000000, usedTokens: 4500 };
    if (method === "GET" && path === "/ai/conversations") return [summary];
    if (method === "POST" && path === "/ai/conversations") return { ...summary, title: "New conversation" };
    if (method === "GET" && path === "/ai/conversations/c1") return { ...summary, messages: state.messages };
    if (method === "GET" && path === "/ai/conversations/c1/shares") return state.shares;
    if (method === "POST" && path === "/ai/conversations/c1/shares") {
      const { userId } = options?.body as ShareBody;
      state.shareCalls.push({ method, userId });
      state.shares = state.shares.map((share) => (share.userId === userId ? { ...share, shared: true } : share));
      return {};
    }
    throw new Error(`unexpected ${method} ${path}`);
  };
  vi.mocked(request).mockImplementation(fake as unknown as typeof request);
  vi.mocked(sendConversationMessage).mockImplementation(async (_id, content, signal, onEvent) => {
    state.sent.push(content);
    if (state.failures > 0) {
      state.failures -= 1;
      return { ok: false, error: "Provider unavailable" };
    }
    if (state.sendHandler) return state.sendHandler(content, signal, onEvent);
    const next = state.messages.length + 1;
    onEvent({ type: "delta", text: "Answer" });
    state.messages = [
      ...state.messages,
      stored(`m${next}`, "user", content, next),
      stored(`m${next + 1}`, "assistant", "Answer", next + 1, state.answerData),
    ];
    onEvent({ type: "done" });
    return { ok: true };
  });
  return state;
}

/** Shows the router state, so a test can see whether the launcher's handoff was cleared from history. */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="state">{JSON.stringify(location.state)}</div>;
}

function renderAssistant(entry: { pathname: string; state?: unknown } | string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/assistant"
          element={
            <>
              <Assistant />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const postCalls = () => vi.mocked(request).mock.calls.filter(([, options]) => options?.method === "POST");

describe("assistant workspace", () => {
  beforeEach(() => {
    vi.mocked(request).mockReset();
    vi.mocked(sendConversationMessage).mockReset();
  });

  it("shows estimated monthly usage to the master admin without receiving conversation content", async () => {
    fakeApi();
    renderAssistant("/assistant");

    expect(await screen.findByText(/Estimated AI usage this month: 4,500 \/ 1,000,000 tokens/)).toBeInTheDocument();
  });

  it("sends one question, shows the saved answer, and sends nothing else", async () => {
    const api = fakeApi();
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));
    const input = await screen.findByRole("textbox", { name: INPUT });
    fireEvent.change(input, { target: { value: "How many screws?" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Answer")).toBeInTheDocument());
    expect(api.sent).toEqual(["How many screws?"]);
    expect(postCalls()).toHaveLength(0);
    expect(vi.mocked(sendConversationMessage)).toHaveBeenCalledTimes(1);
  });

  it("keeps the failed question visible with an alert and no fake answer, then retry resends it", async () => {
    const api = fakeApi();
    api.failures = 1;
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));
    const input = await screen.findByRole("textbox", { name: INPUT });
    fireEvent.change(input, { target: { value: "Q1" } });
    fireEvent.keyDown(input, { key: "Enter" });

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Provider unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Answer")).not.toBeInTheDocument();

    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Answer")).toBeInTheDocument());
    expect(api.sent).toEqual(["Q1", "Q1"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a read-only shared conversation with no composer and no owner actions", async () => {
    fakeApi("u-2");
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));
    expect(await screen.findByText(/You can read this shared conversation/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: INPUT })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("renders persisted cards and drafts from a shared conversation without a composer", async () => {
    const api = fakeApi("u-2");
    api.messages = [
      stored("m1", "user", "What is low?", 1),
      stored("m2", "assistant", "Low bolt.", 2, { cards: [itemCard], cardTotal: 1, drafts: [returnDraft] }),
    ];
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));

    expect(await screen.findByText("Low bolt.")).toBeInTheDocument();
    expect(screen.getByText("A-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review in Scanner" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: INPUT })).not.toBeInTheDocument();
  });

  it("lets the owner share with a named member, never listing themselves, and shows the saved state", async () => {
    const api = fakeApi();
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));
    fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    const grace = await screen.findByRole("checkbox", { name: "Grace" });
    expect(screen.queryByRole("checkbox", { name: "Ada" })).not.toBeInTheDocument();
    expect(grace).not.toBeChecked();

    fireEvent.click(grace);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Grace" })).toBeChecked());
    expect(api.shareCalls).toEqual([{ method: "POST", userId: "u-2" }]);
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });

  it("sends a suggested question from a new conversation", async () => {
    const api = fakeApi();
    renderAssistant("/assistant");

    const suggestion = await screen.findByRole("button", { name: "Which items are low on stock?" });
    expect(screen.getByRole("button", { name: "What is out of stock?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "What is checked out and not returned?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show recent stock movements" })).toBeInTheDocument();

    fireEvent.click(suggestion);

    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Answer")).toBeInTheDocument());
    expect(api.sent).toEqual(["Which items are low on stock?"]);
    expect(api.messages[0]).toMatchObject({ role: "user", content: "Which items are low on stock?" });
  });

  it("shows tool progress while waiting and cards on completion", async () => {
    const api = fakeApi();
    api.answerData = { cards: [itemCard], cardTotal: 1 };
    let resolveGate: (result: { ok: true }) => void = () => {};
    const gate = new Promise<{ ok: true }>((resolve) => {
      resolveGate = resolve;
    });
    let push: (event: AiStreamEvent) => void = () => {};
    api.sendHandler = (_content, _signal, onEvent) => {
      push = onEvent;
      onEvent({ type: "tool", name: "find_items" });
      return gate;
    };
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));
    const input = await screen.findByRole("textbox", { name: INPUT });
    fireEvent.change(input, { target: { value: "Low?" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByText("Looking through inventory…")).toBeInTheDocument();
    act(() => push({ type: "tool", name: "draft_checkout" }));
    expect(await screen.findByText("Preparing a draft…")).toBeInTheDocument();

    act(() => {
      push({ type: "cards", items: [itemCard], total: 1 });
      push({ type: "delta", text: "Low bolt." });
    });
    expect(await screen.findByText("Low bolt.")).toBeInTheDocument();
    expect(screen.getByText("A-1")).toBeInTheDocument();

    act(() => {
      api.messages = [
        stored("m1", "user", "Low?", 1),
        stored("m2", "assistant", "Low bolt.", 2, { cards: [itemCard], cardTotal: 1 }),
      ];
      resolveGate({ ok: true });
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Low bolt.")).toBeInTheDocument());
  });

  it("stops a pending answer without saving a turn", async () => {
    const api = fakeApi();
    api.sendHandler = (_content, signal) =>
      new Promise((resolve) => signal.addEventListener("abort", () => resolve({ ok: true })));
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));
    const input = await screen.findByRole("textbox", { name: INPUT });
    fireEvent.change(input, { target: { value: "Slow?" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Thinking…")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Stop" }));

    await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
    expect(api.messages).toEqual([]);
  });

  it("opens a fresh assistant with the launcher question in the composer, unsent, and clears it from history", async () => {
    const api = fakeApi();
    renderAssistant({ pathname: "/assistant", state: { draft: "What is low on stock?" } });

    const input = await screen.findByRole("textbox", { name: INPUT });
    expect(input).toHaveValue("What is low on stock?");
    expect(screen.queryByRole("button", { name: "Which items are low on stock?" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("null"));
    expect(api.sent).toEqual([]);
    expect(postCalls()).toHaveLength(0);
  });

  it("replaces the composer text when the launcher hands over a question while the assistant is already open", async () => {
    const api = fakeApi();
    function Trigger() {
      const navigate = useNavigate();
      return (
        <button onClick={() => navigate("/assistant", { state: { draft: "Second question" } })}>launch</button>
      );
    }
    render(
      <MemoryRouter initialEntries={["/assistant"]}>
        <Routes>
          <Route
            path="/assistant"
            element={
              <>
                <Trigger />
                <Assistant />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const input = await screen.findByRole("textbox", { name: INPUT });
    fireEvent.change(input, { target: { value: "typed earlier" } });
    fireEvent.click(screen.getByRole("button", { name: "launch" }));

    await waitFor(() => expect(screen.getByRole("textbox", { name: INPUT })).toHaveValue("Second question"));
    expect(api.sent).toEqual([]);
    expect(postCalls()).toHaveLength(0);
  });
});

describe("assistant workspace stored answers", () => {
  beforeEach(() => {
    vi.mocked(request).mockReset();
    vi.mocked(sendConversationMessage).mockReset();
  });

  it("renders saved cards and drafts for the owner on reload", async () => {
    const api = fakeApi();
    api.messages = [
      stored("m1", "user", "What is low?", 1),
      stored("m2", "assistant", "", 2, { cards: [itemCard], cardTotal: 1, drafts: [returnDraft] }),
    ];
    renderAssistant("/assistant");

    fireEvent.click(await screen.findByText("Stock check"));

    expect(await screen.findByText("A-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review in Scanner" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: INPUT })).toBeInTheDocument();
  });
});
