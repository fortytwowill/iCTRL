import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "./render";
import { AIAssistantSettingsCard } from "@/components/settings/AIAssistantSettingsCard";
import "@/i18n";

/** The saved key was entered for one provider; PUT /api/settings/ai-assistant wants it again for another. */

const mutate = vi.fn();
const config = { enabled: true, endpoint: "https://one.example.test/v1", model: "m", hasApiKey: true };

vi.mock("@/hooks/useAIAssistant", () => ({
  useAIAssistantConfig: () => ({ data: config, isLoading: false }),
  useUpdateAIAssistantConfig: () => ({ mutate, isPending: false }),
}));

const NEEDS_KEY = "Enter the API key for this endpoint. The saved key stays with the previous one.";
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { selector: "input" }), { target: { value } });
const saveButton = () => screen.getByRole("button", { name: "Save" });

describe("changing the assistant's endpoint", () => {
  beforeEach(() => {
    mutate.mockClear();
    render(<AIAssistantSettingsCard />);
  });

  it("asks for the key of a provider on another server before saving", () => {
    type("Endpoint", "https://two.example.test/v1");
    expect(screen.getByText(NEEDS_KEY)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();

    type("API key", "second");
    expect(screen.queryByText(NEEDS_KEY)).toBeNull();
    fireEvent.click(saveButton());
    expect(mutate.mock.calls[0][0]).toEqual({ endpoint: "https://two.example.test/v1", apiKey: "second" });
  });

  it("keeps the saved key for another path on the same server", () => {
    type("Endpoint", "https://one.example.test/v2");
    expect(screen.queryByText(NEEDS_KEY)).toBeNull();
    fireEvent.click(saveButton());
    expect(mutate.mock.calls[0][0]).toEqual({ endpoint: "https://one.example.test/v2" });
  });
});
