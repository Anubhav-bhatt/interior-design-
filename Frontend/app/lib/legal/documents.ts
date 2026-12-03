import { businessProfile, confirmed } from "../business/profile";
import { site } from "../site";

/*
 * The privacy notice, terms of use and cookie information, as content.
 *
 * Every statement describes what this website actually does, as built
 * (checked against the code in Phase 09: Backend/src, Frontend/app). Facts the
 * studio has not supplied (its legal name, contact for privacy, retention
 * period, governing law, email provider, hosting) are shown as visible
 * placeholders, never invented. Until `legal.documentsApproved` is confirmed
 * in the business profile, each page says it is a draft for review and asks
 * search engines not to index it.
 *
 * When the system changes (a new cookie, a new field, a provider), these
 * documents must change with it; `tests/legal.test.tsx` checks the cookie
 * names and enquiry fields against the code.
 */

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs?: readonly string[];
  list?: readonly string[];
  table?: { head: readonly string[]; rows: readonly (readonly string[])[] };
}

export interface LegalDocument {
  slug: "privacy" | "terms" | "cookies";
  title: string;
  summary: string;
  sections: readonly LegalSection[];
}

const { legal, contact } = businessProfile;

/** A fact the studio has supplied, or a visible placeholder saying what is missing. */
const orPending = (value: string | null, what: string): string =>
  value ?? `[${what}: to be confirmed by the studio]`;

const operator = orPending(confirmed(legal.entityName), "the registered name of the business");
const privacyContact = orPending(
  confirmed(legal.privacyContact) ?? confirmed(contact.email),
  "a contact address for privacy requests",
);
const retention = orPending(confirmed(legal.enquiryRetention), "how long enquiries are kept");
const provider = orPending(confirmed(legal.emailProvider), "the email service");
const hosting = orPending(confirmed(legal.hosting), "the hosting provider and region");
const jurisdiction = orPending(confirmed(legal.jurisdiction), "the governing law and courts");

/** Whether the studio and its adviser have approved these documents. */
export const legalDocumentsApproved = legal.documentsApproved.status === "confirmed";

/** The cookies the website sets. Names match Backend/src (identity/cookies.ts, cart/cart.router.ts). */
export const COOKIES = [
  {
    name: "cc_session",
    purpose: "Keeps you signed in to your account.",
    duration: "Until you sign out; ends after 7 days without use, and after 30 days in any case.",
  },
  {
    name: "cc_cart",
    purpose: "Remembers the bag of a visitor who is not signed in (a random identifier).",
    duration: "60 days from the last change to the bag.",
  },
  {
    name: "cc_bag",
    purpose: "Remembers how many items are in your bag, so the header can show the count.",
    duration: "As long as the bag or the session it belongs to.",
  },
] as const;

/** What the enquiry form stores. Matches the `enquiries` table (Backend/src/db/schema/enquiry.ts). */
export const ENQUIRY_FIELDS = [
  "your name and email address",
  "the kind of space and where it is",
  "when you would like to begin, and an approximate budget, if you give them",
  "how you would prefer to be contacted, and a phone number if you give one",
  "what you asked for, the services it concerns, the size of the property and a date you would prefer, if you give them",
  "your message, if you write one",
  "the time you agreed to the studio storing these details",
] as const;

