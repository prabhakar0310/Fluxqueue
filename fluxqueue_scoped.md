# FluxQueue — Scoped MVP Spec (Toned Down for a Portfolio Project)

## Philosophy

The original spec reads like a production team's multi-month roadmap. The goal here isn't to build all of it — it's to build a **smaller set of pieces, correctly, deeply, and provably**. What gets you hired is being able to explain *why* a finished piece works under a hostile interviewer's questions, not a longer feature checklist.

Rule used below: **keep** something if it directly demonstrates a distributed-systems concept an interviewer would probe (state machines, concurrency safety, idempotency, failure recovery). **Cut** something if it's mostly plumbing/breadth (more brokers, more languages, more dashboards) that doesn't teach or prove a new concept.

## Must-Build Core (this *is* the project)

**1. Job state machine**
- States: `Created → Scheduled → Queued → Leased → Running → Succeeded / Failed → Retry Scheduled → Cancelled / Dead-lettered`
- Enforce illegal transitions in code (a completed job can never go back to running, a cancelled job can't be leased, etc.)
- *Why keep:* small, cleanly testable, and a natural whiteboard question. You should be able to draw this from memory in an interview.

**2. Job leasing — implement it yourself, don't lean on a queue library's built-in leasing**
- Lease token, expiration, renewal for long-running jobs
- Only the current lease holder may update progress / complete / fail the job
- *Why keep:* this is what separates "I used BullMQ" from "I understand why BullMQ works." Single highest-value piece in the whole project.

**3. Worker heartbeats + crash recovery**
- Heartbeat loop, a lease-expiry detection process, automatic requeue with backoff or move to dead-letter
- Make the recovery process itself safe to run on multiple instances — a Postgres advisory lock or `SELECT ... FOR UPDATE SKIP LOCKED` is enough; you don't need real leader election
- *Why keep:* this is the actual "fault-tolerant" promise of the project — cutting it guts the whole pitch.

**4. Idempotency, end to end**
- Idempotency keys on submission (dedupe within a window)
- Idempotent, race-safe completion (reject stale/duplicate completions from an old lease holder)
- Be ready to explain **at-least-once delivery vs. exactly-once *appearance*** fluently. The original spec calls this the single most valuable interview topic in the project — it's right.

**5. Retry policy**
- Exponential backoff with jitter, max retry count, dead-letter queue after exhaustion
- Manual redrive from dead-letter (retry / discard)

**6. Priority queues, simplified**
- 3–4 priority levels + simple age-based promotion so low-priority jobs aren't starved forever
- Skip: full weighted fair-scheduling algorithms

**7. Scheduled / delayed jobs, simplified**
- Run-at-timestamp + simple recurring schedules
- Prevent double-dispatch with one lock mechanism (a Postgres advisory lock is enough — no need for real leader election)

**8. Minimal multi-tenant model**
- Project + API key scoping is enough. Skip a fully separate, granular RBAC engine across admin/dev/worker beyond what's needed for the demo to make narrative sense.

**9. A working (not necessarily beautiful) dashboard**
- Queue depth, job status list, failed/dead-lettered jobs, one-click redrive
- It needs to prove the system works live in front of an interviewer, not win a design award.

**10. Deployment + tests**
- Docker Compose, one CI pipeline running tests on push
- Concurrency tests are your best value-per-hour: two workers racing for one lease, duplicate completion rejected, two schedulers not double-firing the same job
- One real, honestly-run load test: normal load + a burst — report actual numbers, not projections

## Explicitly Cut (say so in your README — this is itself a good interview answer)

- Multiple broker support (Kafka *and* RabbitMQ *and* Redis) — pick **one** and justify it
- Worker SDKs in multiple languages — build one (TypeScript or Python) well
- gRPC streaming dispatch — long polling or a single WebSocket channel is enough
- Full OpenTelemetry distributed tracing — structured logs with a correlation ID give equivalent signal for far less setup
- Elaborate 3-scenario load-testing matrix — one honest test beats three fabricated-looking ones
- Everything in "Stretch Features": workflow DAGs, saga orchestration, autoscaling, Kubernetes operator, multi-region, tenant billing, workflow replay
- A dedicated webhook subsystem with its own retry/signing infrastructure — a simple on-completion callback is enough
- Hierarchical (platform + queue + tenant) rate limiting — one token bucket per queue demonstrates the concept fine

## Suggested minimal stack

TypeScript + Express/NestJS · PostgreSQL (source of truth) · Redis (lease/heartbeat bookkeeping, *not* the only store for durable state) · one broker (Redis Streams or RabbitMQ — not both) · React dashboard · Docker Compose.

## Rough build order

1. State machine + DB schema
2. Submission API + idempotency
3. Worker registration + basic dispatch (long polling)
4. Leasing + heartbeats
5. Recovery process (crash detection → requeue / dead-letter)
6. Retry/backoff + dead-letter + redrive
7. Priority + scheduling
8. Dashboard
9. Tests (unit → concurrency → one load test)
10. Docker Compose + README (with cut-features documented) + short demo video
