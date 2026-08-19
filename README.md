# FluxQueue

A fault-tolerant, scoped job queue system demonstrating core distributed systems concepts.

## Core Features Implemented
- **Job State Machine:** Enforced state transitions (Created → Scheduled → Queued → Leased → Running → Succeeded/Failed)
- **Job Leasing:** Explicit lease tokens with expiration. Only the current lease holder can update/complete a job.
- **Idempotency:** Idempotent job submission (deduplication) and race-safe job resolution.
- **Worker Crash Recovery:** Background process to detect expired leases and requeue jobs.
- **Retry Policy & Dead-Lettering:** Exponential backoff for failures and dead-letter queue after exhaustion.
- **Dashboard:** A stunning, modern React + Vite dashboard to monitor queue depth, leased jobs, and redrive dead-lettered jobs.

## Tech Stack
- **Backend:** Node.js, Express, TypeScript, Prisma (PostgreSQL), ioredis (Redis)
- **Frontend:** React, Vite, Lucide Icons, Vanilla CSS (Custom Design System)

## Explicitly Cut Features (Design Decisions)
To maintain a tight, provable core focused on concurrency and fault-tolerance, the following features from the original spec were intentionally omitted:
- **Multiple Broker Support:** We use Redis exclusively for leasing, reducing infrastructure overhead.
- **Worker SDKs in Multiple Languages:** We focused purely on the backend logic in TypeScript.
- **gRPC Streaming Dispatch:** Simple HTTP long-polling is used instead.
- **OpenTelemetry Tracing:** Standard structured logging is used instead.
- **Workflow DAGs / Sagas / Autoscaling:** Too much breadth, detracts from the core queueing mechanics.
- **Hierarchical Rate Limiting:** Omitted to focus on core scheduling and recovery algorithms.

## Running Locally
1. Start infrastructure: `docker-compose up -d`
2. Start backend: `cd backend && npm run dev`
3. Start frontend: `cd frontend && npm run dev`
