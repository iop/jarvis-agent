import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

// Graphite redesign acceptance (docs/specs/web-ui-graphite.md): axe in both themes, screenshots at three
// widths, reduced motion, and the GR-2, GR-3, GR-5 and GR-15 behaviours. Runs after 01..05, so T-1 and its
// thread exist; the `Settled` group needs a task in a terminal stage, which the specs seed through the
// public API (a second thread whose task is cancelled).

const BASE_URL = 'http://127.0.0.1:5180';
const THEME_KEY = 'jarvis.theme';
const PANEL_KEY = 'jarvis.taskPanel';
const SETTLED_KEY = 'jarvis.sidebar.settledCollapsed';

type Theme = 'dark' | 'light';
const THEMES: Theme[] = ['dark', 'light'];

interface ThreadRow {
  id: string;
  taskId: string | null;
  stage: string | null;
}

async function listThreads(api: APIRequestContext): Promise<ThreadRow[]> {
  const response = await api.get('/api/threads');
  expect(response.ok()).toBe(true);
  return (await response.json()) as ThreadRow[];
}

async function threadOfTask(api: APIRequestContext, taskId: string): Promise<string> {
  const row = (await listThreads(api)).find((thread) => thread.taskId === taskId);
  if (!row) throw new Error(`no thread for ${taskId}; spec 01 must run first`);
  return row.id;
}

/** Makes sure one thread has a cancelled task, so the sidebar shows a `Settled` group. */
async function seedSettledThread(): Promise<void> {
  const api = await playwrightRequest.newContext({
    baseURL: BASE_URL,
    // The engine refuses a mutating owner request without it (ADR-0028), as the web client sends it.
    extraHTTPHeaders: { 'X-Jarvis-Owner': '1' },
  });
  try {
    const isSettled = (thread: ThreadRow) => thread.stage === 'Cancelled';
    if ((await listThreads(api)).some(isSettled)) return;
    const created = await api.post('/api/threads', { data: { text: 'Add a Contact page' } });
    expect(created.ok()).toBe(true);
    const { id } = (await created.json()) as { id: string };
    let taskId: string | null = null;
    await expect
      .poll(async () => {
        taskId = (await listThreads(api)).find((thread) => thread.id === id)?.taskId ?? null;
        return taskId;
      })
      .not.toBeNull();
    const cancelled = await api.post(`/api/tasks/${taskId}/cancel`);
    expect(cancelled.ok()).toBe(true);
    await expect.poll(async () => (await listThreads(api)).some(isSettled)).toBe(true);
  } finally {
    await api.dispose();
  }
}

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(' ')) }));
}

function presetStorage(page: Page, entries: Record<string, string>) {
  return page.addInitScript((values: Record<string, string>) => {
    for (const [key, value] of Object.entries(values)) window.localStorage.setItem(key, value);
  }, entries);
}

interface Screen {
  name: string;
  /** The URL, given the thread of T-1. */
  path: (threadId: string) => string;
  storage: Record<string, string>;
  ready: (page: Page) => Promise<void>;
}

const chatReady = async (page: Page) => {
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible();
};

const SCREENS: Screen[] = [
  {
    name: 'Chat with a task, panel closed',
    path: (id) => `/chat/${id}`,
    storage: { [PANEL_KEY]: '0' },
    ready: chatReady,
  },
  {
    name: 'Chat with a task, panel open',
    path: (id) => `/chat/${id}`,
    storage: { [PANEL_KEY]: '1' },
    ready: async (page) => {
      await chatReady(page);
      await expect(page.getByRole('heading', { name: 'Runs' })).toBeVisible();
    },
  },
  {
    name: 'Overview',
    path: () => '/overview',
    storage: {},
    ready: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    },
  },
  {
    name: 'Task detail',
    path: () => '/tasks/T-1',
    storage: {},
    ready: async (page) => {
      await expect(page.getByRole('tablist', { name: 'Artifacts' })).toBeVisible();
    },
  },
];

