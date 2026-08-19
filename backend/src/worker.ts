import { JobService } from './services/jobService';

// Run crash recovery every 10 seconds
setInterval(async () => {
  try {
    const recoveredCount = await JobService.recoverLeases();
    if (recoveredCount > 0) {
      console.log(`[Worker] Recovered ${recoveredCount} expired leases.`);
    }
  } catch (error) {
    console.error('[Worker] Error during lease recovery:', error);
  }
}, 10000);

// Basic loop to requeue RETRY_SCHEDULED jobs when their runAt time is reached
setInterval(async () => {
    try {
        const { prisma } = await import('./db');
        const now = new Date();
        const { count } = await prisma.job.updateMany({
            where: {
                state: 'RETRY_SCHEDULED',
                runAt: { lte: now }
            },
            data: {
                state: 'QUEUED'
            }
        });
        if (count > 0) {
            console.log(`[Worker] Promoted ${count} retrying jobs back to QUEUED.`);
        }
    } catch(err) {
        console.error('[Worker] Error promoting retries:', err);
    }
}, 5000);

console.log('[Worker] Background processes started.');
