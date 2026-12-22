import { expect, test } from '@playwright/test';

// ADR-0033: the spec is read as a page with diagrams, in a sandboxed frame, and the owner answers in the
// composer. The fake worker writes a fixture `explain.html` next to spec.md and plan.md; the page tries to
// reach the owner API and has a Respond button, so the sandbox and the reply bridge are tested for real.
test('the spec page opens in a sandbox, cannot reach the API, and its reply lands in the composer', async ({
  page,
}) => {
  await page.goto('/chat');
  await page.getByRole('textbox', { name: 'Message' }).fill('Add a Pricing page to the web app');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page).toHaveURL(/\/chat\/.+/);

  const thread = page.getByRole('main');
  const card = thread.getByRole('article', { name: /^Decision for T-\d+$/ });
  await expect(card).toBeVisible();

  // spec.md and plan.md are for agents: the card leads with the page.
  await expect(card.getByText('The spec is ready.')).toBeVisible();
  await expect(card.getByRole('list', { name: 'Artifacts' })).toHaveCount(0);

  await card.getByRole('button', { name: 'Open the spec page' }).click();
  const frame = card.locator('iframe[data-explain-frame]');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  const inside = page.frameLocator('iframe[data-explain-frame]');
  await expect(inside.getByRole('heading', { name: 'An About page at /about' })).toBeVisible();

  // The page's own request to the owner API fails: opaque origin, and no network in its policy.
  await expect(inside.locator('#net')).toHaveText('blocked');

  // Respond puts the reply into the composer. Nothing is sent until the owner sends it.
  await inside.getByRole('button', { name: 'Respond' }).click();
  const composer = thread.getByRole('textbox', { name: 'Message' });
  await expect(composer).toHaveValue(/route: \/about/);
  await expect(card.getByRole('button', { name: 'Approve' })).toBeEnabled();

  // The same page also opens on its own, still sandboxed by its response header.
  const href = await card.getByRole('link', { name: /Open in a new tab/ }).getAttribute('href');
  const response = await page.request.get(href ?? '');
  expect(response.headers()['content-security-policy']).toContain('sandbox allow-scripts');
  expect(response.headers()['content-security-policy']).not.toContain('allow-same-origin');
});
