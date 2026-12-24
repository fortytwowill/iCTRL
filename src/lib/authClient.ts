import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";
import i18n from "@/i18n";

export const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "http://localhost:3101",
  // Must mirror the server's plugin list, or signIn.magicLink does not exist on
  // the client and the "Sign in with Magic Link" button has nothing to call.
  plugins: [magicLinkClient()],
  // The server writes sign-in and reset emails in this language when the account has none saved.
  fetchOptions: {
    onRequest: (context) => {
      context.headers.set("accept-language", i18n.language);
    },
  },
});

export const { signIn, signUp, signOut, useSession } = authClient;
