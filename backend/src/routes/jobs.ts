import { Router } from 'express';
import { JobService } from '../services/jobService';

export const jobRouter = Router();

// Submit job
jobRouter.post('/', async (req, res) => {
  try {
    const job = await JobService.submitJob(req.body);
    res.status(201).json(job);
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

// Lease job
jobRouter.post('/lease', async (req, res) => {
  try {
    const { queueId, workerId } = req.body;
    const result = await JobService.leaseJob(queueId, workerId);
    if (!result) {
      return res.status(204).send(); // No jobs available
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// Heartbeat
jobRouter.post('/:id/heartbeat', async (req, res) => {
  try {
    const { leaseToken } = req.body;
    await JobService.heartbeat(req.params.id, leaseToken);
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

// Complete or Fail
jobRouter.post('/:id/resolve', async (req, res) => {
  try {
    const { leaseToken, success, result, error } = req.body;
    await JobService.resolveJob(req.params.id, leaseToken, success, success ? result : error);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: String(err) });
  }
});
