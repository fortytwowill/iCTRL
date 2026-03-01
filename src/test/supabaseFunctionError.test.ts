import { describe, expect, it } from "vitest";
import { parseFunctionInvokeError } from "@/lib/supabaseFunctionError";

describe("parseFunctionInvokeError", () => {
  it("parses structured JSON error payloads", async () => {
    const error = Object.assign(new Error("Request failed"), {
      context: new Response(
        JSON.stringify({
          code: "expired",
          error: "This invitation has expired.",
          stage: "validation",
        }),
        {
          status: 410,
          headers: { "Content-Type": "application/json" },
        }
      ),
    });

    await expect(parseFunctionInvokeError(error)).resolves.toEqual({
      status: 410,
      code: "expired",
      stage: "validation",
      message: "This invitation has expired.",
    });
  });

  it("falls back to plain-text response bodies and strips generic non-2xx wrappers", async () => {
    const error = Object.assign(new Error("non-2xx"), {
      context: new Response("non-2xx", {
        status: 500,
        headers: { "Content-Type": "text/plain" },
      }),
    });

    await expect(parseFunctionInvokeError(error)).resolves.toEqual({
      status: 500,
      message: "Request failed",
    });
  });
});
