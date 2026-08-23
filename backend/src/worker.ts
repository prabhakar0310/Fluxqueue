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

// Concurrency-safe loop to requeue RETRY_SCHEDULED or SCHEDULED jobs when their runAt time is reached
setInterval(async () => {
  try {
    const { prisma } = await import('./db');
    const now = new Date();
    let promotedCount = 0;

    await prisma.$transaction(async (tx) => {
      // Find jobs to promote with a lock
      const jobsToPromote = await tx.$queryRaw<any[]>`
        SELECT id FROM "Job"
        WHERE (state = 'RETRY_SCHEDULED' OR state = 'SCHEDULED') AND "runAt" <= ${now}
        FOR UPDATE SKIP LOCKED
      `;

      for (const job of jobsToPromote) {
        await tx.job.update({
          where: { id: job.id },
          data: { state: 'QUEUED' }
        });
        promotedCount++;
      }
    });

    if (promotedCount > 0) {
      console.log(`[Worker] Promoted ${promotedCount} scheduled jobs to QUEUED.`);
    }
  } catch (err) {
    console.error('[Worker] Error promoting scheduled jobs:', err);
  }
}, 5000);

// Age-based priority promotion: Prevent starvation of low-priority jobs
setInterval(async () => {
  try {
    const { prisma } = await import('./db');
    // For MVP: jobs in QUEUED state for more than 5 minutes get +1 priority, max priority 100
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    let upgradedCount = 0;

    await prisma.$transaction(async (tx) => {
      const agingJobs = await tx.$queryRaw<any[]>`
        SELECT id, priority FROM "Job"
        WHERE state = 'QUEUED' AND "updatedAt" <= ${fiveMinutesAgo} AND priority < 100
        FOR UPDATE SKIP LOCKED
      `;

      for (const job of agingJobs) {
        await tx.job.update({
          where: { id: job.id },
          data: { 
            priority: job.priority + 1,
            // updating any field updates `updatedAt`, which resets the 5 minute timer
          }
        });
        upgradedCount++;
      }
    });

    if (upgradedCount > 0) {
      console.log(`[Worker] Upgraded priority for ${upgradedCount} starving jobs.`);
    }
  } catch (err) {
    console.error('[Worker] Error running priority promotion:', err);
  }
}, 60000); // Check every minute

console.log('[Worker] Background processes started.');
