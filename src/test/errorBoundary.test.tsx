import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import "@/i18n";
import { render } from "./render";

function Broken(): never {
  throw new Error("render failed");
}

describe("the error boundary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows a way out and no technical text when a child throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(document.body).not.toHaveTextContent("render failed");
  });
});
