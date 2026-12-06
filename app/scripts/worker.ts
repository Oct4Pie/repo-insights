import { setTimeout } from 'node:timers/promises';
import { endPools } from '../src/lib/db';
import { runJob, scheduledJobs } from '../src/lib/scheduled';

const controller = new AbortController();
process.once('SIGTERM', () => controller.abort());
process.once('SIGINT', () => controller.abort());
const once = process.argv.includes('--once');
try {
  do {
    try {
      for (const job of await scheduledJobs(Date.now())) await runJob(job);
    } catch (error) {
      console.error('Scheduled jobs failed', error instanceof Error ? error.name : 'unknown');
      if (once) throw error;
    }
    if (once) break;
    // Docker development emulates the hosted schedule without a Cloudflare account.
    await setTimeout(60_000, undefined, {signal: controller.signal}).catch(() => {});
  } while (!controller.signal.aborted);
} finally {
  await endPools();
}
