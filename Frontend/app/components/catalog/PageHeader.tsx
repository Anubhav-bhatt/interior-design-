import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  /** Above the title, for example breadcrumbs. */
  above?: ReactNode;
  /** One short line under the title. */
  children?: ReactNode;
  /** Beside the title on wide screens, for example a link or a count. */
  aside?: ReactNode;
}

/** A compact page heading: the title, at most one line of context, and room for an action. */
export function PageHeader({ title, above, children, aside }: PageHeaderProps) {
  return (
    <header className="shell pt-5 pb-4 md:pt-8 md:pb-6">
      {above === undefined ? null : <div className="mb-4">{above}</div>}
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
        <div className="max-w-2xl space-y-2">
          <h1 className="font-serif text-title text-balance text-espresso">{title}</h1>
          {children === undefined ? null : <div className="text-small text-muted">{children}</div>}
        </div>
        {aside}
      </div>
    </header>
  );
}
