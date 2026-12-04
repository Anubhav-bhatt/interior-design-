import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * Every file in a media directory, as sorted paths relative to it with forward
 * slashes. Used by the development server, and by vite.config.ts to list the
 * files in a production build.
 */
export function listLocalMedia(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"),
    )
    .sort();
}
