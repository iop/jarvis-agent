import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// A real 1x1 PNG and a minimal PDF: the engine decides the type from the first bytes (ATT-08).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

// ATT-01, ATT-06: attach an image and a PDF, send them with a question, see both in the thread, reload.
test('files sent with a message are stored by the engine and shown in the thread', async ({
  page,
}) => {
  await page.goto('/chat');
  const input = page.locator('input[type="file"]');
  await input.setInputFiles([
    { name: 'shot.png', mimeType: 'image/png', buffer: PNG },
    { name: 'spec.pdf', mimeType: 'application/pdf', buffer: PDF },
  ]);

  const tray = page.getByRole('list', { name: 'Attachments' });
  await expect(tray.getByText('shot.png')).toBeVisible();
  await expect(tray.getByText('spec.pdf')).toBeVisible();
  await page.getByRole('textbox', { name: 'Message' }).fill('What does the attached spec say?');
  // A file alone is enough to send; the text goes with it.
  await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled();
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    ),
  ).toEqual([]);
  await page.getByRole('button', { name: 'Send' }).click();

  const files = page.getByRole('list', { name: 'Attached files' });
  const image = files.getByRole('img', { name: 'shot.png' });
  await expect(image).toBeVisible();
  await expect(files.getByRole('link', { name: /spec\.pdf/ })).toBeVisible();
  // The image is served back by the engine, not left in the browser.
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  await page.reload();
  await expect(
    page.getByRole('list', { name: 'Attached files' }).getByRole('img', { name: 'shot.png' }),
  ).toBeVisible();
});

// ATT-08: the engine refuses a file whose bytes are not what its type says.
test('the engine refuses a file that is not what it claims to be', async ({ request }) => {
  const res = await request.post('/api/attachments?name=evil.png', {
    headers: { 'X-Jarvis-Owner': '1', 'Content-Type': 'image/png' },
    data: Buffer.from('<svg onload="alert(1)"/>'),
  });
  expect(res.status()).toBe(400);
});
