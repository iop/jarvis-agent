import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ConfigDto, JarvisConfig } from '@jarvis/shared';
import { useConfig } from '../../api/queries';
import { ErrorBlock } from '../../components/ErrorBlock';
import { Loading } from '../../components/Loading';
import { Markdown } from '../../components/Markdown';
import { RelativeTime } from '../../components/RelativeTime';
import { UsageMeter } from '../../components/UsageMeter';
import styles from './Config.module.css';

type ValidConfig = Extract<ConfigDto, { valid: true }>;

const usd = (value: number) => `$${value.toFixed(2)}`;

/** A label over one card; `flush` lets a table run to the card's edges. */
function Section({
  id,
  title,
  flush = false,
  children,
}: {
  id: string;
  title: string;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} className={styles.sectionTitle}>
        {title}
      </h2>
      <div className={flush ? styles.cardFlush : styles.card}>{children}</div>
    </section>
  );
}

/** Label / value rows, hairline-separated. */
function Rows({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className={styles.rows}>
      {items.map(([label, value]) => (
        <div key={label} className={styles.rowItem}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function limitRows(config: JarvisConfig): [string, string, string][] {
  const { limits, watch, models } = config;
  return [
    [
      'maxConcurrentWorkers',
      String(limits.maxConcurrentWorkers),
      'Worker sessions that may run at once',
    ],
    [
      'checkRetries',
      String(limits.checkRetries),
      'Attempts to make the repo checks pass before the task is Blocked',
    ],
    ['ciFixRounds', String(limits.ciFixRounds), 'Rounds of fixing a failing CI run on an open PR'],
    ['reviewRounds', String(limits.reviewRounds), 'Rounds of addressing review comments'],
    ['taskTimeout', `${limits.taskTimeoutMinutes} min`, 'Wall-clock limit for one task'],
    [
      'autoContinueRuns',
      String(limits.autoContinueRuns),
      'Runs started automatically in a row when a worker ends one mid-task (0 = off)',
    ],
    ['maxTurnsPerRun', String(limits.maxTurnsPerRun), 'Agent turns allowed in one run'],
    [
      'maxBudgetUsdPerRun',
      `notional ${usd(limits.maxBudgetUsdPerRun)}`,
      'Notional spend cap for one run',
    ],
    [
      'dailyBudgetTokens',
      limits.dailyBudgetTokens.toLocaleString('en-US'),
      'Tokens per day, all kinds together; new runs wait when it is reached',
    ],
    [
      'maxPrCommentsPerDay',
      String(limits.maxPrCommentsPerDay),
      'Pull-request comments per day, all tasks; posted without asking up to this count',
    ],
    ['maxCommitsPerDay', String(limits.maxCommitsPerDay), 'Commits pushed per day, all tasks'],
    [
      'permissionTimeout',
      `${limits.permissionTimeoutMinutes} min`,
      'How long a permission request waits for you',
    ],
    [
      'stallMinutes',
      `${limits.stallMinutes} min`,
      'Silence after which a session is marked stalled',
    ],
    ['watcherPollInterval', `${watch.pollSeconds} s`, 'How often open PRs are checked'],
    ['model · dispatcher', models.dispatcher, 'Model for the dispatcher'],
    ['model · worker', models.worker, 'Model for workers'],
    ['model · reviewer', models.reviewer, 'Model for the reviewer'],
  ];
}

function ProfileFile({ label, file }: { label: string; file: ValidConfig['profile']['soul'] }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  // The preview is clamped by CSS; the toggle appears only when something is actually cut off.
  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element || expanded) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [file.content, expanded]);

  return (
    <div className={`${styles.block} ${styles.profileFile}`}>
      <h3 className={styles.subTitle}>{label}</h3>
      <p className={styles.muted}>
        <span className={styles.mono}>{file.path}</span>
        {file.modifiedAt ? (
          <>
            {' · modified '}
            <RelativeTime at={file.modifiedAt} />
          </>
        ) : null}
      </p>
      {file.content === null ? (
        <p className={styles.warning}>File not found.</p>
      ) : (
        <>
          <div
            ref={contentRef}
            className={styles.profile}
            tabIndex={0}
            role="region"
            aria-label={`${label} contents`}
            data-expanded={expanded}
            data-clipped={overflows && !expanded}
          >
            <Markdown>{file.content}</Markdown>
          </div>
          {overflows ? (
            <button
              type="button"
              className={styles.profileToggle}
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? 'Show less' : `Show all of ${label}`}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

function StringList({ items, empty }: { items: string[]; empty: string }) {
  return items.length === 0 ? (
    <p className={styles.muted}>{empty}</p>
  ) : (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item} className={styles.mono}>
          {item}
        </li>
      ))}
    </ul>
  );
}

function ValidConfigView({ data }: { data: ValidConfig }) {
  const { config, usage, repository, profile } = data;
  return (
    <>
      <Section id="cfg-usage" title="Usage">
        <UsageMeter usage={usage} />
        <div className={styles.block}>
          <h3 className={styles.subTitle}>By role</h3>
          <Rows
            items={Object.entries(usage.byRole).map(([role, cost]) => [
              role,
              `notional ${usd(cost)}`,
            ])}
          />
        </div>
        <div className={styles.block}>
          <h3 className={styles.subTitle}>By task</h3>
          {usage.byTask.length === 0 ? (
            <p className={styles.muted}>No spend today.</p>
          ) : (
            <Rows
              items={usage.byTask.map((item) => [item.taskId, `notional ${usd(item.costUsd)}`])}
            />
          )}
        </div>
      </Section>

      <Section id="cfg-limits" title="Limits" flush>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Parameter</th>
              <th scope="col">Value</th>
              <th scope="col">Meaning</th>
            </tr>
          </thead>
          <tbody>
            {limitRows(config).map(([name, value, meaning]) => (
              <tr key={name}>
                <th scope="row" className={styles.mono}>
                  {name}
                </th>
                <td>{value}</td>
                <td>{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles.footnote}>
          Config file <span className={styles.mono}>{data.path}</span> · last read{' '}
          <RelativeTime at={data.loadedAt} />. Values change in the file; this page is read-only.
        </p>
      </Section>

      <Section id="cfg-repo" title="Repository">
        <dl className={styles.rows}>
          <div className={styles.rowItem}>
            <dt>Repository</dt>
            <dd className={styles.mono}>{config.repo.path}</dd>
          </div>
          <div className={styles.rowItem}>
            <dt>Base branch</dt>
            <dd className={styles.mono}>{config.repo.baseBranch}</dd>
          </div>
          <div className={styles.rowItem}>
            <dt>Check commands</dt>
            <dd>
              <StringList items={repository.checkCommands} empty="None found in AGENTS.md" />
            </dd>
          </div>
          <div className={styles.rowItem}>
            <dt>Dev command</dt>
            <dd className={styles.mono}>{repository.devCommand ?? 'None found in AGENTS.md'}</dd>
          </div>
        </dl>
        {repository.warning ? (
          <p role="alert" className={styles.warning}>
            {repository.warning}
          </p>
        ) : null}
      </Section>

      <Section id="cfg-profile" title="Profile">
        <ProfileFile label="SOUL.md" file={profile.soul} />
        <ProfileFile label="USER.md" file={profile.user} />
      </Section>

      <Section id="cfg-allow" title="Allowlists">
        <div className={styles.block}>
          <h3 className={styles.subTitle}>GitHub reviewers whose comments are handled</h3>
          <StringList items={config.allowlist.githubReviewers} empty="No reviewers allowed" />
        </div>
        <div className={styles.block}>
          <h3 className={styles.subTitle}>Commands allowed without asking</h3>
          <StringList items={config.allowlist.autoAllowedCommands} empty="No commands allowed" />
        </div>
      </Section>
    </>
  );
}

export function ConfigPage() {
  const { data, error, isPending, refetch } = useConfig();

  if (isPending) return <Loading label="Loading config…" />;
  if (error) {
    return (
      <ErrorBlock error={error} title="Could not load the config" onRetry={() => void refetch()} />
    );
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Config &amp; limits</h1>
      {data.valid ? (
        <ValidConfigView data={data} />
      ) : (
        <section className={styles.section} aria-labelledby="cfg-invalid">
          <h2 id="cfg-invalid" className={styles.sectionTitle}>
            Config is invalid
          </h2>
          <div className={styles.card}>
            <p className={styles.muted}>
              File <span className={styles.mono}>{data.path}</span>
            </p>
            <ul className={styles.errors} aria-label="Config errors">
              {data.errors
                .flatMap((entry) => entry.split('\n'))
                .map((line) => (
                  <li key={line}>{line}</li>
                ))}
            </ul>
            <p role="alert" className={styles.warning}>
              Tasks do not start until the config is fixed.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
