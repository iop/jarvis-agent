# Local Grafana observability for the laptop

**Goal:** Jarvis's telemetry is visible on the owner's laptop in Grafana: Claude Code's metrics and
events, and the engine's run lifecycle, are queryable per run and per role, with one dashboard, and a
test proves that the data really arrives.

**Decision:** a local stack in compose profile `observability`, the laptop counterpart of the server
pipeline in ADR-0016. It is a **deviation** from ADR-0016, which names Grafana Cloud as the destination.
Until an ADR amendment records the local stack, it is a laptop variant only (see "Open items").

**Branch:** `feat/grafana`, from `main`. Commits `b143fb1` (stack) and `57962fb` (test).

## Scope

In:

- Four services in compose profile `observability`: Grafana Alloy, Prometheus, Loki, Grafana.
- Claude Code's OTLP and the engine's log file routed to them, loopback only.
- Provisioned data sources and the existing dashboard `deploy/grafana/jarvis-overview.json`.
- An integration test that checks the chain from the child environment to Grafana.

Out (not done here):

- Grafana Cloud and the server pipeline (`deploy/alloy/`, ADR-0016 unchanged).
- Removing account attributes from telemetry (see "Open items").
- Verifying every dashboard panel against real data.
- Alerting, retention settings, a Grafana backup.

## Global constraints

- No secret in a committed file (ADR-0015). Grafana's admin password lives in `~/.jarvis/.env`, with
  `GRAFANA_ADMIN_PASSWORD` set there and only a commented placeholder in `.env.example`.
- Every port binds `127.0.0.1`. Anonymous viewers are allowed only on loopback, so the test can read
  through Grafana without a secret.
- The engine's config keeps `telemetry.enabled: false` in `jarvis.config.example.json`. The laptop's
  own `~/.jarvis/jarvis.config.json` is switched on locally and is not committed.
- No new npm dependency. Images are pinned to exact versions.

## Architecture

```mermaid
flowchart LR
    subgraph Host["Laptop (loopback only)"]
        Engine["Jarvis engine<br/>(cli/start.sh, :4310)"]
        Claude["claude child process<br/>(OTEL_* from buildChildEnv)"]
        LogFile["~/.jarvis/logs/engine.log"]
    end

    subgraph Stack["Compose profile observability"]
        Alloy["Alloy v1.23.0<br/>127.0.0.1:4318"]
        Prom["Prometheus v3.17.0<br/>:9090 (OTLP receiver)"]
        Loki["Loki 3.7.11<br/>:3100"]
        Grafana["Grafana 13.4.1<br/>127.0.0.1:3000"]
    end

    Engine -->|spawns| Claude
    Claude -->|OTLP/HTTP metrics and logs| Alloy
    LogFile -->|tailed| Alloy
    Alloy -->|metrics, after deltatocumulative| Prom
    Alloy -->|logs| Loki
    Grafana -->|PromQL| Prom
    Grafana -->|LogQL| Loki
```

| Service | Image (pinned) | Role | Host port |
| --- | --- | --- | --- |
| `alloy` | `grafana/alloy:v1.23.0` | Receives OTLP, converts deltas, forwards; tails the engine log | 4318 |
| `prometheus` | `prom/prometheus:v3.17.0` | Metrics, OTLP receiver on, `jarvis.*` attributes promoted to labels | 9090 |
| `loki` | `grafana/loki:3.7.11` | Logs, structured metadata for run ids | 3100 |
| `grafana` | `grafana/grafana:13.4.1` | Dashboard and data sources, provisioned from the repository | 3000 |

The engine itself is unchanged: `child-env.ts` already sets the `OTEL_*` variables when telemetry is on.

### How one run reaches Grafana

```mermaid
sequenceDiagram
    participant E as Engine
    participant C as claude (child)
    participant A as Alloy :4318
    participant P as Prometheus
    participant L as Loki
    participant G as Grafana

    E->>C: spawn with OTEL_* env (run id, role, task id)
    C->>A: POST /v1/metrics (delta counters)
    A->>A: deltatocumulative, then batch
    A->>P: OTLP metrics (cumulative)
    C->>A: POST /v1/logs (api_request, user_prompt, ...)
    A->>L: OTLP logs
    E->>E: writes run.started / run.finished to engine.log
    A->>L: tails engine.log, labels level and event
    G->>P: query jarvis_run_id="R-…"
    G->>L: query service_name="jarvis-claude" | jarvis_run_id="R-…"
```

