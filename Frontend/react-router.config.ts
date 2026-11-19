import type { Config } from "@react-router/dev/config";

export default {
  // Server-side rendering is an approved architectural requirement; do not switch to SPA mode.
  ssr: true,
} satisfies Config;
