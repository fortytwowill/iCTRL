import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "./render";
import { RecipientListInput } from "@/components/settings/RecipientListInput";

/**
 * The alert recipient lists (emails, phone numbers) are edited here and sent
 * whole by the card's Save, so what the list holds when Save is pressed must be
 * exactly what the master admin sees: valid, unique, and with nothing typed but
 * left un-added.
 */

const validate = (entry: string) => (entry.includes("@") ? null : "Must be an email.");

function Harness({ initial = [], onPending }: { initial?: string[]; onPending?: (p: boolean) => void }) {
  const [values, setValues] = useState(initial);
  return (
    <>
      <RecipientListInput
        label="Recipients"
        values={values}
        onChange={setValues}
        validate={validate}
        onPendingChange={onPending}
      />
      <output data-testid="values">{JSON.stringify(values)}</output>
    </>
  );
}

const typeEntry = (text: string) =>
  fireEvent.change(screen.getByLabelText("Recipients"), { target: { value: text } });
const stored = () => JSON.parse(screen.getByTestId("values").textContent ?? "[]");

describe("RecipientListInput", () => {
  it("adds a trimmed entry with the Add button and with Enter", () => {
    render(<Harness />);

    typeEntry("  a@x.test ");
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    typeEntry("b@x.test");
    fireEvent.keyDown(screen.getByLabelText("Recipients"), { key: "Enter" });

    expect(stored()).toEqual(["a@x.test", "b@x.test"]);
  });

  it("removes an entry", () => {
    render(<Harness initial={["a@x.test", "b@x.test"]} />);

    fireEvent.click(screen.getByRole("button", { name: "Remove a@x.test" }));

    expect(stored()).toEqual(["b@x.test"]);
  });

  it("refuses an invalid entry and says why", () => {
    render(<Harness />);

    typeEntry("nope");
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));

    expect(screen.getByText("Must be an email.")).toBeInTheDocument();
    expect(stored()).toEqual([]);
  });

  it("refuses a duplicate regardless of case", () => {
    render(<Harness initial={["a@x.test"]} />);

    typeEntry("A@X.test");
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));

    expect(screen.getByText("Already added.")).toBeInTheDocument();
    expect(stored()).toEqual(["a@x.test"]);
  });

  it("reports a typed-but-not-added entry as pending until it is added or cleared", () => {
    const onPending = vi.fn();
    render(<Harness onPending={onPending} />);

    typeEntry("a@x.test");
    expect(onPending).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    expect(onPending).toHaveBeenLastCalledWith(false);
  });
});
