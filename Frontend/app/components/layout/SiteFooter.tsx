import { Link } from "react-router";

import { ArrowIcon } from "~/components/icons/Icons";
import { businessProfile, confirmed, type BusinessProfile } from "~/lib/business/profile";
import { primaryNavigation, shopNavigation, site } from "~/lib/site";

/** Only destinations that exist. */
const groups = [
  { title: "Studio", links: primaryNavigation },
  { title: "Shop", links: [...shopNavigation, { label: "Account", to: "/account" }] },
  {
    title: "Information",
    links: [
      { label: "Privacy", to: "/privacy" },
      { label: "Terms of use", to: "/terms" },
      { label: "Cookies", to: "/cookies" },
      { label: "Image credits", to: "/image-credits" },
    ],
  },
] as const;

/**
 * The studio's contact details, each shown only once the studio has confirmed
 * it in the business profile. Nothing is rendered while none is confirmed.
 */
export function FooterContact({ contact }: { contact: BusinessProfile["contact"] }) {
  const email = confirmed(contact.email);
  const phone = confirmed(contact.phone);
  const social = confirmed(contact.social) ?? [];
  if (email === null && phone === null && social.length === 0) return null;
  return (
    <ul className="space-y-1 text-small" data-testid="footer-contact">
      {email === null ? null : (
        <li>
          <a href={`mailto:${email}`} className="link-draw text-ivory">
            {email}
          </a>
        </li>
      )}
      {phone === null ? null : (
        <li>
          <a href={`tel:${phone.replaceAll(" ", "")}`} className="link-draw text-ivory">
            {phone}
          </a>
        </li>
      )}
      {social.map((profile) => (
        <li key={profile.url}>
          <a href={profile.url} rel="me noopener" className="link-draw text-ivory">
            {profile.platform}
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * A quiet dark colophon: the studio's name and one line about it, three short
 * link groups, and the legal line. The pages above it carry the invitation to
 * enquire; the footer only keeps the way there. The photography statement
 * stays while the site uses other photographers' work.
 */
export function SiteFooter() {
  return (
    <footer className="surface-dark">
      <div className="shell-wide grid gap-x-12 gap-y-12 pt-16 pb-12 md:grid-cols-12 md:pt-20">
        <div className="space-y-5 md:col-span-5">
          <p className="text-small font-medium tracking-wordmark uppercase">{site.wordmark}</p>
          <p className="max-w-[36ch] text-small text-dim">{site.description}</p>
          <FooterContact contact={businessProfile.contact} />
          <Link
            to="/contact"
            className="group inline-flex min-h-11 items-center gap-2.5 text-small font-medium text-ivory"
          >
            <span className="link-draw">Discuss a project</span>
            <ArrowIcon className="size-4 transition-transform duration-500 ease-cinema group-hover:translate-x-1" />
          </Link>
        </div>
        <nav aria-label="Footer" className="contents">
          {groups.map((group, index) => (
            <div
              key={group.title}
              className={`space-y-3 md:col-span-2 ${index === 0 ? "md:col-start-7" : ""}`}
            >
              <p className="meta text-dim">{group.title}</p>
              <ul className="space-y-1">
                {group.links.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="inline-flex min-h-8 items-center text-small text-ivory transition-opacity duration-300 hover:opacity-60"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="shell-wide flex flex-col gap-2 border-t border-line-dark py-6 text-label text-dim md:flex-row md:justify-between">
        <p>
          © {new Date().getFullYear()} {site.name}.
          {site.placeholderName
            ? " Placeholder name; the studio\u2019s identity is to be confirmed."
            : null}
        </p>
        <p>
          Photographs on this site are licensed work by other photographers and show no project by
          the studio.{" "}
          <Link to="/image-credits" className="underline underline-offset-[3px] hover:text-ivory">
            Image credits
          </Link>
        </p>
      </div>
    </footer>
  );
}