## Files

| Path | Purpose |
| --- | --- |
| `compose.yaml` | Four services in profile `observability`, four named volumes |
| `deploy/observability/alloy/config.alloy` | Pipeline: OTLP in, delta-to-cumulative, batch, exporters; engine log to Loki |
| `deploy/observability/prometheus/prometheus.yml` | OTLP promotion of `service.name`, `jarvis.role`, `jarvis.run_id`, `jarvis.task_id`, `jarvis.session_id` |
| `deploy/observability/loki/loki.yaml` | Single-node filesystem storage, structured metadata allowed |
| `deploy/observability/grafana/provisioning/` | Data sources `jarvis-prometheus`, `jarvis-loki`; dashboard provider |
| `deploy/observability/prepare-dashboard.sh` | Writes the dashboard with fixed data source uids into a git-ignored folder |
| `deploy/observability/README.md` | Run guide, verified results, findings |
| `engine/test/observability/telemetry-to-grafana.int.test.ts` | The integration test |
| `engine/test/observability/telemetry-child.mjs` | Stand-in child that pushes one counter and one log over OTLP |
| `.env.example`, `.gitignore`, `engine/AGENTS.md`, `STATUS.md` | Variable placeholder, generated-folder ignore, test rule, status line |

## Decisions and why

1. **Alloy in the middle, not direct export.** Claude Code appends `/v1/metrics` and `/v1/logs` to the
   endpoint. Pointing it at Prometheus directly would break logs and split the pipeline. Alloy keeps one
   endpoint, the same as on the server (ADR-0016).
2. **Delta counters converted in Alloy.** Claude Code sends delta sums. Prometheus's OTLP receiver rejects
   them with `invalid temporality and type combination`. `otelcol.processor.deltatocumulative` fixes it.
   The component is experimental in Alloy 1.23, so the command carries `--stability.level=experimental`.
3. **Run id as a Prometheus label.** Resource attributes stay in `target_info` by default. Promotion makes
   `jarvis_run_id` a label, so one run can be queried across metrics.
4. **Run id as Loki structured metadata.** Loki keeps `jarvis_run_id` out of stream labels. Queries use
   `{service_name="jarvis-claude"} | jarvis_run_id="…"`.
5. **Engine log from a file.** `cli/start.sh` runs the engine outside journald, so Alloy tails
   `~/.jarvis/logs/engine.log` instead of reading a systemd unit.
6. **The dashboard file is generated.** Import placeholders `${DS_PROM}` and `${DS_LOKI}` are not filled in
   by provisioning. `prepare-dashboard.sh` replaces them with the fixed uids; the output is git-ignored.
7. **Port 9090 in the earlier config was wrong.** The local config first pointed at Prometheus's OTLP path.
   Claude Code would have appended its own paths to it. The endpoint is Alloy at `http://127.0.0.1:4318`.

## Installation and start

Prerequisites: Docker (the user is in the `docker` group), a logged-in `claude`, `~/.jarvis/.env` present.

```sh
# 1. Admin password for Grafana, in ~/.jarvis/.env (not in any committed file)
echo "GRAFANA_ADMIN_PASSWORD=$(openssl rand -base64 24 | tr -d '/+=' | head -c 24)" >> ~/.jarvis/.env

# 2. Dashboard for provisioning (once, and after each change to deploy/grafana/jarvis-overview.json)
deploy/observability/prepare-dashboard.sh

# 3. Telemetry on in the local config
#    ~/.jarvis/jarvis.config.json:
#    "telemetry": { "enabled": true, "otlpEndpoint": "http://127.0.0.1:4318", "protocol": "http/protobuf" }

# 4. Start the stack
docker compose --env-file ~/.jarvis/.env --profile observability up -d

# 5. Restart the engine if it was already running, so it reads the telemetry setting
```

Stop: `docker compose --env-file ~/.jarvis/.env --profile observability stop`. Data stays in the
`alloy-data`, `prometheus-data`, `loki-data` and `grafana-data` volumes.

Ports and URLs:

