-- Until now a run stored the CLI's per-model usage as reported, which on a resumed session is the
-- whole session's total so far. Each run keeps only its own share from now on (ownModelUsage); this
-- turns the stored history into the same shape: a run's figures minus those of the previous run of
-- its session that recorded any, per model and field, never below zero.
WITH ordered AS (
  SELECT
    id,
    model_usage,
    lag(model_usage) OVER (PARTITION BY session_id ORDER BY ord) AS previous
  FROM runs
  WHERE model_usage <> '{}'::jsonb
),
own AS (
  SELECT
    o.id,
    coalesce(
      jsonb_object_agg(
        m.key,
        jsonb_build_object(
          'input', greatest(0, (m.value->>'input')::numeric - coalesce((o.previous->m.key->>'input')::numeric, 0)),
          'output', greatest(0, (m.value->>'output')::numeric - coalesce((o.previous->m.key->>'output')::numeric, 0)),
          'cacheRead', greatest(0, (m.value->>'cacheRead')::numeric - coalesce((o.previous->m.key->>'cacheRead')::numeric, 0)),
          'cacheWrite', greatest(0, (m.value->>'cacheWrite')::numeric - coalesce((o.previous->m.key->>'cacheWrite')::numeric, 0)),
          'costUsd', greatest(0, (m.value->>'costUsd')::numeric - coalesce((o.previous->m.key->>'costUsd')::numeric, 0))
        )
      ) FILTER (
        WHERE (m.value->>'input')::numeric > coalesce((o.previous->m.key->>'input')::numeric, 0)
           OR (m.value->>'output')::numeric > coalesce((o.previous->m.key->>'output')::numeric, 0)
           OR (m.value->>'cacheRead')::numeric > coalesce((o.previous->m.key->>'cacheRead')::numeric, 0)
           OR (m.value->>'cacheWrite')::numeric > coalesce((o.previous->m.key->>'cacheWrite')::numeric, 0)
           OR (m.value->>'costUsd')::numeric > coalesce((o.previous->m.key->>'costUsd')::numeric, 0)
      ),
      '{}'::jsonb
    ) AS usage
  FROM ordered o
  CROSS JOIN LATERAL jsonb_each(o.model_usage) AS m(key, value)
  WHERE o.previous IS NOT NULL
  GROUP BY o.id
)
UPDATE runs SET model_usage = own.usage FROM own WHERE runs.id = own.id;
