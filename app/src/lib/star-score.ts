import { createHash } from "node:crypto";

const DAY = 86_400_000;
const WEEK = DAY * 7;
export const MIN_PROFILES = 20;
export const SAMPLE_SIZE = 60;
export const MAX_STARGAZERS = 5000;
export const SCORE_VERSION = "1.0";
export type Stargazer = { id: number; login: string; time: number };
type Profile = {
  created: number;
  publicRepos: number;
  publicGists: number;
  followers: number;
  recentPublicEvent: boolean;
};
export type StarScore = {
  methodology: string;
  population: number;
  sample: number;
  scored: number;
  organicShare: number;
  bursts: { week: string; stars: number }[];
};

export function selectSample(stars: Stargazer[]) {
  return stars
    .map((star) => ({
      star,
      rank: createHash("sha256").update(String(star.id)).digest("hex"),
    }))
    .sort((a, b) => a.rank.localeCompare(b.rank))
    .slice(0, SAMPLE_SIZE)
    .map(({ star }) => star);
}

// A difference array marks overlapping windows without visiting every star in each window.
function synchronizedStars(stars: Stargazer[]) {
  const ordered = [...stars].sort((a, b) => a.time - b.time);
  const changes = Array<number>(ordered.length + 1).fill(0);
  let left = 0;
  for (let right = 0; right < ordered.length; right++) {
    while (ordered[right].time - ordered[left].time > 5 * 60_000) left++;
    if (right - left >= 7) {
      changes[left]++;
      changes[right + 1]--;
    }
  }
  let coverage = 0;
  return new Set(
    ordered
      .filter((_, index) => (coverage += changes[index]) > 0)
      .map((star) => star.id),
  );
}

export function scoreStars(
  stars: Stargazer[],
  profiles: ReadonlyMap<number, Profile>,
): StarScore | null {
  const sample = selectSample(stars);
  const synchronized = synchronizedStars(stars);
  let flagged = 0;
  let scored = 0;
  for (const star of sample) {
    const profile = profiles.get(star.id);
    if (!profile) continue;
    scored++;
    const lowFootprint =
      profile.publicRepos === 0 &&
      profile.publicGists === 0 &&
      profile.followers <= 1;
    const recentAccount =
      star.time >= profile.created && star.time - profile.created < 30 * DAY;
    const lowActivity = lowFootprint && !profile.recentPublicEvent;
    const corroborated =
      Number(lowActivity) +
      Number(recentAccount) +
      Number(synchronized.has(star.id));
    if (corroborated >= 2) flagged++;
  }
  if (scored < MIN_PROFILES || scored / sample.length < 0.8) return null;
  const counts = new Map<number, number>();
  // Monday 00:00 UTC, relative to the epoch's Thursday.
  for (const star of stars) {
    if (!synchronized.has(star.id)) continue;
    const week = Math.floor((star.time + 3 * DAY) / WEEK) * WEEK - 3 * DAY;
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  const bursts = [...counts]
    .filter(([, count]) => count >= 10)
    .sort(([a], [b]) => a - b)
    .map(([time, stars]) => ({
      week: new Date(time).toISOString().slice(0, 10),
      stars,
    }));
  return {
    methodology: SCORE_VERSION,
    population: stars.length,
    sample: sample.length,
    scored,
    organicShare: Math.round((100 * (scored - flagged)) / scored),
    bursts,
  };
}
