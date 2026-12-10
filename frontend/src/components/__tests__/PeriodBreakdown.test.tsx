import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PeriodBreakdown } from "../PeriodBreakdown";

const periods = [
  { id: 1, label: "Set 1", homeScore: 21, awayScore: 18, order: 0 },
  { id: 2, label: "Set 2", homeScore: 19, awayScore: 21, order: 1 },
];

describe("PeriodBreakdown", () => {
  it("shows every period with its score", () => {
    render(<PeriodBreakdown periods={periods} label="Set scores" />);

    const group = screen.getByRole("group", { name: "Set scores" });
    expect(group).toBeInTheDocument();
    expect(group).toHaveTextContent("Set 1");
    expect(group).toHaveTextContent("21–18");
    expect(group).toHaveTextContent("Set 2");
    expect(group).toHaveTextContent("19–21");
  });

  it("renders nothing for a fixture without periods", () => {
    const { container } = render(<PeriodBreakdown periods={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
