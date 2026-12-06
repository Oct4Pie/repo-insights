import { describe, expect, it } from "vitest";
import {
  scoreStars,
  selectSample,
  type Stargazer,
} from "../src/lib/star-score";

const start = Date.parse("2026-10-05T00:00:00Z");
const normal = {
  created: Date.parse("2024-01-01"),
  publicRepos: 5,
  publicGists: 0,
  followers: 5,
  recentPublicEvent: true,
};
const low = {
  ...normal,
  publicRepos: 0,
  followers: 0,
  recentPublicEvent: false,
};
const population = (count: number, burst: number): Stargazer[] =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    login: "never-published-" + i,
    time: start + (i < burst ? i * 9_000 : (i + 1) * 3_600_000),
  }));

describe("verified stars", () => {
  it("keeps an organic launch burst in the estimate", () => {
    const stars = population(35, 12);
    const profiles = new Map(stars.map(({ id }) => [id, normal]));
    expect(scoreStars(stars, profiles)).toEqual({
      methodology: "1.0",
      population: 35,
      sample: 35,
      scored: 35,
      organicShare: 100,
      bursts: [{ week: "2026-10-05", stars: 12 }],
    });
  });

  it("requires two signals and hides small bursts", () => {
    const stars = population(30, 8);
    const profiles = new Map(stars.map(({ id }) => [id, low]));
    profiles.set(30, { ...low, created: start - 86_400_000 });
    const report = scoreStars(stars, profiles);
    expect(report).toMatchObject({ organicShare: 70, bursts: [] });
    expect(JSON.stringify(report)).not.toMatch(
      /never-published|followers|publicGists/,
    );
  });

  it("rejects low coverage even when it can score 20 accounts", () => {
    const stars = population(60, 0);
    const profiles = new Map(
      selectSample(stars)
        .slice(0, 47)
        .map(({ id }) => [id, normal]),
    );
    expect(scoreStars(stars, profiles)).toBeNull();
    profiles.set(selectSample(stars)[47].id, normal);
    expect(scoreStars(stars, profiles)?.scored).toBe(48);
  });

  it("produces the same bounded sampling and scoring across permutations", () => {
    let state = 24012026;
    const pick = () =>
      (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    for (let trial = 0; trial < 32; trial++) {
      const stars = population(80 + trial * 2, trial % 16);
      const profiles = new Map(
        stars.map(({ id }) => [id, pick() < 0.45 ? low : normal]),
      );
      const shuffled = stars
        .map((star) => ({ star, rank: pick() }))
        .sort((a, b) => a.rank - b.rank)
        .map(({ star }) => star);
      expect(selectSample(stars).map(({ id }) => id)).toEqual(
        selectSample(shuffled).map(({ id }) => id),
      );
      const report = scoreStars(stars, profiles);
      expect(report).toEqual(scoreStars(shuffled, profiles));
      expect(report).toMatchObject({ sample: 60, scored: 60 });
      expect(report!.organicShare).toBeGreaterThanOrEqual(0);
      expect(report!.organicShare).toBeLessThanOrEqual(100);
    }
  });
});
