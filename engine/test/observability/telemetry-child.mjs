#!/usr/bin/env node
// Stand-in for a `claude` child in the observability test (ADR-0011: the real CLI never runs in tests).
// It does what Claude Code does with the OTEL_* variables Jarvis sets: it reads the endpoint and the
// resource attributes from its environment, then pushes one counter (named like Claude Code's
// `claude_code.token.usage`, delta temporality as the CLI sends it) and one log record over OTLP/HTTP JSON.
// Plain Node, no dependencies.

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
if (!endpoint) throw new Error('OTEL_EXPORTER_OTLP_ENDPOINT is not set');
if (process.env.OTEL_EXPORTER_OTLP_PROTOCOL !== 'http/protobuf') {
  throw new Error(`unexpected protocol: ${process.env.OTEL_EXPORTER_OTLP_PROTOCOL}`);
}

const resource = (process.env.OTEL_RESOURCE_ATTRIBUTES ?? '')
  .split(',')
  .filter(Boolean)
  .map((pair) => {
    const at = pair.indexOf('=');
    return { key: pair.slice(0, at), value: { stringValue: pair.slice(at + 1) } };
  });

const nowNs = `${BigInt(Date.now()) * 1000000n}`;
const runId = resource.find((a) => a.key === 'jarvis.run_id')?.value.stringValue ?? 'unknown';

async function post(path, body) {
  const response = await fetch(`${endpoint}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
}

await post('/v1/metrics', {
  resourceMetrics: [
    {
      resource: { attributes: resource },
      scopeMetrics: [
        {
          scope: { name: 'com.anthropic.claude_code' },
          metrics: [
            {
              name: 'claude_code.token.usage',
              unit: 'tokens',
              sum: {
                aggregationTemporality: 1, // DELTA, as Claude Code sends it
                isMonotonic: true,
                dataPoints: [
                  {
                    asInt: '42',
                    timeUnixNano: nowNs,
                    attributes: [{ key: 'type', value: { stringValue: 'input' } }],
                  },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
});

await post('/v1/logs', {
  resourceLogs: [
    {
      resource: { attributes: resource },
      scopeLogs: [
        {
          scope: { name: 'com.anthropic.claude_code.events' },
          logRecords: [
            {
              timeUnixNano: nowNs,
              body: { stringValue: `claude_code.api_request run=${runId}` },
              attributes: [{ key: 'event_name', value: { stringValue: 'api_request' } }],
            },
          ],
        },
      ],
    },
  ],
});
