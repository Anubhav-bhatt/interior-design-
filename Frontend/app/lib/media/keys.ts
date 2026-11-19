/*
 * Media is identified by storage keys, never by URLs. A key is a relative
 * object path made of lowercase words, for example
 * `products/plain-weave/front.jpg`.
 *
 * The pattern is the same one the database enforces. It cannot express a
 * parent directory (`..`), an absolute path, a backslash, a URL scheme or a
 * query string, so a valid key can only ever name something inside the media
 * root, whichever provider serves it.
 */
const ASSET_KEY = /^[a-z0-9]+([/_.-][a-z0-9]+)*$/;
const MAX_LENGTH = 512;

export function isValidAssetKey(key: unknown): key is string {
  return typeof key === "string" && key.length <= MAX_LENGTH && ASSET_KEY.test(key);
}
