import { Router } from 'express';
import { prisma } from '../db';
import { JobService } from '../services/jobService';

export const adminRouter = Router();

// Dashboard stats
adminRouter.get('/stats', async (req, res) => {
  try {
    const stats = await prisma.job.groupBy({
      by: ['state'],
      _count: { state: true }
    });
    const result: Record<string, number> = {};
    for (const s of stats) {
      result[s.state] = s._count.state;
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// List jobs with optional state filter
adminRouter.get('/jobs', async (req, res) => {
  try {
    const { state, limit } = req.query;
    const jobs = await prisma.job.findMany({
      where: state ? { state: state as any } : {},
      orderBy: { createdAt: 'desc' },
      take: Number(limit) || 50
    });
    res.json(jobs);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// Redrive a dead-lettered job
adminRouter.post('/redrive/:id', async (req, res) => {
  try {
    const job = await prisma.job.findUnique({ where: { id: req.params.id } });
    if (!job) return res.status(404).json({ error: 'Job not found' });
    if (job.state !== 'DEAD_LETTERED') return res.status(400).json({ error: 'Job is not dead-lettered' });

    const updated = await prisma.job.update({
      where: { id: req.params.id },
      data: {
        state: 'QUEUED',
        retriesCount: 0,
        error: null,
        runAt: new Date()
      }
    });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});
