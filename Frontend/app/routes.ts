import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // The studio (Phase 08): portfolio, expertise, studio and project enquiries.
  route("projects", "routes/projects.tsx"),
  route("projects/:slug", "routes/project.tsx"),
  route("expertise", "routes/expertise.tsx"),
  route("studio", "routes/studio.tsx"),
  route("contact", "routes/contact.tsx"),
  // The shop: secondary to the studio, unchanged in function.
  route("shop", "routes/shop.tsx"),
  route("collections", "routes/collections.tsx"),
  route("collections/:slug", "routes/collection.tsx"),
  route("products/:slug", "routes/product.tsx"),
  route("image-credits", "routes/image-credits.tsx"),
  // Privacy, terms and cookies (Phase 09): one reading page, three documents.
  route("privacy", "routes/legal.tsx", { id: "privacy" }),
  route("terms", "routes/legal.tsx", { id: "terms" }),
  route("cookies", "routes/legal.tsx", { id: "cookies" }),
  // For search engines and hosting (Phase 10): generated, never hand-kept.
  route("sitemap.xml", "routes/sitemap.ts"),
  route("robots.txt", "routes/robots.ts"),
  route("healthz", "routes/healthz.ts"),
  // Resource route: JSON suggestions for the header's search field.
  route("search-suggestions", "routes/search-suggestions.ts"),
  // The shopping bag (Phase 07). Private: never cached, never indexed.
  route("cart", "routes/cart.tsx"),
  // Customer accounts (Phase 06). Private: never cached, never indexed.
  route("account", "routes/account.tsx"),
  route("account/sign-in", "routes/account.sign-in.tsx"),
  route("account/register", "routes/account.register.tsx"),
  route("account/sign-out", "routes/account.sign-out.tsx"),
  route("account/forgot-password", "routes/account.forgot-password.tsx"),
  route("account/reset-password", "routes/account.reset-password.tsx"),
  route("account/verify-email", "routes/account.verify-email.tsx"),
] satisfies RouteConfig;
