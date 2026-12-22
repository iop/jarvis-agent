import { existsSync, readdirSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

/** Layout of `~/.jarvis` (ADR-0009). Pure path arithmetic; `ensureHome` is the only side effect. */
export interface JarvisHome {
  readonly root: string;
  readonly userFile: string;
  readonly configFile: string;
  readonly envFile: string;
  readonly mcpServersFile: string;
  readonly dispatcherDir: string;
  /** ADR-0025: the owner's own skills and subagents, a second plugin outside the git checkout. */
  readonly ownerPluginDir: string;
  readonly pluginBackupsDir: string;
  /** ADR-0031: third-party plugins the owner installs by hand, one directory each, outside git and the API. */
  readonly vendorPluginsDir: string;
  /** ADR-0032: `pending/` and one directory per thread. */
  readonly attachmentsDir: string;
  worktreeDir(taskId: string): string;
  taskDir(taskId: string): string;
  runDir(runId: string): string;
}

/** Ids become path segments: reject anything that could escape the home. */
function segment(id: string): string {
  if (id === '' || id === '.' || id === '..' || /[\\/\0]/.test(id)) {
    throw new Error(`Invalid path segment: ${JSON.stringify(id)}`);
  }
  return id;
}

export function jarvisHome(root: string): JarvisHome {
  return {
    root,
    userFile: join(root, 'USER.md'),
    configFile: join(root, 'jarvis.config.json'),
    envFile: join(root, '.env'),
    mcpServersFile: join(root, 'mcp', 'servers.json'),
    dispatcherDir: join(root, 'dispatcher'),
    ownerPluginDir: join(root, 'plugin'),
    pluginBackupsDir: join(root, 'plugin-backups'),
    vendorPluginsDir: join(root, 'plugins'),
    attachmentsDir: join(root, 'attachments'),
    worktreeDir: (taskId) => join(root, 'worktrees', segment(taskId)),
    taskDir: (taskId) => join(root, 'tasks', segment(taskId)),
    runDir: (runId) => join(root, 'runs', segment(runId)),
  };
}

/**
 * ADR-0031: the directories in `vendorPluginsDir` that are plugins (have `.claude-plugin/plugin.json`),
 * sorted by name so the load order is stable. A missing directory is no plugins.
 */
export function vendorPluginDirs(vendorPluginsDir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(vendorPluginsDir).sort();
  } catch {
    return [];
  }
  return names
    .map((name) => join(vendorPluginsDir, name))
    .filter((dir) => existsSync(join(dir, '.claude-plugin', 'plugin.json')));
}

/** Creates the home and its fixed subdirectories (idempotent). */
export async function ensureHome(home: JarvisHome): Promise<void> {
  const dirs = [
    home.root,
    join(home.root, 'mcp'),
    home.dispatcherDir,
    join(home.root, 'worktrees'),
    join(home.root, 'tasks'),
    join(home.root, 'runs'),
    home.attachmentsDir,
  ];
  for (const dir of dirs) await mkdir(dir, { recursive: true });
}
