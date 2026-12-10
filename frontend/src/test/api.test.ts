import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publicScores } from "../api";

function responseWith(body: unknown) {
  return {
    status: 200,
    ok: true,
    headers: new Headers({ "Content-Type": "application/json" }),
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("public scoreboard API", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("requests the unauthenticated endpoint with the trailing slash Django expects", async () => {
    fetchMock.mockResolvedValue(
      responseWith({ generatedAt: "", counts: { live: 0, scheduled: 0, completed: 0 }, live: [], recent: [], upcoming: [] }),
    );

    await publicScores.live();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/public/live-scores/");
    expect(options).toMatchObject({ method: "GET", credentials: "same-origin" });
  });

  it("passes an event filter through as a camelCase query parameter", async () => {
    fetchMock.mockResolvedValue(
      responseWith({ generatedAt: "", counts: { live: 0, scheduled: 0, completed: 0 }, live: [], recent: [], upcoming: [] }),
    );

    await publicScores.live(12);

    expect(fetchMock.mock.calls[0][0]).toBe("/api/public/live-scores/?eventId=12");
  });
});
