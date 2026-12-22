// Jarvis data reaches Grafana (ADR-0016, local `observability` profile). Nothing here runs the real `claude`.
//
// The chain under test, with the same settings Jarvis uses:
//   buildChildEnv (the env a run's child gets)  ->  child process pushes OTLP  ->  Alloy 127.0.0.1:4318
//   ->  Prometheus / Loki  ->  read back through Grafana's data source proxy.
//
// Needs the stack up first (not started by this test):
//   docker compose --env-file ~/.jarvis/.env --profile observability up -d
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { JarvisConfigSchema } from '@jarvis/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildChildEnv } from '../../src/infrastructure/claude/child-env.js';

const GRAFANA = process.env.JARVIS_GRAFANA_URL ?? 'http://127.0.0.1:3000';
const STACK_HINT =
  'the observability stack is not reachable; start it: docker compose --env-file ~/.jarvis/.env --profile observability up -d';
const child = join(dirname(fileURLToPath(import.meta.url)), 'telemetry-child.mjs');

// The same defaults the engine uses when telemetry is on (shared config schema), not a copy of them.
const telemetryDefaults = JarvisConfigSchema.shape.telemetry.parse({ enabled: true });
const runId = `R-grafana-${Date.now()}`;
const taskId = 'T-grafana';

/** Runs `query` through Grafana's data source proxy (anonymous viewer on loopback, ADR-0016). */
async function grafana<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${GRAFANA}/api/datasources/proxy/uid/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Grafana ${path} answered ${response.status}`);
  return (await response.json()) as T;
}

/** Polls until `check` returns a value, or fails with the last answer after `timeoutMs`. */
async function eventually<T>(check: () => Promise<T | undefined>, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`nothing arrived in Grafana within ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

describe('Jarvis telemetry reaches Grafana (ADR-0016)', () => {
  beforeAll(async () => {
    const health = await fetch(`${GRAFANA}/api/health`).catch(() => undefined);
    if (!health?.ok) throw new Error(`${GRAFANA}: ${STACK_HINT}`);
  });

  it('the child environment points at the local collector, the default endpoint', () => {
    const env = buildChildEnv(
      { PATH: process.env.PATH ?? '/usr/bin', HOME: '/home/o' },
      {
        role: 'worker',
        telemetry: { ...telemetryDefaults, runId, sessionId: 'S-grafana', taskId },
      },
    );
    expect(env['OTEL_EXPORTER_OTLP_ENDPOINT']).toBe('http://127.0.0.1:4318');
    expect(env['OTEL_EXPORTER_OTLP_ENDPOINT']).toBe(telemetryDefaults.otlpEndpoint);
  });

  it('a metric and a log sent by the child with that environment show up in Prometheus and Loki', async () => {
    const env = buildChildEnv(
      { PATH: process.env.PATH ?? '/usr/bin', HOME: '/home/o' },
      {
        role: 'worker',
        telemetry: { ...telemetryDefaults, runId, sessionId: 'S-grafana', taskId },
      },
    );

    const exitCode = await new Promise<number | null>((resolve, reject) => {
      const proc = spawn(process.execPath, [child], { env, stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      proc.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code !== 0) reject(new Error(`telemetry child exited ${code}: ${stderr}`));
        else resolve(code);
      });
    });
    expect(exitCode).toBe(0);

    // Prometheus: the counter, labelled with the run id promoted from the resource attributes.
    const series = await eventually(async () => {
      const body = await grafana<{
        data: { result: { metric: Record<string, string>; value: [number, string] }[] };
      }>('jarvis-prometheus/api/v1/query', {
        query: `claude_code_token_usage_tokens_total{jarvis_run_id="${runId}"}`,
      });
      return body.data.result.length > 0 ? body.data.result : undefined;
    });
    expect(series[0]?.metric['jarvis_role']).toBe('worker');
    expect(series[0]?.metric['jarvis_task_id']).toBe(taskId);
    expect(series[0]?.metric['type']).toBe('input');
    expect(Number(series[0]?.value[1])).toBe(42);

    // Loki: the log record, filtered by the same run id (structured metadata, so a line filter).
    const start = `${(Date.now() - 10 * 60_000) * 1_000_000}`;
    const lines = await eventually(async () => {
      const body = await grafana<{ data: { result: { values: [string, string][] }[] } }>(
        'jarvis-loki/loki/api/v1/query_range',
        {
          query: `{service_name="jarvis-claude"} | jarvis_run_id="${runId}"`,
          start,
          limit: '20',
        },
      );
      const found = body.data.result.flatMap((stream) => stream.values.map(([, line]) => line));
      return found.length > 0 ? found : undefined;
    });
    expect(lines).toContain(`claude_code.api_request run=${runId}`);
  }, 60_000);
});
