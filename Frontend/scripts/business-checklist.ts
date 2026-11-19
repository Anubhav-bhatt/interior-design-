/*
 * What the studio still has to supply or approve before launch, read from the
 * business profile (app/lib/business/profile.ts).
 *
 *   npm run business:checklist --workspace Frontend
 */
import { outstandingItems } from "../app/lib/business/profile.ts";

const items = outstandingItems();
const missing = items.filter((item) => item.status === "missing");
const drafts = items.filter((item) => item.status === "draft");

console.log(`To supply (${missing.length}): never shown on the site until provided`);
for (const item of missing) console.log(`  - ${item.field}: ${item.detail}`);
console.log(`\nTo approve (${drafts.length}): drafts shown for review, marked as such`);
for (const item of drafts) console.log(`  - ${item.field}: ${item.detail}`);
console.log(
  '\nEdit app/lib/business/profile.ts: set each fact to { status: "confirmed", value, source }.',
);
