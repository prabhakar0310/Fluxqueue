import { JobService } from '../services/jobService';
import { prisma } from '../db';

describe('Job Concurrency', () => {
  it('prevents two workers from leasing the same job simultaneously', async () => {
    // 1. Create a single job
    const job = await JobService.submitJob({
      tenantId: 'test-tenant',
      queueId: 'test-queue',
      payload: { data: 'test' }
    });

    // 2. Simulate two workers trying to lease from the same queue at the EXACT same time
    const [worker1Result, worker2Result] = await Promise.all([
      JobService.leaseJob('test-queue', 'worker-1'),
      JobService.leaseJob('test-queue', 'worker-2')
    ]);

    // 3. Assert that only ONE worker got the job, and the other got null
    const successCount = [worker1Result, worker2Result].filter(r => r !== null).length;
    expect(successCount).toBe(1);

    // Clean up
    await prisma.job.delete({ where: { id: job.id } });
  });
});
