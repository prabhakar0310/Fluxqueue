import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { jobRouter } from './routes/jobs';
import { adminRouter } from './routes/admin';

// Start background worker
import './worker';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Routes
app.use('/jobs', jobRouter);
app.use('/admin', adminRouter);

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`[Server] FluxQueue API running on port ${PORT}`);
});
