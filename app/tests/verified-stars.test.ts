import {afterAll, beforeEach, expect, it, vi} from 'vitest';
import {pool} from '../src/lib/db';
import {recordDelivery} from '../src/lib/webhooks';
import {changeVerification, scanVerifiedStars, verifiedReport} from '../src/lib/verified-stars';
import {seedRepo} from './support/database';

const user = 960001;
let repo: string;
beforeEach(async () => {
  vi.stubEnv('GITHUB_MODE', 'fixture');
  await pool.query('DELETE FROM accounts WHERE id=$1', [user]);
  repo = await seedRepo(user, 101, 100, 'demo/Archify');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await pool.query('DELETE FROM accounts WHERE id=$1', [user]);
  await pool.end();
});

it('publishes only aggregates for the active opt-in and issues a new ID after revocation', async () => {
  await expect(changeVerification(repo, user + 1, true)).resolves.toBeNull();
  expect(await scanVerifiedStars(repo)).toBe('skipped');
  const grant = (await changeVerification(repo, user, true))!.generation!;
  expect((await changeVerification(repo, user, true))!.generation).toBe(grant);
  const concurrent = await Promise.all([scanVerifiedStars(repo), scanVerifiedStars(repo)]);
  expect(concurrent.sort()).toEqual(['ready', 'skipped']);
  const snapshot = await verifiedReport(grant);
  expect(snapshot?.report).toMatchObject({population: 36, sample: 36, scored: 36, organicShare: 72,
    bursts: [{stars: 10}], packageUsage: {dependent_repos_count: 21}});
  expect(JSON.stringify(snapshot)).not.toContain('stargazer-');
  await changeVerification(repo, user, false);
  expect(await verifiedReport(grant)).toBeUndefined();
  const next = (await changeVerification(repo, user, true))!.generation;
  expect(next).not.toBe(grant);
});

it.each(['privatized', 'transferred', 'renamed'])('revokes an already published report on %s', async (action) => {
  const grant = (await changeVerification(repo, user, true))!.generation!;
  expect(await scanVerifiedStars(repo)).toBe('ready');
  const delivery = 'verified-stars-fixture-' + action;
  try {
    await recordDelivery(delivery, 'repository', {action, repository: {id: 101, full_name: 'demo/renamed'}, installation: {id: 100}});
    expect(await verifiedReport(grant)).toBeUndefined();
    expect(await scanVerifiedStars(repo)).toBe('skipped');
  } finally {
    await pool.query('DELETE FROM deliveries WHERE id=$1', [delivery]);
  }
});