export const privacyNotice: LegalDocument = {
  slug: "privacy",
  title: "Privacy",
  summary: `What ${site.name} collects through this website, why, where it is kept and for how long.`,
  sections: [
    {
      id: "who",
      heading: "Who is responsible",
      paragraphs: [
        `This website is operated by ${operator}. Questions and requests about your personal data: ${privacyContact}.`,
      ],
    },
    {
      id: "enquiries",
      heading: "When you send an enquiry",
      paragraphs: [
        "The contact form stores what you write, so that the studio can reply to you. It stores:",
      ],
      list: [
        ...ENQUIRY_FIELDS,
        "a random reference for the enquiry, shown to you when it is received",
      ],
    },
    {
      id: "enquiries-use",
      heading: "How an enquiry is used",
      paragraphs: [
        "Your enquiry is used only to reply to you about your project. It is not sold, not used for advertising, and you are not added to a mailing list.",
        `When it arrives, the studio is told about it by an email to the studio's own inbox, which contains the enquiry. That email is sent through ${provider}. Until an email service is set up, no such email is sent and the studio reads enquiries directly from its database.`,
        "The website's public interface cannot read enquiries back: the part of the system that receives them is only allowed to store them. They are read by the studio with a separate, restricted tool.",
        "No record is kept of your network address or your device with an enquiry. To limit misuse, the website counts how many enquiries arrive from one email address, using a one-way code made from the address rather than the address itself. The counts cover one hour, and a routine clean-up deletes them once they are a day old.",
      ],
    },
    {
      id: "accounts",
      heading: "If you create an account",
      list: [
        "Your email address, and your name if you give it.",
        "Your password, stored only in a form that cannot be turned back into the password (Argon2id).",
        "Whether your email address is confirmed.",
        "Your signed-in sessions: when each began, when it was last used and when it ends. The session itself is stored only as a one-way code.",
        "A record of security events on your account, such as signing in, a failed sign-in or a password change, with their times. No network address or device details are stored with them.",
        "Links sent to you by email (to confirm your address or reset your password) work once and expire: after 24 hours and 30 minutes respectively.",
      ],
    },
    {
      id: "bag",
      heading: "Your bag",
      paragraphs: [
        "The items you add to your bag are stored with your account or, if you are not signed in, with a random identifier kept in a cookie. Checkout is not available on this website: nothing is ordered and no payment details are collected.",
      ],
    },
    {
      id: "cookies",
      heading: "Cookies",
      paragraphs: [
        "The website sets three small cookies, used only for signing in and for the bag. It sets no analytics, advertising or third-party cookies and uses no tracking. See Cookies for the details.",
      ],
    },
    {
      id: "logs",
      heading: "Server records",
      paragraphs: [
        "To keep the website working and secure, its servers record each request: the page or address asked for (including words typed into the shop's search), the result and how long it took. These records do not include what you type into forms, your network address or your password.",
      ],
    },
    {
      id: "where",
      heading: "Where data is kept",
      paragraphs: [`The website and its database are hosted by ${hosting}.`],
    },
    {
      id: "retention",
      heading: "How long it is kept",
      list: [
        `Enquiries: ${retention}.`,
        "Accounts: until you ask for your account to be closed.",
        "Ended sessions and used or expired links: deleted by a routine clean-up.",
        "Security events: one year.",
        "A bag of someone not signed in: 60 days after it last changed.",
      ],
    },
    {
      id: "rights",
      heading: "Your choices and rights",
      paragraphs: [
        `You can ask what the studio holds about you, and ask for it to be corrected or deleted, by writing to ${privacyContact}. You may also have further rights under the data-protection law that applies to you.`,
      ],
    },
    {
      id: "changes",
      heading: "Changes",
      paragraphs: [
        "If the website starts collecting something new or uses an outside service for it, this page will say so before it happens.",
      ],
    },
  ],
};

export const termsOfUse: LegalDocument = {
  slug: "terms",
  title: "Terms of use",
  summary: "The terms for using this website.",
  sections: [
    {
      id: "about",
      heading: "This website",
      paragraphs: [
        `This website presents the work and services of ${site.name}, operated by ${operator}. By using it, you accept these terms.`,
      ],
    },
    {
      id: "work",
      heading: "Projects and photographs",
      paragraphs: [
        "The projects shown are concept studies: design explorations by the studio, not completed commissions, unless a project says otherwise.",
        "The photographs are licensed work by other photographers, credited on each page and on Image credits. They show other spaces, not projects by the studio, and remain subject to their own licences.",
      ],
    },
    {
      id: "enquiries",
      heading: "Enquiries",
      paragraphs: [
        "Sending an enquiry does not create an agreement or an obligation on either side. Any work is agreed separately, in writing.",
      ],
    },
    {
      id: "shop",
      heading: "The shop",
      paragraphs: [
        "The shop shows products and prices for browsing. Checkout is not available: nothing can be ordered or paid for on this website, and a bag is not a reservation.",
      ],
    },
    {
      id: "accounts",
      heading: "Accounts",
      paragraphs: [
        "Keep your password to yourself. You can sign out of every device from your account page. An account may be closed if it is misused.",
      ],
    },
    {
      id: "use",
      heading: "Using the website",
      paragraphs: [
        "Please do not misuse the website: for example, by sending automated enquiries, trying to reach other people's information or interfering with its operation.",
      ],
    },
    {
      id: "law",
      heading: "Governing law",
      paragraphs: [`These terms are governed by ${jurisdiction}.`],
    },
  ],
};

export const cookieInformation: LegalDocument = {
  slug: "cookies",
  title: "Cookies",
  summary: "The cookies this website sets, and why.",
  sections: [
    {
      id: "list",
      heading: "Cookies this website sets",
      paragraphs: [
        "Only these three, all first-party and needed for features you choose to use. Each is sent only to this website, cannot be read by scripts on the page, and on the live site is sent only over a secure connection (it then carries a __Host- prefix).",
      ],
      table: {
        head: ["Name", "What it is for", "How long it lasts"],
        rows: COOKIES.map((cookie) => [cookie.name, cookie.purpose, cookie.duration]),
      },
    },
    {
      id: "none",
      heading: "What the website does not use",
      paragraphs: [
        "No analytics, advertising, social-media or other third-party cookies, and no tracking pixels. Fonts, images and scripts are served by the website itself.",
      ],
    },
    {
      id: "control",
      heading: "Your choice",
      paragraphs: [
        "You can delete or block cookies in your browser settings. The studio's pages and the enquiry form work without them; signing in and the bag do not.",
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS = {
  privacy: privacyNotice,
  terms: termsOfUse,
  cookies: cookieInformation,
} as const;
