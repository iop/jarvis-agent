
#!/usr/bin/env bash

# Jarvis Startup Manager v2
set -u

ROOT="$(cd "$(dirname "$0")" && pwd)"
RUN="$HOME/.jarvis/run"
LOG="$HOME/.jarvis/logs"

mkdir -p "$RUN" "$LOG"
cd "$ROOT" || exit 1

ENGINE_URL="http://127.0.0.1:4310/api/health"
WEB_URL="http://127.0.0.1:5180/"

PG="NOT CHECKED"
ENGINE="NOT CHECKED"
WEB="NOT CHECKED"

echo ""
echo "================================"
echo "       JARVIS STARTUP MANAGER"
echo "================================"
echo "Checking services:"
echo "  1. PostgreSQL"
echo "  2. Engine"
echo "  3. Web UI"
echo ""

http_ok() {
    curl -fsS --connect-timeout 1 --max-time 3 "$1" >/dev/null 2>&1
}

port_pid() {
    ss -ltnp "sport = :$1" 2>/dev/null |
        grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2
}

# Stop only a process group created and recorded by this script.
stop_owned() {
    local file="$1"
    local pid

    [[ -f "$file" ]] || return 0
    read -r pid < "$file" || return 0

    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then
        kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
        sleep 2
        kill -KILL -- "-$pid" 2>/dev/null || true
    fi

    rm -f "$file"
}

start_owned() {
    local name="$1"
    local pidfile="$2"
    local logfile="$3"
    shift 3

    setsid bash -c "$*" </dev/null >>"$logfile" 2>&1 &
    echo "$!" > "$pidfile"
}

# 1. PostgreSQL
echo "[1/3] PostgreSQL"

if docker compose --env-file "$HOME/.jarvis/.env" ps --status running -q postgres 2>/dev/null |
   grep -q . &&
   [[ "$(docker compose --env-file "$HOME/.jarvis/.env" ps -q postgres |
      xargs -r docker inspect -f '{{.State.Health.Status}}' 2>/dev/null)" == "healthy" ]]; then
    PG="ALREADY RUNNING"
else
    echo "Starting PostgreSQL..."
    if docker compose --env-file "$HOME/.jarvis/.env" up -d --wait --wait-timeout 40 postgres >/dev/null 2>&1; then
        PG="RUNNING"
    else
        PG="FAILED"
    fi
fi

echo "  $PG"
echo ""

# 2. Engine
echo "[2/3] Engine"

if http_ok "$ENGINE_URL"; then
    ENGINE="ALREADY RUNNING"
elif [[ "$PG" == "FAILED" ]]; then
    ENGINE="SKIPPED"
else
    # Recover only our own previously tracked process.
    stop_owned "$RUN/engine.pid"

    ENGINE_PID="$(port_pid 4310)"

    if [[ -n "$ENGINE_PID" ]]; then
        ENGINE="FAILED - PORT 4310 BUSY (PID $ENGINE_PID)"
    else
        echo "Starting Engine..."
        start_owned engine "$RUN/engine.pid" "$LOG/engine.log" \
          "cd '$ROOT' && unset DATABASE_URL && exec pnpm --filter @jarvis/engine dev"

        for i in {1..20}; do
            if http_ok "$ENGINE_URL"; then
                ENGINE="RUNNING"
                break
            fi
            sleep 2
        done

        [[ "$ENGINE" == "NOT CHECKED" ]] && ENGINE="FAILED"
    fi
fi

echo "  $ENGINE"
echo ""

# 3. Web UI
echo "[3/3] Web UI"

if http_ok "$WEB_URL"; then
    WEB="ALREADY RUNNING"
else
    stop_owned "$RUN/web.pid"

    WEB_PID="$(port_pid 5180)"

    if [[ -n "$WEB_PID" ]]; then
        WEB="FAILED - PORT 5180 BUSY (PID $WEB_PID)"
    else
        echo "Starting Web UI..."
        start_owned web "$RUN/web.pid" "$LOG/web.log" \
          "cd '$ROOT' && exec pnpm --filter @jarvis/web dev"

        for i in {1..20}; do
            if http_ok "$WEB_URL"; then
                WEB="RUNNING"
                break
            fi
            sleep 2
        done

        [[ "$WEB" == "NOT CHECKED" ]] && WEB="FAILED"
    fi
fi

echo "  $WEB"
echo ""

# Final report
echo "================================"
echo "          STARTUP REPORT"
echo "================================"
printf "%-14s %s\n" "PostgreSQL" "$PG"
printf "%-14s %s\n" "Engine" "$ENGINE"
printf "%-14s %s\n" "Web UI" "$WEB"
echo "--------------------------------"

if [[ "$PG" != "FAILED" && "$ENGINE" != FAILED* && "$ENGINE" != "SKIPPED" && "$WEB" != FAILED* ]]; then
    echo "RESULT: ALL SERVICES RUNNING"
    echo "Web: http://127.0.0.1:5180"
    echo "API: http://127.0.0.1:4310"
else
    echo "RESULT: CHECK REQUIRED"
    echo "Engine log: $LOG/engine.log"
    echo "Web log:    $LOG/web.log"
    echo ""
    echo "Diagnostics:"
    [[ "$PG" == "FAILED" ]] && echo "  PostgreSQL: docker compose --env-file ~/.jarvis/.env up -d postgres"
    [[ "$ENGINE" == FAILED* ]] && echo "  Engine: tail -n 40 $LOG/engine.log"
    [[ "$WEB" == FAILED* ]] && echo "  Web UI: tail -n 40 $LOG/web.log"
    [[ "$ENGINE" == "SKIPPED" ]] && echo "  Engine skipped because PostgreSQL failed."
fi

echo "================================"
