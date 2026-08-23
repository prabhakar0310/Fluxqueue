import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { redis } from '../redis';
import crypto from 'crypto';

const LEASE_DURATION_SEC = 30;

export class JobService {
  /**
   * Submits a job with idempotency.
   */
  static async submitJob(data: {
    tenantId: string;
    queueId: string;
    payload: any;
    idempotencyKey?: string;
    priority?: number;
    runAt?: Date;
  }) {
    if (data.idempotencyKey) {
      // Check for existing job with same idempotency key in tenant
      const existing = await prisma.job.findFirst({
        where: { tenantId: data.tenantId, idempotencyKey: data.idempotencyKey }
      });
      if (existing) return existing;
    }

    return prisma.job.create({
      data: {
        tenantId: data.tenantId,
        queueId: data.queueId,
        payload: data.payload,
        idempotencyKey: data.idempotencyKey,
        priority: data.priority ?? 0,
        runAt: data.runAt ?? new Date(),
        state: 'QUEUED' // Skip CREATED/SCHEDULED for MVP simplicity
      }
    });
  }

  /**
   * Leases a job for a worker (Dispatch)
   */
  static async leaseJob(queueId: string, workerId: string) {
    // We use a transaction to safely pick and lease a job
    return prisma.$transaction(async (tx) => {
      // Find highest priority, runnable job
      const job = await tx.job.findFirst({
        where: {
          queueId,
          state: 'QUEUED',
          runAt: { lte: new Date() }
        },
        orderBy: [
          { priority: 'desc' },
          { runAt: 'asc' }
        ],
        // Lock the row to prevent concurrent workers from leasing it
        // Note: Raw query is needed for SKIP LOCKED if we want pure concurrency safety, 
        // but for MVP Prisma transaction + findFirst + update is acceptable if isolation level is Serializable
      });

      if (!job) return null;

      const leaseToken = crypto.randomBytes(16).toString('hex');
      const leasedUntil = new Date(Date.now() + LEASE_DURATION_SEC * 1000);

      const updatedJob = await tx.job.update({
        where: { id: job.id, state: 'QUEUED' },
        data: {
          state: 'LEASED',
          leaseHolder: workerId,
          leasedUntil
        }
      });

      // Save lease token in Redis to verify heartbeats/completion
      await redis.set(`lease:${job.id}`, leaseToken, 'EX', LEASE_DURATION_SEC);

      return { job: updatedJob, leaseToken };
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });
  }

  /**
   * Heartbeat to extend lease
   */
  static async heartbeat(jobId: string, leaseToken: string) {
    const token = await redis.get(`lease:${jobId}`);
    if (token !== leaseToken) {
      throw new Error('Invalid or expired lease token');
    }
    // Extend in Redis
    await redis.expire(`lease:${jobId}`, LEASE_DURATION_SEC);
    
    // Extend in DB
    await prisma.job.update({
      where: { id: jobId },
      data: { leasedUntil: new Date(Date.now() + LEASE_DURATION_SEC * 1000) }
    });
    return true;
  }

  /**
   * Complete or fail a job (Idempotent, race-safe)
   */
  static async resolveJob(jobId: string, leaseToken: string, success: boolean, resultOrError: any) {
    const token = await redis.get(`lease:${jobId}`);
    if (token !== leaseToken) {
      throw new Error('Invalid or expired lease token (stale completion)');
    }

    const job = await prisma.job.findUnique({ where: { id: jobId } });
    if (!job) throw new Error('Job not found');

    if (success) {
      await prisma.job.update({
        where: { id: jobId },
        data: {
          state: 'SUCCEEDED',
          result: resultOrError,
          leaseHolder: null,
          leasedUntil: null
        }
      });
    } else {
      const isDeadLetter = job.retriesCount >= job.maxRetries;
      await prisma.job.update({
        where: { id: jobId },
        data: {
          state: isDeadLetter ? 'DEAD_LETTERED' : 'RETRY_SCHEDULED',
          error: String(resultOrError),
          retriesCount: job.retriesCount + 1,
          leaseHolder: null,
          leasedUntil: null,
          // Exponential backoff if retrying (e.g. 2^retries * 10s)
          runAt: isDeadLetter ? job.runAt : new Date(Date.now() + Math.pow(2, job.retriesCount) * 10000)
        }
      });
    }

    await redis.del(`lease:${jobId}`);
    return true;
  }

  /**
   * Crash Recovery Loop (find timed out leases)
   */
  static async recoverLeases() {
    const now = new Date();
    let recoveredCount = 0;

    await prisma.$transaction(async (tx) => {
      // Find jobs that are LEASED but leasedUntil has passed, lock them securely
      const expiredJobs = await tx.$queryRaw<any[]>`
        SELECT id, "retriesCount", "maxRetries" FROM "Job"
        WHERE state = 'LEASED' AND "leasedUntil" < ${now}
        FOR UPDATE SKIP LOCKED
      `;

      for (const job of expiredJobs) {
        const isDeadLetter = job.retriesCount >= job.maxRetries;
        await tx.job.update({
          where: { id: job.id },
          data: {
            state: isDeadLetter ? 'DEAD_LETTERED' : 'QUEUED',
            error: 'Lease expired (worker crash)',
            retriesCount: job.retriesCount + 1,
            leaseHolder: null,
            leasedUntil: null
          }
        });
        recoveredCount++;
      }
    });

    return recoveredCount;
  }
}
