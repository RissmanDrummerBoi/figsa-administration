import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { PublicLivePage } from "../PublicLivePage";

vi.mock("../../components/LiveScoreboard", () => ({
  LiveScoreboard: ({ publicBoard }: { publicBoard?: boolean }) => (
    <div data-testid="public-board" data-public={String(publicBoard)} />
  ),
}));

describe("PublicLivePage", () => {
  it("renders without an administrator session and loads the public board", () => {
    render(
      <MemoryRouter initialEntries={["/live"]}>
        <PublicLivePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Live scores" })).toBeInTheDocument();
    const board = screen.getByTestId("public-board");
    expect(board).toHaveAttribute("data-public", "true");
    expect(screen.getByRole("link", { name: /administrator sign in/i })).toHaveAttribute("href", "/");
  });

  it("states that no member or player information is published", () => {
    render(
      <MemoryRouter>
        <PublicLivePage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/shows no member or player information/i)).toBeInTheDocument();
    expect(screen.getByText(/results are provisional/i)).toBeInTheDocument();
  });
});
