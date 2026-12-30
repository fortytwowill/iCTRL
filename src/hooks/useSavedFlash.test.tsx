import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Button } from "@mantine/core";
import { MantineProvider } from "@mantine/core";
import { useSavedFlash } from "@/hooks/useSavedFlash";

function Probe() {
  const [saved, flash] = useSavedFlash();
  return (
    <Button onClick={flash}>{saved ? "Saved" : "Save"}</Button>
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("says Saved for two seconds after flash, then Save again", () => {
  render(
    <MantineProvider>
      <Probe />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1999));
  expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
});
