import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "./render";
import { AuthProvider } from "@/contexts/AuthContext";
import AcceptInvitation from "@/components/auth/AcceptInvitation";
import { api } from "@/lib/api";
import { authClient } from "@/lib/authClient";

/**
 * /accept-invitation never redeemed anything.
 *
 * The route rendered the plain Login form. `api.auth.acceptInvitation` and
 * `AuthContext.acceptInvitation` both existed with no caller, and
 * `captureInvitationFromUrl` parked the id in sessionStorage under
 * `ictrl.pendingInvitationToken` where nothing ever spent it — so an invited
 * person could sign in and still have no membership, which ProtectedRoute then
 * bounced straight back to this screen, forever.
 */

vi.mock("@/lib/authClient", () => ({
  authClient: {
    getSession: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    signIn: { email: vi.fn(), magicLink: vi.fn() },
    signUp: { email: vi.fn() },
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock("@/lib/api", () => ({
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : String(error)),
  api: {
    auth: {
      me: vi.fn(),
      acceptInvitation: vi.fn(),
      invitation: vi.fn(),
      updateProfile: vi.fn(),
    },
    users: { list: vi.fn() },
    invitations: { list: vi.fn() },
  },
}));

const INVITED_EMAIL = "invited@example.invalid";
const INVITATION_ID = "11111111-2222-3333-4444-555555555555";

const getSession = vi.mocked(authClient.getSession);
const signInEmail = vi.mocked(authClient.signIn.email);
const signUpEmail = vi.mocked(authClient.signUp.email);
const me = vi.mocked(api.auth.me);
const acceptInvitationRequest = vi.mocked(api.auth.acceptInvitation);
const invitationRequest = vi.mocked(api.auth.invitation);

/** Joining is a decision: nothing is accepted until the invited person presses this. */
async function join() {
  const button = await screen.findByRole("button", { name: "Join Acme Warehouse" });
  expect(acceptInvitationRequest).not.toHaveBeenCalled();
  fireEvent.click(button);
}

type SessionResult = { data: unknown };

function signedOut(): SessionResult {
  return { data: null };
}

/**
 * A fresh object per call, as the real client gives: every reload hands
 * AuthContext a new `user` identity, which re-renders everything that depends
 * on it. A shared object would hide the re-render — and with it any effect
 * that cannot survive one.
 */
function signedIn(): SessionResult {
  return {
    data: {
      session: { id: "session-1" },
      user: { id: "user-1", email: INVITED_EMAIL },
    },
  };
}

function resolvesSignedIn() {
  return async () => signedIn() as never;
}

function renderAcceptInvitation(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthProvider>
        <Routes>
          <Route path="/accept-invitation" element={<AcceptInvitation />} />
          <Route path="/login" element={<div>LOGIN SENTINEL</div>} />
          <Route path="/" element={<div>ROOT SENTINEL</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("redeeming an invitation at /accept-invitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    // A signed-in member of no organisation: exactly the state an invited
    // person is in between authenticating and redeeming.
    //
    // Deferred by a timer rather than resolved on the spot, so the session
    // reload spans a commit the way a real round trip does: that commit hands
    // the page a new `user` identity mid-flight, which is when the redemption
    // effect re-runs.
    me.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                user: { id: "user-1", email: INVITED_EMAIL },
                organization: null,
                membership: null,
              }),
            0,
          );
        }),
    );
    acceptInvitationRequest.mockResolvedValue({ success: true });
    invitationRequest.mockResolvedValue({
      organizationName: "Acme Warehouse",
      inviterName: "Ada",
      inviterEmail: "ada@acme.test",
      role: "read_only",
    });
    signInEmail.mockResolvedValue({ error: null } as never);
    signUpEmail.mockResolvedValue({ error: null } as never);
  });

  it("redeems the id from ?invitation= for a visitor who is already signed in", async () => {
    getSession.mockImplementation(resolvesSignedIn());
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);
    await join();

    await waitFor(() => {
      expect(acceptInvitationRequest).toHaveBeenCalledWith(INVITATION_ID);
    });
    await waitFor(() => {
      expect(screen.getByText("ROOT SENTINEL")).toBeInTheDocument();
    });
  });

  it("also accepts the ?token= that ProtectedRoute's bounce carries", async () => {
    getSession.mockImplementation(resolvesSignedIn());
    renderAcceptInvitation(`/accept-invitation?token=${INVITATION_ID}`);
    await join();

    await waitFor(() => {
      expect(acceptInvitationRequest).toHaveBeenCalledWith(INVITATION_ID);
    });
  });

  it("redeems only once even though acceptance reloads the session", async () => {
    getSession.mockImplementation(resolvesSignedIn());
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);
    await join();

    expect(await screen.findByText("ROOT SENTINEL")).toBeInTheDocument();
    expect(acceptInvitationRequest).toHaveBeenCalledTimes(1);
    expect(invitationRequest).toHaveBeenCalledTimes(1);
  });

  it("lets a signed-out visitor sign in on the page and then redeems", async () => {
    getSession.mockResolvedValueOnce(signedOut() as never).mockImplementation(resolvesSignedIn());
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);

    const submit = await screen.findByRole("button", { name: "Sign In and Join" });
    const form = submit.closest("form")!;
    fireEvent.change(form.querySelector('input:not([type="password"])')!, {
      target: { value: INVITED_EMAIL },
    });
    fireEvent.change(form.querySelector('input[type="password"]')!, {
      target: { value: "not-a-real-password" },
    });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(signInEmail).toHaveBeenCalled();
    });
    await join();
    await waitFor(() => {
      expect(acceptInvitationRequest).toHaveBeenCalledWith(INVITATION_ID);
    });
  });

  it("asks a new account to confirm its address, and brings the link back to the invitation", async () => {
    getSession.mockResolvedValue(signedOut() as never);
    signUpEmail.mockResolvedValue({ data: { token: null }, error: null } as never);
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);

    fireEvent.click(await screen.findByRole("tab", { name: "Create Account" }));
    const submit = await screen.findByRole("button", { name: "Create Account and Join" });
    const form = submit.closest("form")!;
    const texts = form.querySelectorAll('input:not([type="password"])');
    fireEvent.change(texts[0]!, { target: { value: "Rosalind Achebe" } });
    fireEvent.change(texts[1]!, { target: { value: INVITED_EMAIL } });
    fireEvent.change(form.querySelector('input[type="password"]')!, {
      target: { value: "Str0ng-Password-1" },
    });
    fireEvent.submit(form);

    expect(await screen.findByText(/Check your email to confirm your address/)).toBeInTheDocument();
    expect(signUpEmail).toHaveBeenCalledWith(
      expect.objectContaining({ callbackURL: `/accept-invitation?invitation=${INVITATION_ID}` }),
    );
    expect(acceptInvitationRequest).not.toHaveBeenCalled();
  });

  it("says why an unconfirmed address cannot sign in", async () => {
    getSession.mockResolvedValue(signedOut() as never);
    signInEmail.mockResolvedValue({
      error: { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" },
    } as never);
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);

    const password = await screen.findByLabelText(/^Password/, { selector: "input" });
    const form = password.closest("form")!;
    fireEvent.change(form.querySelector('input:not([type="password"])')!, { target: { value: INVITED_EMAIL } });
    fireEvent.change(password, { target: { value: "Str0ng-Password-1" } });
    fireEvent.submit(form);

    expect(await screen.findByText(/Confirm your email address first/)).toBeInTheDocument();
  });

  it("lets a signed-out visitor create an account on the page and then redeems", async () => {
    getSession.mockResolvedValueOnce(signedOut() as never).mockImplementation(resolvesSignedIn());
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);

    fireEvent.click(await screen.findByRole("tab", { name: "Create Account" }));
    const submit = await screen.findByRole("button", { name: "Create Account and Join" });
    const form = submit.closest("form")!;
    const texts = form.querySelectorAll('input:not([type="password"])');
    fireEvent.change(texts[0]!, { target: { value: "Rosalind Achebe" } });
    fireEvent.change(texts[1]!, { target: { value: INVITED_EMAIL } });
    fireEvent.change(form.querySelector('input[type="password"]')!, {
      target: { value: "Str0ng-Password-1" },
    });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(signUpEmail).toHaveBeenCalled();
    });
    await join();
    await waitFor(() => {
      expect(acceptInvitationRequest).toHaveBeenCalledWith(INVITATION_ID);
    });
  });

  /**
   * The page always opened its sign-in form, so an invited newcomer typed the
   * invited address and a chosen password into it and got "Invalid email or
   * password" from the API, there being no account yet. The invitation mail
   * carries ?mode=signup for an address with no account.
   */
  it("opens the create-account form when the invitation link asks for it", async () => {
    getSession.mockResolvedValue(signedOut() as never);
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}&mode=signup`);

    expect(await screen.findByRole("button", { name: "Create Account and Join" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign In and Join" })).toBeNull();
  });

  it("opens the sign-in form for an address that already has an account", async () => {
    getSession.mockResolvedValue(signedOut() as never);
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}&mode=signin`);

    expect(await screen.findByRole("button", { name: "Sign In and Join" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create Account and Join" })).toBeNull();
  });

  it("refuses a password the API's minimum length would reject", async () => {
    getSession.mockResolvedValue(signedOut() as never);
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}&mode=signup`);

    const submit = await screen.findByRole("button", { name: "Create Account and Join" });
    const form = submit.closest("form")!;
    const texts = form.querySelectorAll('input:not([type="password"])');
    fireEvent.change(texts[0]!, { target: { value: "Rosalind Achebe" } });
    fireEvent.change(texts[1]!, { target: { value: INVITED_EMAIL } });
    fireEvent.change(form.querySelector('input[type="password"]')!, {
      target: { value: "short1A" },
    });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument();
    });
    expect(signUpEmail).not.toHaveBeenCalled();
  });

  it("refuses a long password that misses the complexity rules", async () => {
    getSession.mockResolvedValue(signedOut() as never);
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}&mode=signup`);

    const submit = await screen.findByRole("button", { name: "Create Account and Join" });
    const form = submit.closest("form")!;
    const texts = form.querySelectorAll('input:not([type="password"])');
    fireEvent.change(texts[0]!, { target: { value: "Rosalind Achebe" } });
    fireEvent.change(texts[1]!, { target: { value: INVITED_EMAIL } });
    fireEvent.change(form.querySelector('input[type="password"]')!, {
      target: { value: "abcdefghij" },
    });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getAllByText(/uppercase letter/i).length).toBeGreaterThan(0);
    });
    expect(signUpEmail).not.toHaveBeenCalled();
  });

  it("shows refused credentials instead of silently doing nothing", async () => {
    getSession.mockResolvedValue(signedOut() as never);
    signInEmail.mockResolvedValue({ error: { message: "Invalid email or password" } } as never);
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);

    const submit = await screen.findByRole("button", { name: "Sign In and Join" });
    const form = submit.closest("form")!;
    fireEvent.change(form.querySelector('input:not([type="password"])')!, {
      target: { value: INVITED_EMAIL },
    });
    fireEvent.change(form.querySelector('input[type="password"]')!, {
      target: { value: "not-a-real-password" },
    });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText("Invalid email or password")).toBeInTheDocument();
    });
    expect(acceptInvitationRequest).not.toHaveBeenCalled();
  });

  it("reports the server's refusal when the signed-in account is the wrong one", async () => {
    getSession.mockImplementation(resolvesSignedIn());
    invitationRequest.mockRejectedValue(new Error("This invitation was issued to a different account"));
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);

    await waitFor(() => {
      expect(screen.getByText("This invitation was issued to a different account")).toBeInTheDocument();
    });
    expect(screen.queryByText("ROOT SENTINEL")).toBeNull();
  });

  it("shows who invites, where and as what, and joins nothing when the person leaves", async () => {
    getSession.mockImplementation(resolvesSignedIn());
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);

    expect(
      await screen.findByText("Ada (ada@acme.test) invited you to join Acme Warehouse as Read Only."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));

    expect(await screen.findByText("ROOT SENTINEL")).toBeInTheDocument();
    expect(acceptInvitationRequest).not.toHaveBeenCalled();
    // Forgotten in this tab, so the app does not lead back here.
    expect(window.sessionStorage.getItem("ictrl.pendingInvitationToken")).toBeNull();
  });

  it("shows the reason when joining is refused after all", async () => {
    getSession.mockImplementation(resolvesSignedIn());
    acceptInvitationRequest.mockRejectedValue(new Error("This invitation has expired"));
    renderAcceptInvitation(`/accept-invitation?invitation=${INVITATION_ID}`);
    await join();

    expect(await screen.findByText("This invitation has expired")).toBeInTheDocument();
    expect(screen.queryByText("ROOT SENTINEL")).toBeNull();
  });

  it("says so when the link carries no invitation id at all", async () => {
    getSession.mockImplementation(resolvesSignedIn());
    renderAcceptInvitation("/accept-invitation");

    await waitFor(() => {
      expect(screen.getByText(/no invitation code/i)).toBeInTheDocument();
    });
    expect(acceptInvitationRequest).not.toHaveBeenCalled();
  });
});
