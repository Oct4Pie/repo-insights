import { setTimeout } from 'node:timers/promises';
import { endPools } from '../src/lib/db';
import { syncDue } from '../src/lib/sync';
import { sendAlerts } from '../src/lib/alerts';

const controller = new AbortController();
process.once('SIGTERM', () => controller.abort());
process.once('SIGINT', () => controller.abort());
try {
  do {
    try {
      await syncDue();
      await sendAlerts();
    } catch (error) {
      console.error('Worker iteration failed', error instanceof Error ? error.name : 'unknown');
      if (process.argv.includes('--once')) throw error;
    }
    if (process.argv.includes('--once')) break;
    await setTimeout(5000, undefined, { signal: controller.signal }).catch(() => {});
  } while (!controller.signal.aborted);
} finally {
  await endPools();
}