| URL | Use |
| --- | --- |
| http://127.0.0.1:3000 | Grafana, dashboard **Jarvis overview** (anonymous viewer; admin with the password above) |
| http://127.0.0.1:9090 | Prometheus UI |
| http://127.0.0.1:3100 | Loki API |
| http://127.0.0.1:4318 | Alloy OTLP input (`GET` returns 405; that is expected) |

## Verification

Checked on 2026-12-22 with Claude Code 2.1.355 and the pinned images:

- **Configs:** `alloy validate --stability.level=experimental`, `promtool check config`, and
  `loki -verify-config` all pass.
- **Smoke:** a hand-made OTLP metric and log sent to `:4318` came back through Grafana's data source proxy
  in both Prometheus and Loki.
- **Real `claude` run** (haiku, with the variables Jarvis sets): after the delta fix,
  `claude_code_token_usage_tokens_total`, `claude_code_cost_usage_USD_total`,
  `claude_code_session_count_total` and `claude_code_active_time_seconds_total` carry `jarvis_run_id`.
  Its events (`api_request`, `user_prompt`, `assistant_response`, `mcp_server_connection`) are in Loki.
- **Real dispatcher run** started from the chat: its metrics carry `jarvis_role="dispatcher"` and its run
  id, and the engine's `run.started` and `run.finished` lines are in Loki.
- **Data sources:** both report OK from Grafana; the dashboard is provisioned.
- **Integration test:** passes with the stack up. With Alloy stopped it fails (the child exits non-zero).
  With Grafana unreachable it fails at once and prints the start command.

## Test

`engine/test/observability/telemetry-to-grafana.int.test.ts`:

1. Builds the child environment with the engine's `buildChildEnv` and the schema's default telemetry settings.
2. Runs `telemetry-child.mjs` with that environment. The child pushes a delta counter named
   `claude_code.token.usage` and a log record over OTLP.
3. Polls Prometheus and Loki through Grafana's data source proxy for up to 30 seconds.
4. Asserts the labels (`jarvis_role`, `jarvis_task_id`), the value (42), and the log line.

Run it:

```sh
pnpm --filter @jarvis/engine exec vitest run --project int test/observability
```

It is part of `test:int`, so it also needs the stack when the whole integration suite runs.

```mermaid
flowchart TD
    A["buildChildEnv(source, role, telemetry defaults)"] --> B["spawn telemetry-child.mjs with that env"]
    B --> C{"child exits 0?"}
    C -- no --> F1["FAIL: Alloy not reachable"]
    C -- yes --> D["poll Prometheus via Grafana proxy (30 s)"]
    D --> E{"series with jarvis_run_id found?"}
    E -- no --> F2["FAIL: nothing arrived in Grafana"]
    E -- yes --> G["poll Loki via Grafana proxy (30 s)"]
    G --> H{"line with run id found?"}
    H -- no --> F2
    H -- yes --> OK["PASS: labels, value 42 and log line checked"]
```

## Findings

- Claude Code's counters are deltas. Without the conversion in Alloy, Prometheus accepts none of them.
- Loki's `/ready` may answer 503 for a while after the ring changes ("Ingester not ready: waiting for 15s
  after being ready"). The data source and queries still work.
- Claude Code's event attributes include `user_email`, `organization_id`, `user_account_uuid` and
  `user_id`. Locally they stay in Loki. This matters only when data leaves the machine.

## Open items

- **ADR amendment.** ADR-0016 names Grafana Cloud. A local Prometheus, Loki and Grafana is a second
  destination that no ADR records. AGENTS.md requires an ADR proposal before a new framework.
- **Account attributes.** Before any export off the machine (including the server's Grafana Cloud),
  Alloy must drop `user_email`, `organization_id`, `user_account_uuid` and `user_id`. Not implemented.
- **Dashboard.** The first panel still reads "UNVERIFIED until Gate 3". Panel queries against real data
  have not been checked one by one. `stopReason` is not logged yet, so its panel stays empty.
- **Experimental component.** `deltatocumulative` is experimental in Alloy 1.23. Check it on each upgrade.
- **Pre-existing test failures on `main`.** Three `full-flow` integration tests and one `web` test fail on
  `main` as well. They are not caused by this work and are not fixed here.
- **Push.** The branch is pushed to `origin/feat/grafana`. The pull request is not opened.
