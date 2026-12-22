/**
 * ADR-0033: the page the worker draws is agent-written HTML with script. It is served with a
 * Content-Security-Policy that sandboxes it (an opaque origin, no request of any kind), so it can neither
 * read the owner API nor send data out. These helpers make it work inside that sandbox.
 */

export const EXPLAIN_CSP = [
  'sandbox allow-scripts',
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "script-src 'unsafe-inline'",
  'img-src data:',
  'font-src data:',
].join('; ');

/** The `source` field of the message the page posts to its parent frame. */
export const EXPLAIN_MESSAGE_SOURCE = 'jarvis-explain';

/** Web-font links the renderer adds: the policy blocks them, and a page must name no network address. */
const FONT_LINK = /<link\b[^>]*\bhref=["']https?:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/gi;

/**
 * The skill's reply code sends through `window.glimpse.send` when a `[data-send-back]` element exists, and
 * copies the text otherwise. Here the reply goes to the parent frame, which puts it in the composer.
 */
const REPLY_BRIDGE = `<meta data-send-back>
<script>
window.glimpse = { send: function (message) {
  parent.postMessage({ source: '${EXPLAIN_MESSAGE_SOURCE}', message: message }, '*');
} };
</script>`;

/**
 * The skill's page keeps a diagram at 520–700 px and lets its frame scroll, so a phone shows the left half of
 * the picture; and the "Done when" table widens the whole page. On a narrow screen a diagram fits the width,
 * and a tap on its frame switches to the full-size, scrolling one and back.
 */
const PHONE_FIT = `<style>
@media (max-width: 40rem) {
  .plan-col { grid-template-columns: minmax(0, 1fr); }
  .done { overflow-x: auto; }
  .frame:not(.is-full) .ve-svg, .frame:not(.is-full) .ve-mermaid > svg { min-width: 0 !important; }
}
</style>
<script>
document.addEventListener('click', function (event) {
  var frame = event.target.closest && event.target.closest('.frame');
  if (frame && matchMedia('(max-width: 40rem)').matches) frame.classList.toggle('is-full');
});
</script>`;

/**
 * The page picks light or dark from the system setting, but the app has a theme of its own (GR-15). With a
 * `theme`, the page's `prefers-color-scheme` rules are made to always or never match, so it shows that theme.
 */
function withTheme(html: string, theme: 'dark' | 'light'): string {
  return html
    .replace(/\(prefers-color-scheme:\s*(dark|light)\)/g, (_, scheme) =>
      scheme === theme ? 'all' : 'not all',
    )
    .replace(/color-scheme:\s*light dark/g, `color-scheme: ${theme}`);
}

export function prepareExplainPage(html: string, theme?: 'dark' | 'light'): string {
  const fontless = html.replace(FONT_LINK, '');
  const clean = theme ? withTheme(fontless, theme) : fontless;
  const added = `${PHONE_FIT}\n${REPLY_BRIDGE}`;
  return /<\/body>/i.test(clean)
    ? clean.replace(/<\/body>/i, () => `${added}\n</body>`)
    : `${clean}\n${added}`;
}