test.describe('Graphite', () => {
  let threadId = '';

  test.beforeAll(async () => {
    await seedSettledThread();
    const api = await playwrightRequest.newContext({
      baseURL: BASE_URL,
      // The engine refuses a mutating owner request without it (ADR-0028), as the web client sends it.
      extraHTTPHeaders: { 'X-Jarvis-Owner': '1' },
    });
    try {
      threadId = await threadOfTask(api, 'T-1');
    } finally {
      await api.dispose();
    }
  });

  test.describe('accessibility in both themes', () => {
    for (const theme of THEMES) {
      for (const screen of SCREENS) {
        test(`${screen.name} has no serious or critical violations in the ${theme} theme`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: 1440, height: 900 });
          await presetStorage(page, { ...screen.storage, [THEME_KEY]: theme });
          await page.goto(screen.path(threadId));
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await screen.ready(page);
          expect(await seriousViolations(page)).toEqual([]);
        });
      }
    }
  });

  test.describe('screenshots and horizontal scroll', () => {
    const WIDTHS = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 375, height: 812 },
    ];
    for (const theme of THEMES) {
      for (const screen of SCREENS) {
        for (const size of WIDTHS) {
          test(`${screen.name}, ${theme}, ${size.width}px: no horizontal scroll`, async ({
            page,
          }, testInfo) => {
            await page.setViewportSize(size);
            await presetStorage(page, { ...screen.storage, [THEME_KEY]: theme });
            await page.goto(screen.path(threadId));
            await screen.ready(page);

            const shot = await page.screenshot({ fullPage: true });
            await testInfo.attach(`${screen.name} ${theme} ${size.width}`, {
              body: shot,
              contentType: 'image/png',
            });

            const overflow = await page.evaluate(
              () => document.documentElement.scrollWidth - window.innerWidth,
            );
            expect(overflow).toBeLessThanOrEqual(0);
          });
        }
      }
    }
  });

  test.describe('reduced motion', () => {
    const SCREENS_WITH_MOTION = [SCREENS[1]!, SCREENS[2]!];
    for (const screen of SCREENS_WITH_MOTION) {
      test(`${screen.name}: no animation is running`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await presetStorage(page, screen.storage);
        await page.goto(screen.path(threadId));
        await screen.ready(page);

        await expect
          .poll(() =>
            page.evaluate(() =>
              document
                .getAnimations()
                .filter((animation) => animation.playState === 'running')
                .map((animation) => animation.id || animation.constructor.name),
            ),
          )
          .toEqual([]);
      });
    }
  });

  test.describe('task panel (GR-2, GR-3)', () => {
    const toggle = (page: Page) => page.getByRole('button', { name: 'Task panel' });
    // The panel has no title bar (GR-22): its first card heading marks it as rendered.
    const panel = (page: Page) => page.getByRole('heading', { name: 'Facts', exact: true });

    test('the toggle hides the panel and the choice survives a reload', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/chat/${threadId}`);
      await expect(panel(page)).toBeVisible();
      await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');

      await toggle(page).click();
      await expect(panel(page)).toHaveCount(0);

      await page.reload();
      await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(panel(page)).toHaveCount(0);
    });

    test('a panel opened again after hiding survives a reload', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/chat/${threadId}`);
      await toggle(page).click();
      await expect(panel(page)).toHaveCount(0);
      await toggle(page).click();
      await expect(panel(page)).toBeVisible();

      await page.reload();
      await expect(panel(page)).toBeVisible();
    });

    test('routes without a task have the sidebar but no panel toggle', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/overview');
      await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeVisible();
      await expect(toggle(page)).toHaveCount(0);
    });

    test('below 1100px the panel opens as an overlay with focus on Close, and Escape returns it', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1000, height: 800 });
      await page.goto(`/chat/${threadId}`);
      await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible();
      await expect(panel(page)).toHaveCount(0);

      await toggle(page).click();
      await expect(panel(page)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Close task panel' })).toBeFocused();

      await page.keyboard.press('Escape');
      await expect(panel(page)).toHaveCount(0);
      await expect(toggle(page)).toBeFocused();
    });
  });

  test.describe('Settled group (GR-5)', () => {
    const settledToggle = (page: Page) => page.getByRole('button', { name: /^Settled/ });

    test('is collapsed by default and stays collapsed after a reload', async ({ page }) => {
      await page.goto('/chat');
      await expect(settledToggle(page)).toHaveAttribute('aria-expanded', 'false');

      await page.reload();
      await expect(settledToggle(page)).toHaveAttribute('aria-expanded', 'false');
    });

    test('expanding it shows its threads and the choice survives a reload', async ({ page }) => {
      await page.goto('/chat');
      await settledToggle(page).click();
      await expect(settledToggle(page)).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByRole('list', { name: 'Settled threads' })).toBeVisible();

      await page.reload();
      await expect(settledToggle(page)).toHaveAttribute('aria-expanded', 'true');
      expect(await page.evaluate((key) => window.localStorage.getItem(key), SETTLED_KEY)).toBe('0');
    });
  });

  test.describe('theme toggle (GR-15)', () => {
    const themeToggle = (page: Page) => page.getByRole('button', { name: 'Dark theme' });

    test('switches without a reload and persists across one', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.goto('/overview');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(themeToggle(page)).toHaveAttribute('aria-pressed', 'true');

      await page.evaluate(() => {
        (window as unknown as { __noReload: boolean }).__noReload = true;
      });
      await themeToggle(page).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await expect(themeToggle(page)).toHaveAttribute('aria-pressed', 'false');
      expect(
        await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
      ).toBe(true);
      expect(await page.evaluate((key) => window.localStorage.getItem(key), THEME_KEY)).toBe(
        'light',
      );

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    });

    test('follows the system theme until a choice is made', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'light' });
      await page.goto('/overview');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

      await page.emulateMedia({ colorScheme: 'dark' });
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    });
  });
});
