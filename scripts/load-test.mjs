#!/usr/bin/env node
/**
 * ShopEasy Zero-Dependency Load Testing Script
 *
 * Usage:
 *   node scripts/load-test.mjs --url http://localhost:8080/api/products --requests 600 --concurrency 30 --label cluster-3-replicas
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

function parseArgs(argv) {
  const args = {
    url: `http://localhost:${process.env.HTTP_PORT || 8080}/api/products`,
    requests: 600,
    concurrency: 30,
    label: 'shopeasy-load-test'
  };

  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === '--url' && next) {
      args.url = next;
      i += 1;
    } else if (key === '--requests' && next) {
      args.requests = Number(next);
      i += 1;
    } else if (key === '--concurrency' && next) {
      args.concurrency = Number(next);
      i += 1;
    } else if (key === '--label' && next) {
      args.label = next;
      i += 1;
    } else if (key === '--help' || key === '-h') {
      console.log(`
ShopEasy Load Test Runner

Options:
  --url <url>            Target endpoint (default: http://localhost:8080/api/products)
  --requests <number>    Total HTTP requests to execute (default: 600)
  --concurrency <number> Parallel virtual users (default: 30)
  --label <name>         Label for saved JSON report (default: shopeasy-load-test)
`);
      process.exit(0);
    }
  }
  return args;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function run() {
  const config = parseArgs(process.argv);
  console.log('============================================================');
  console.log(` ShopEasy Load Test: ${config.label}`);
  console.log(` Target:      ${config.url}`);
  console.log(` Requests:    ${config.requests}`);
  console.log(` Concurrency: ${config.concurrency}`);
  console.log('============================================================\n');

  let completed = 0;
  let nextIndex = 0;
  let succeeded = 0;
  let failed = 0;
  const latencies = [];
  const statusCodes = {};
  const replicaCounts = {};
  const versions = {};

  const startAll = performance.now();

  async function worker() {
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= config.requests) break;

      const t0 = performance.now();
      try {
        const res = await fetch(config.url, { cache: 'no-store' });
        await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);

        statusCodes[res.status] = (statusCodes[res.status] || 0) + 1;
        const servedBy = res.headers.get('x-served-by') || 'unknown';
        const version = res.headers.get('x-app-version') || 'unknown';
        replicaCounts[servedBy] = (replicaCounts[servedBy] || 0) + 1;
        versions[version] = (versions[version] || 0) + 1;

        if (res.ok) {
          succeeded += 1;
        } else {
          failed += 1;
        }
      } catch {
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        statusCodes.NETWORK_ERROR = (statusCodes.NETWORK_ERROR || 0) + 1;
        failed += 1;
      }

      completed += 1;
      if (completed % Math.max(1, Math.floor(config.requests / 5)) === 0 || completed === config.requests) {
        process.stdout.write(`Progress: ${completed}/${config.requests}\r`);
      }
    }
  }

  const workers = Array.from({ length: config.concurrency }, () => worker());
  await Promise.all(workers);

  const totalDurationSec = (performance.now() - startAll) / 1000;
  latencies.sort((a, b) => a - b);

  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const summary = {
    label: config.label,
    timestamp: new Date().toISOString(),
    url: config.url,
    totalRequests: config.requests,
    concurrency: config.concurrency,
    succeeded,
    failed,
    errorRatePercent: Number(((failed / config.requests) * 100).toFixed(2)),
    durationSeconds: Number(totalDurationSec.toFixed(2)),
    requestsPerSecond: Number((config.requests / totalDurationSec).toFixed(2)),
    latencyMs: {
      min: Number((latencies[0] || 0).toFixed(2)),
      avg: Number((latencies.length ? sum / latencies.length : 0).toFixed(2)),
      p50: Number(percentile(latencies, 50).toFixed(2)),
      p95: Number(percentile(latencies, 95).toFixed(2)),
      p99: Number(percentile(latencies, 99).toFixed(2)),
      max: Number((latencies[latencies.length - 1] || 0).toFixed(2))
    },
    statusCodes,
    replicaDistribution: replicaCounts,
    versions
  };

  console.log('\n\n--- Load Test Results ---');
  console.log(`Total Duration : ${summary.durationSeconds} s`);
  console.log(`Throughput     : ${summary.requestsPerSecond} req/s`);
  console.log(`Success / Fail : ${summary.succeeded} / ${summary.failed} (Error rate: ${summary.errorRatePercent}%)`);
  console.log(`Latency (ms)   : min=${summary.latencyMs.min} | avg=${summary.latencyMs.avg} | p50=${summary.latencyMs.p50} | p95=${summary.latencyMs.p95} | p99=${summary.latencyMs.p99} | max=${summary.latencyMs.max}`);
  console.log('Status Codes   :', JSON.stringify(summary.statusCodes));
  console.log('Replica Split  :', JSON.stringify(summary.replicaDistribution));
  console.log('Image Versions :', JSON.stringify(summary.versions));

  const safeLabel = config.label.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const outPath = path.resolve(process.cwd(), `load-test-results-${safeLabel}.json`);
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
  console.log(`\nSaved JSON report to: ${outPath}`);
}

run().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
