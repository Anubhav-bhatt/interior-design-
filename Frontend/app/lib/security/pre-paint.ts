/**
 * The one inline script the site writes itself, run before first paint: it
 * marks the document as scripted so the homepage header may lie over the
 * photograph (without JavaScript the header is solid).
 *
 * The content security policy allows exactly this text, by its SHA-256 hash
 * (`lib/security/headers.server.ts`). Changing a single character here changes
 * the hash; the test suite checks the two stay in step.
 */
export const PRE_PAINT_SCRIPT = "document.documentElement.classList.add('js')";
