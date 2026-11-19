import { Link, type LinkProps } from "react-router";

import { ArrowIcon } from "~/components/icons/Icons";

interface ActionLinkProps extends LinkProps {
  /**
   * - `solid` (default): espresso; the one primary action of a section. 48px tall.
   * - `outline`: a secondary action. 44px tall.
   */
  variant?: "solid" | "outline";
}

const VARIANTS = {
  solid: "h-12 bg-espresso px-6 text-porcelain hover:bg-oxblood",
  outline: "h-11 border border-espresso px-5 text-espresso hover:bg-espresso hover:text-porcelain",
} as const;

/** A call to action. The arrow moves a little on hover, never on its own. */
export function ActionLink({
  variant = "solid",
  className = "",
  children,
  ...props
}: ActionLinkProps) {
  return (
    <Link
      {...props}
      className={`group/action inline-flex items-center gap-2.5 rounded-xs text-small font-medium transition-colors duration-300 ${VARIANTS[variant]} ${className}`}
    >
      {children}
      <ArrowIcon className="size-4 transition-transform duration-300 ease-quiet group-hover/action:translate-x-0.5" />
    </Link>
  );
}
