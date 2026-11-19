import { useNavigation } from "react-router";

/**
 * A hairline at the top of the page while the next page's data loads on the
 * server, plus the same message for screen readers. Purely CSS-driven.
 */
export function NavigationProgress() {
  const loading = useNavigation().state === "loading";

  return (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 h-0.5 origin-left bg-oxblood transition-[scale,opacity] ease-quiet ${
          loading ? "scale-x-75 opacity-100 duration-[2s]" : "scale-x-100 opacity-0 duration-300"
        }`}
      />
      <p role="status" className="sr-only">
        {loading ? "Loading page" : ""}
      </p>
    </>
  );
}
