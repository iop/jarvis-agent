# Local observability: Grafana, Prometheus, Loki, Alloy

The laptop variant of ADR-0016's observability. The server runs the same pipeline with Grafana Cloud
(`deploy/alloy/README.md`). Here everything runs in compose profile `observability`, on loopback only.

```
Claude Code (child of a run) --OTLP/HTTP--> Alloy 127.0.0.1:4318 --metrics--> Prometheus (OTLP, :9090)
                                                                  \--logs----> Loki (OTLP, :3100)
~/.jarvis/logs/engine.log  ------------------- tailed by Alloy ---------------> Loki
                                                    Grafana 127.0.0.1:3000 reads Prometheus and Loki
```

| Port (127.0.0.1) | Service                                               |
| ---------------- | ----------------------------------------------------- |
| 4318             | Alloy, OTLP in (Claude Code)                          |
| 9090             | Prometheus                                            |
| 3100             | Loki                                                  |
| 3000             | Grafana (anonymous viewer, admin in `~/.jarvis/.env`) |

## Run it

```sh
# once, and after each change to deploy/grafana/jarvis-overview.json
deploy/observability/prepare-dashboard.sh

# GRAFANA_ADMIN_PASSWORD in ~/.jarvis/.env (ADR-0015); compose refuses to start without it
docker compose --env-file ~/.jarvis/.env --profile observability up -d

# the engine must send telemetry: ~/.jarvis/jarvis.config.json
#   "telemetry": { "enabled": true, "otlpEndpoint": "http://127.0.0.1:4318", "protocol": "http/protobuf" }
```

Open http://127.0.0.1:3000 → Dashboards → **Jarvis overview**. The first panel says the dashboard is
still unverified: the panels that read Claude Code's metrics are checked below, the others are not.

Stop with `docker compose --profile observability stop`. Data stays in the `prometheus-data`, `loki-data`
and `grafana-data` volumes.

## What is verified (2026-12-22, CLI 2.1.355, Alloy v1.23.0, Prometheus 3.17.0, Loki 3.7.11, Grafana 13.4.1)

- A real `claude --model haiku` call with the variables Jarvis sets: `claude_code_token_usage_tokens_total`,
  `claude_code_cost_usage_USD_total`, `claude_code_session_count_total`, `claude_code_active_time_seconds_total`
  arrive in Prometheus with `jarvis_run_id`; the events (`api_request`, `user_prompt`, ...) arrive in Loki.
- A real dispatcher run started from the chat: its metrics carry `jarvis_role="dispatcher"` and its run id, and
  the engine's `run.started` / `run.finished` lines are in Loki.
- The automated check `engine/test/observability/telemetry-to-grafana.int.test.ts` (below).

Not verified yet: the dashboard's individual panels (PromQL and LogQL against real data), the
`stopReason` panel (not logged yet), and the heartbeat panel.

## Findings that shaped the config

- **Temporality.** Claude Code sends its counters as deltas. Prometheus rejects them with
  `invalid temporality and type combination`, so `alloy/config.alloy` converts them with
  `otelcol.processor.deltatocumulative`. That component is experimental in Alloy 1.23, hence
  `--stability.level=experimental` in `compose.yaml`.
- **Run id as a label.** Prometheus keeps resource attributes only in `target_info` unless told otherwise.
  `prometheus/prometheus.yml` promotes `jarvis.run_id` and the other `jarvis.*` attributes to labels.
- **Loki labels.** `jarvis_run_id` is structured metadata in Loki, not a stream label. Select the service
  with `{service_name="jarvis-claude"}` and the run with `| jarvis_run_id="…"`.
- **Telemetry endpoint.** Claude Code appends `/v1/metrics` and `/v1/logs` to the endpoint, so the endpoint is
  the Alloy base URL (`http://127.0.0.1:4318`), not a Prometheus path.

## Personal data in the telemetry

Claude Code attaches account attributes to every event: `user_email`, `organization_id`, `user_account_uuid`,
`user_id`. On this laptop they stay in the local Loki. On the server, the same events would go to Grafana Cloud,
so an Alloy step must drop them before that export (not done yet; decide it with ADR-0016). Prompt text is not
sent: `OTEL_LOG_USER_PROMPTS=0` is set for every child.

## The test

`engine/test/observability/telemetry-to-grafana.int.test.ts` builds the child environment with the engine's
own `buildChildEnv` and the schema's default telemetry settings. A child process (`telemetry-child.mjs`, a
stand-in for `claude`) pushes a delta counter and a log record over OTLP. The test then reads both back through
Grafana's data source proxy and fails if they do not arrive within 30 seconds.

It needs the stack running; it does not start it. Without the stack it fails at once with the command to run.
Run it with `pnpm --filter @jarvis/engine exec vitest run --project int test/observability`, or with all the
integration tests (`pnpm --filter @jarvis/engine test:int`).

## Status against ADR-0016

This is a laptop variant: ADR-0016 names Grafana Cloud for both logs and metrics. Running Prometheus, Loki and
Grafana locally is a second destination that the ADR does not record yet. It should be recorded in an ADR
amendment before it is relied on (AGENTS.md: propose an ADR first).
