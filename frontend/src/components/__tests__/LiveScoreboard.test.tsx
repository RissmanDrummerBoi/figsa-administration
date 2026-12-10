import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { events, publicScores } from "../../api";
import type { LiveScores } from "../../types";
import { LiveScoreboard } from "../LiveScoreboard";

vi.mock("../../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api")>();
  return {
    ...actual,
    events: { ...actual.events, liveScores: vi.fn() },
    publicScores: { live: vi.fn() },
  };
});

const liveLatch = {
  id: 7,
  event: 5,
  eventName: "Live Scoreboard Demo",
  eventStatus: "in_progress",
  venue: "Demo Sports Ground",
  provinceName: "Northern Cape",
  codeName: "Morabaraba",
  homeTeamName: "Kasi Kings",
  awayTeamName: "Rising Stars",
  homeScore: 2,
  awayScore: 1,
  playedAt: "2026-12-09",
  stage: "Semi-final",
  scoringMode: "sets" as const,
  periodLabel: "Set",
  clock: "35'",
  status: "live",
  periods: [
    { id: 1, label: "Set 1", homeScore: 21, awayScore: 18, order: 0 },
    { id: 2, label: "Set 2", homeScore: 19, awayScore: 21, order: 1 },
    { id: 3, label: "Set 3", homeScore: 21, awayScore: 15, order: 2 },
  ],
  updatedAt: "2026-12-09T18:00:00Z",
};

const payload: LiveScores = {
  generatedAt: "2026-12-09T18:00:00Z",
  counts: { live: 1, scheduled: 2, completed: 4 },
  live: [liveLatch],
  recent: [],
  upcoming: [],
};

function renderBoard(publicBoard: boolean) {
  return render(
    <MemoryRouter>
      <LiveScoreboard publicBoard={publicBoard} />
    </MemoryRouter>,
  );
}

describe("LiveScoreboard", () => {
  beforeEach(() => {
    vi.mocked(publicScores.live).mockResolvedValue(payload);
    vi.mocked(events.liveScores).mockResolvedValue(payload);
  });

  it("reports the live fixture, totals and period breakdown on the public board", async () => {
    renderBoard(true);

    const card = await screen.findByRole("article");
    expect(within(card).getByText("Kasi Kings")).toBeInTheDocument();
    expect(within(card).getByText("Rising Stars")).toBeInTheDocument();
    expect(within(card).getByText("Set 1")).toBeInTheDocument();
    expect(within(card).getByText("21–18")).toBeInTheDocument();
    expect(within(card).getByText("Live Scoreboard Demo")).toBeInTheDocument();
    expect(publicScores.live).toHaveBeenCalled();
  });

  it("does not expose admin event links on the public board", async () => {
    renderBoard(true);

    await screen.findByRole("article");
    const links = screen.queryAllByRole("link");
    expect(links.some((link) => link.getAttribute("href")?.startsWith("/events/"))).toBe(false);
  });

  it("links to the private event page for signed-in users", async () => {
    renderBoard(false);

    await screen.findByRole("article");
    const links = screen.getAllByRole("link");
    expect(links.some((link) => link.getAttribute("href") === "/events/5")).toBe(true);
    expect(events.liveScores).toHaveBeenCalled();
  });

  it("uses visitor-friendly wording when the public board is empty", async () => {
    vi.mocked(publicScores.live).mockResolvedValue({
      ...payload,
      counts: { live: 0, scheduled: 0, completed: 0 },
      live: [],
      recent: [],
      upcoming: [],
    });
    renderBoard(true);

    expect(await screen.findByText("No live matches")).toBeInTheDocument();
    expect(screen.getByText(/no published live matches right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/set its status to Live/i)).not.toBeInTheDocument();
  });
});
