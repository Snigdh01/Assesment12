import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DetailRow, Field, Stat, StatusBadge } from "@/components/ui";

describe("StatusBadge", () => {
  it("renders a human readable label and the correct colour class", () => {
    render(<StatusBadge status="approved" />);
    const badge = screen.getByText("Approved");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("badge-green");
  });

  it("renders warning styling for referred and review states", () => {
    render(<StatusBadge status="under_review" />);
    expect(screen.getByText("Under Review").className).toContain("badge-blue");
  });

  it("falls back to a neutral badge for unknown statuses", () => {
    render(<StatusBadge status="something_new" />);
    expect(screen.getByText("Something New").className).toContain("badge-slate");
  });
});

describe("Field", () => {
  it("associates a label with the control and shows hints", () => {
    render(
      <Field label="Sum insured" hint="Between 1 and 5 lakh">
        <input aria-label="sum" />
      </Field>
    );
    expect(screen.getByText("Sum insured")).toBeInTheDocument();
    expect(screen.getByText("Between 1 and 5 lakh")).toBeInTheDocument();
    expect(screen.getByLabelText("sum")).toBeInTheDocument();
  });

  it("shows a validation error instead of the hint", () => {
    render(
      <Field label="Amount" hint="optional" error="Amount is required">
        <input />
      </Field>
    );
    expect(screen.getByText("Amount is required")).toBeInTheDocument();
    expect(screen.queryByText("optional")).not.toBeInTheDocument();
  });
});

describe("Stat and DetailRow", () => {
  it("renders a statistic with label and hint", () => {
    render(<Stat label="Active policies" value={3} hint="Currently in force" />);
    expect(screen.getByText("Active policies")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Currently in force")).toBeInTheDocument();
  });

  it("renders a definition row", () => {
    render(
      <dl>
        <DetailRow label="Premium" value="₹1,000" />
      </dl>
    );
    expect(screen.getByText("Premium")).toBeInTheDocument();
    expect(screen.getByText("₹1,000")).toBeInTheDocument();
  });
});
