import { businessProfile, usable } from "./business/profile";

/**
 * Site-wide identity and navigation, derived from the business profile
 * (`lib/business/profile.ts`), which records every fact about the studio and
 * whether it is confirmed. Replace values there, never here.
 */
const { identity, editorial } = businessProfile;

/** A fact the site cannot work without: draft or confirmed, never missing. */
function required<T>(value: T | null, field: string): T {
  if (value === null) throw new Error(`The business profile must give ${field}.`);
  return value;
}

export const site = {
  name: required(usable(identity.name), "identity.name"),
  shortName: required(usable(identity.shortName), "identity.shortName"),
  wordmark: required(usable(identity.wordmark), "identity.wordmark"),
  /** True while the studio's name is a placeholder: the footer says so. */
  placeholderName: identity.name.status !== "confirmed",
  /** What the studio does, as stated by the business. Used beside the name. */
  discipline: required(usable(identity.discipline), "identity.discipline"),
  description: required(usable(identity.description), "identity.description"),
  tagline: required(usable(identity.tagline), "identity.tagline"),
  locale: "en-IN",
  /**
   * True until the studio approves its services, philosophy, process and
   * introduction. Pages whose content is still a draft say so in a short note.
   */
  draftContent: Object.values(editorial).some((fact) => fact.status !== "confirmed"),
} as const;

export interface NavItem {
  label: string;
  to: string;
}

/** The studio's primary navigation. Every entry must point at a page that exists. */
export const primaryNavigation: readonly NavItem[] = [
  { label: "Projects", to: "/projects" },
  { label: "Expertise", to: "/expertise" },
  { label: "Studio", to: "/studio" },
  { label: "Contact", to: "/contact" },
];

/** The secondary shop: present, but never as prominent as the studio's own pages. */
export const shopNavigation: readonly NavItem[] = [
  { label: "Shop", to: "/shop" },
  { label: "Collections", to: "/collections" },
];

/** Routes that belong to the shop. There the header also offers search, account and bag. */
export function isShopPath(pathname: string): boolean {
  return /^\/(shop|collections|products|cart|account)(\/|$)/.test(pathname);
}
