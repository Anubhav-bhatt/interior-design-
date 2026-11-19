import type { ReactNode } from "react";

/** A short explanation where a list would be, with a way forward. */
export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-y border-line py-14 text-center md:py-20">
      <h2 className="font-serif text-heading text-espresso">{title}</h2>
      <div className="mx-auto mt-3 max-w-prose space-y-3 text-small text-muted">{children}</div>
    </section>
  );
}
