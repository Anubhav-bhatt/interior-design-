import type { CSSProperties, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";

import { ArrowIcon } from "~/components/icons/Icons";
import type { Photo } from "~/lib/studio/types";
import { site } from "~/lib/site";

/*
 * Small editorial pieces shared by the studio's pages.
 */

/** A photograph's credit. Reference photographs always say so; the studio's own name the photographer. */
export function Credit({
  photo,
  tone = "light",
  className = "",
}: {
  photo: Photo | null;
  /** `light` and `dark` follow the surface; `photo` is for text set over a photograph (full ivory). */
  tone?: "light" | "dark" | "photo";
  className?: string;
}) {
  if (photo?.credit === null || photo === null) return null;
  const { credit } = photo;
  const colour = { light: "text-mist", dark: "text-dim", photo: "text-ivory" }[tone];
  return (
    <p className={`text-label ${colour} ${className}`} data-testid="photo-credit">
      {credit.kind === "commissioned" ? "Photograph by" : "Reference photograph by"}{" "}
      <Link
        to={`/image-credits#${credit.anchor}`}
        className={`underline decoration-1 underline-offset-[3px] transition-colors ${
          tone === "light"
            ? "decoration-line hover:text-graphite"
            : "decoration-line-dark hover:text-ivory"
        }`}
      >
        {credit.creator.replace(/\s*\([^)]*\)$/, "")}
      </Link>
      , {credit.license}
    </p>
  );
}

/** The site's one call-to-action style: text on a hairline, with an arrow that moves on hover. */
export function TextAction({
  children,
  tone = "light",
  className = "",
  ...props
}: LinkProps & { tone?: "light" | "dark" }) {
  return (
    <Link
      {...props}
      className={`group/action link-line inline-flex min-h-11 items-center gap-3 text-small font-medium ${
        tone === "dark" ? "text-ivory" : "text-graphite"
      } ${className}`}
    >
      {children}
      <ArrowIcon className="size-4 transition-transform duration-500 ease-cinema group-hover/action:translate-x-1" />
    </Link>
  );
}

/** Small tracked capitals above a heading. */
export function SectionLabel({
  children,
  tone = "light",
  className = "",
  as: Tag = "p",
}: {
  children: ReactNode;
  tone?: "light" | "dark";
  className?: string;
  as?: "p" | "span" | "h2";
}) {
  return (
    <Tag className={`meta ${tone === "dark" ? "text-dim" : "text-mist"} ${className}`}>
      {children}
    </Tag>
  );
}

/**
 * Said wherever concept studies are shown: they are design explorations
 * illustrated with licensed reference photography, not completed work.
 */
export function ConceptNotice({ className = "" }: { className?: string }) {
  return (
    <p
      className={`max-w-prose border-l border-olive pl-4 text-small text-mist ${className}`}
      data-testid="concept-notice"
    >
      <strong className="font-medium text-graphite">
        Concept studies, not completed projects.
      </strong>{" "}
      These are design explorations by the studio, illustrated with licensed reference photographs
      of other spaces. Completed commissions will be published here once photographed and approved
      by their clients.
    </p>
  );
}

/** Shown, while the studio's copy awaits confirmation, on pages whose content is a draft. */
export function DraftNote({ children }: { children: ReactNode }) {
  if (!site.draftContent) return null;
  return (
    <p className="max-w-prose text-label text-mist" data-testid="draft-note">
      <span className="meta mr-2 text-olive">Draft</span>
      {children}
    </p>
  );
}

/** The closing invitation used at the foot of studio pages: one sentence, one way on. */
export function EnquiryBand({
  heading = "Have a space in mind?",
  body = "Tell us about the rooms, the people who will use them and what you hope they will feel like.",
  action = "Request a consultation",
  to = "/contact",
  also,
}: {
  heading?: string;
  body?: string;
  action?: string;
  to?: string;
  /** A second, equally quiet way on. */
  also?: { action: string; to: string };
}) {
  return (
    <section aria-labelledby="enquiry-band-heading" className="bg-stone">
      <div className="shell-wide grid gap-x-16 gap-y-8 py-chapter md:grid-cols-12 md:items-end">
        <h2
          id="enquiry-band-heading"
          data-reveal
          className="font-serif text-h2 font-light text-balance text-graphite md:col-span-7"
        >
          {heading}
        </h2>
        <div
          data-reveal
          style={{ "--reveal-delay": "120ms" } as CSSProperties}
          className="space-y-6 md:col-span-4 md:col-start-9"
        >
          <p className="text-body text-graphite">{body}</p>
          <div className="flex flex-col items-start gap-5">
            <TextAction to={to}>{action}</TextAction>
            {also !== undefined && <TextAction to={also.to}>{also.action}</TextAction>}
          </div>
        </div>
      </div>
    </section>
  );
}
