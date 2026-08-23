/**
 * FluxQueue Verification Script — Test 7: Retry/Dead-letter behavior
 * Submit a job that always fails, observe the backoff delays and dead-lettering.
 */
const http = require('http');

const API = 'http://localhost:3000';

function httpPost(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const url = new URL(path, API);
    const req = http.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
    }, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(chunks || '{}') }); }
        catch { resolve({ status: res.statusCode, body: chunks }); }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function httpGet(path) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API);
    http.get(url, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(chunks || '{}') }); }
        catch { resolve({ status: res.statusCode, body: chunks }); }
      });
    }).on('error', reject);
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  console.log(`\n=== FluxQueue Retry & Dead-letter Test ===\n`);

  // Submit a job with maxRetries=3
  const submitRes = await httpPost('/jobs', {
    tenantId: 'test-tenant',
    queueId: 'retry-queue',
    payload: { willFail: true },
    // maxRetries defaults to 3
  });
  const jobId = submitRes.body.id;
  console.log(`[Submit] Job created: ${jobId}`);

  const delays = [];

  for (let attempt = 0; attempt <= 3; attempt++) {
    // Wait for the job to become QUEUED (retry scheduling re-queues it)
    let leaseResult = null;
    let waited = 0;
    const maxWait = attempt === 0 ? 2000 : 120000; // First attempt available immediately, later ones need backoff
    while (waited < maxWait) {
      leaseResult = await httpPost('/jobs/lease', { queueId: 'retry-queue', workerId: `fail-worker` });
      if (leaseResult.status !== 204 && leaseResult.body?.job?.id === jobId) break;
      leaseResult = null;
      await sleep(500);
      waited += 500;
    }

    if (!leaseResult) {
      console.log(`  [Attempt ${attempt}] Could not lease job after ${waited}ms wait`);
      // Check current state
      const allJobs = await httpGet(`/admin/jobs?state=DEAD_LETTERED`);
      const dead = allJobs.body.find(j => j.id === jobId);
      if (dead) {
        console.log(`  Job is now DEAD_LETTERED (expected after max retries)`);
      }
      break;
    }

    const leaseTime = new Date();
    const { leaseToken } = leaseResult.body;
    console.log(`  [Attempt ${attempt}] Leased at ${leaseTime.toISOString()}, failing...`);

    // Fail the job
    await httpPost(`/jobs/${jobId}/resolve`, {
      leaseToken,
      success: false,
      error: `Intentional failure #${attempt}`
    });

    const failTime = new Date();
    delays.push({ attempt, leasedAt: leaseTime, failedAt: failTime });

    // The backoff formula is: 2^retriesCount * 10s
    // After attempt 0 fail: retriesCount becomes 1, backoff = 2^0 * 10 = 10s
    // After attempt 1 fail: retriesCount becomes 2, backoff = 2^1 * 10 = 20s
    // After attempt 2 fail: retriesCount becomes 3, backoff = 2^2 * 10 = 40s
    // After attempt 3 fail: retriesCount becomes 4 >= maxRetries(3), DEAD_LETTERED
    const expectedBackoff = Math.pow(2, attempt) * 10;
    console.log(`    Expected backoff before next retry: ${expectedBackoff}s`);
  }

  // Final state check
  await sleep(2000);
  const allJobs = await httpGet(`/admin/jobs?limit=100`);
  const finalJob = allJobs.body.find(j => j.id === jobId);
  console.log(`\n[Final State]`);
  console.log(`  Job ID: ${jobId}`);
  console.log(`  State: ${finalJob?.state}`);
  console.log(`  Retries Count: ${finalJob?.retriesCount}`);
  console.log(`  Error: ${finalJob?.error}`);

  console.log(`\n[Delay Sequence]`);
  for (let i = 0; i < delays.length; i++) {
    const d = delays[i];
    if (i > 0) {
      const gap = (d.leasedAt - delays[i-1].failedAt) / 1000;
      const expected = Math.pow(2, i - 1) * 10;
      console.log(`  Gap between attempt ${i-1} fail → attempt ${i} lease: ${gap.toFixed(1)}s (expected ~${expected}s)`);
    }
    console.log(`  Attempt ${d.attempt}: leased=${d.leasedAt.toISOString()}, failed=${d.failedAt.toISOString()}`);
  }

  if (finalJob?.state === 'DEAD_LETTERED') {
    console.log(`\n✅ PASS: Job correctly dead-lettered after exhausting retries.`);
  } else {
    console.log(`\n❌ FAIL: Job in unexpected state: ${finalJob?.state}`);
  }
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
