import { expect, test } from '@playwright/test';

test('worker session console lists events and expands a tool call', async ({ page }) => {
  await page.goto('/tasks/T-1#task-runs');
  const runs = page.getByRole('table', { name: 'Runs and tokens' });
  await runs.getByRole('link', { name: 'worker' }).last().click();

  await expect(page).toHaveURL(/\/sessions\/.+/);
  await expect(page.getByRole('heading', { name: /Session/ })).toBeVisible();
  const events = page.getByRole('log', { name: 'Events' });
  await expect(events.getByText('Spec approved, implementing.')).toBeVisible();

  // The first run (Context) reads the repo. It has a session of its own (ADR-0030), so the way there is the task.
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'All runs' })
    .click();
  await runs.getByRole('link', { name: 'worker' }).first().click();
  await expect(events.getByText('Reading the repository.')).toBeVisible();
  await expect(events.getByText('Read', { exact: true }).first()).toBeVisible();

  const input = events.getByText('Input', { exact: true }).first();
  await input.click();
  await expect(events.getByText(/"file_path": "AGENTS.md"/)).toBeVisible();
});

test('the console leads back to the runs of its task', async ({ page }) => {
  await page.goto('/tasks/T-1#task-runs');
  await page.getByRole('link', { name: 'worker' }).first().click();
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' });

  await crumbs.getByRole('link', { name: 'All runs' }).click();

  await expect(page).toHaveURL(/\/tasks\/T-1#task-runs$/);
  await expect(page.getByRole('table', { name: 'Runs and tokens' })).toBeVisible();
});
