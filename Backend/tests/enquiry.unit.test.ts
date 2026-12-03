import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.ts";
import type { NewEnquiry } from "../src/db/repositories/enquiry.repository.ts";
import type { ThrottleRule } from "../src/db/repositories/identity.repository.ts";
import { RateLimitedError, ValidationError } from "../src/lib/errors.ts";
import { createLogger } from "../src/lib/logger.ts";
import {
  dateInIndia,
  enquirySchema,
  MAX_DAYS_AHEAD,
} from "../src/modules/enquiry/enquiry.schemas.ts";
import { createEnquiryService, ENQUIRY_THROTTLES } from "../src/modules/enquiry/enquiry.service.ts";

const SUBMISSION = "3f9a21c0-b4d2-4e6f-8a1b-2c3d4e5f6a7b";

const VALID = {
  submissionId: SUBMISSION,
  name: "  Asha   Rao ",
  email: " Asha@Example.in ",
  projectType: "residential",
  location: "  Pune ",
  message: "A two-bedroom apartment with a long living room facing east.",
  consent: true,
};

describe("enquiry input", () => {
  it("trims and normalises what people type", () => {
    const parsed = enquirySchema.parse({
      ...VALID,
      name: "Asha\u0007  Rao",
      message: "  First line   \r\nSecond line, which is long enough.  ",
    });
    expect(parsed.name).toBe("Asha Rao");
    expect(parsed.email).toBe("Asha@Example.in");
    expect(parsed.location).toBe("Pune");
    expect(parsed.timeline).toBeNull();
    expect(parsed.budget).toBeNull();
    expect(parsed.preferredContact).toBe("email");
    expect(parsed.phone).toBeNull();
    expect(parsed.message).toBe("First line\nSecond line, which is long enough.");
  });

  it.each([
    ["name", { name: "   " }, "Please enter your name."],
    ["email", { email: "not-an-address" }, "Please enter an email address, like name@example.com."],
    ["projectType", { projectType: "castle" }, "Please choose the kind of space."],
    ["message", { message: "Too short." }, "Please tell us a little more: at least 20 characters."],
    [
      "consent",
      { consent: false },
      "Please agree to the studio keeping these details so it can reply.",
    ],
    ["timeline", { timeline: "yesterday" }, "Please choose one of the timings offered."],
    [
      "location",
      { location: "  " },
      "Please say where the space is: a city or neighbourhood is enough.",
    ],
    [
      "phone",
      { phone: "call me" },
      "Please enter a phone number using digits, like +91 98765 43210.",
    ],
    ["phone", { preferredContact: "phone" }, "Please add a phone number, or choose email."],
    ["preferredContact", { preferredContact: "pigeon" }, "Please choose email or phone."],
    ["budget", { budget: "x".repeat(81) }, "Please keep the budget under 80 characters."],
    ["submissionId", { submissionId: "1" }, "Please reload the page and send the form again."],
  ])("refuses an invalid %s with a message for the person", (path, change, message) => {
    const result = enquirySchema.safeParse({ ...VALID, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues.find((issue) => issue.path[0] === path)?.message).toBe(message);
  });

  it("accepts a phone number and a budget in the sender's own words", () => {
    const parsed = enquirySchema.parse({
      ...VALID,
      preferredContact: "phone",
      phone: " +91 98765 43210 ",
      budget: "Around ₹40 lakh",
    });
    expect(parsed).toMatchObject({
      preferredContact: "phone",
      phone: "+91 98765 43210",
      budget: "Around ₹40 lakh",
    });
  });

  it("refuses more than three links, the commonest mark of spam", () => {
    const links = "See https://a.example https://b.example www.c.example http://d.example please";
    expect(enquirySchema.safeParse({ ...VALID, message: links }).success).toBe(false);
    expect(
      enquirySchema.safeParse({ ...VALID, message: "One link is fine: https://a.example/plan" })
        .success,
    ).toBe(true);
  });

  it("refuses fields it does not know, so a client cannot set a status or a date", () => {
    expect(enquirySchema.safeParse({ ...VALID, status: "read" }).success).toBe(false);
    expect(enquirySchema.safeParse({ ...VALID, createdAt: "2020-01-01" }).success).toBe(false);
  });
});

const CONSULTATION = {
  submissionId: SUBMISSION,
  name: "Asha Rao",
  email: "asha@example.in",
  projectType: "residential",
  location: "Pune",
  requestType: "site_visit",
  services: ["renovation", "residential_design"],
  propertySize: "1000_to_2000",
  preferredDate: dateInIndia(7),
  preferredTime: "10:30",
  consent: true,
};

describe("consultation request input", () => {
  it("accepts a complete request, and needs no description", () => {
    expect(enquirySchema.parse(CONSULTATION)).toMatchObject({
      requestType: "site_visit",
      // Kept in the order the studio lists its services, however they were ticked.
      services: ["residential_design", "renovation"],
      propertySize: "1000_to_2000",
      preferredDate: CONSULTATION.preferredDate,
      preferredTime: "10:30",
      message: null,
    });
  });

  it.each(["design_consultation", "site_visit", "studio_appointment", "online_consultation"])(
    "accepts a %s",
    (requestType) => {
      expect(enquirySchema.safeParse({ ...CONSULTATION, requestType }).success).toBe(true);
    },
  );

  it("needs only who, where and what is wanted: everything else may be left out", () => {
    const { services, propertySize, preferredDate, preferredTime, ...least } = CONSULTATION;
    expect([services, propertySize, preferredDate, preferredTime]).not.toContain(undefined);
    expect(enquirySchema.parse(least)).toMatchObject({
      services: [],
      propertySize: null,
      preferredDate: null,
      preferredTime: null,
      message: null,
    });
  });

  it("treats an empty time and an empty description as not given", () => {
    expect(
      enquirySchema.parse({ ...CONSULTATION, preferredTime: "", message: "  " }),
    ).toMatchObject({ preferredTime: null, message: null });
  });

  it("keeps each service once", () => {
    expect(
      enquirySchema.parse({ ...CONSULTATION, services: ["renovation", "renovation"] }).services,
    ).toEqual(["renovation"]);
  });

  it.each([
    ["requestType", { requestType: "booking" }, "Please choose what you would like to arrange."],
    ["propertySize", { propertySize: "huge" }, "Please choose one of the sizes offered."],
    ["preferredDate", { preferredDate: "" }, "Please choose a date to go with the time."],
    ["preferredDate", { preferredDate: "2027-02-31" }, "Please choose a date from the calendar."],
    ["preferredDate", { preferredDate: "soon" }, "Please choose a date from the calendar."],
    [
      "preferredDate",
      { preferredDate: dateInIndia() },
      "Please choose a date from tomorrow onwards.",
    ],
    [
      "preferredDate",
      { preferredDate: dateInIndia(MAX_DAYS_AHEAD + 1) },
      "Please choose a date within the next year.",
    ],
    [
      "preferredTime",
      { preferredTime: "25:00" },
      "Please enter a time like 10:30, or leave it empty.",
    ],
  ])("refuses an invalid %s with a message for the person", (path, change, message) => {
    const result = enquirySchema.safeParse({ ...CONSULTATION, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues.find((issue) => issue.path[0] === path)?.message).toBe(message);
  });

  it("refuses a service the studio does not offer", () => {
    expect(enquirySchema.safeParse({ ...CONSULTATION, services: ["plumbing"] }).success).toBe(
      false,
    );
  });

  it("names every problem at once, whichever rule found it", () => {
    const result = enquirySchema.safeParse({
      ...CONSULTATION,
      name: "",
      preferredDate: "",
      preferredContact: "phone",
      consent: false,
    });
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual([
      "consent",
      "name",
      "phone",
      "preferredDate",
    ]);
  });

  it("refuses appointment details on a plain enquiry", () => {
    const result = enquirySchema.safeParse({
      ...VALID,
      services: ["renovation"],
      propertySize: "under_500",
      preferredDate: dateInIndia(3),
    });
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual([
      "preferredDate",
      "propertySize",
      "services",
    ]);
  });

  it("answers a body that is not an object without failing", () => {
    for (const body of [null, "text", 3, []]) {
      expect(enquirySchema.safeParse(body).success).toBe(false);
    }
  });

  it("counts days in India, wherever the server is", () => {
    // 19:00 UTC on 3 December is 00:30 on 4 December in India.
    expect(dateInIndia(0, Date.UTC(2026, 11, 3, 19))).toBe("2026-12-04");
    expect(dateInIndia(1, Date.UTC(2026, 11, 3, 18))).toBe("2026-12-04");
  });
});

function fakes(options: { blocked?: boolean; failInsert?: boolean } = {}) {
  const stored: NewEnquiry[] = [];
  const seen = new Set<string>();
  const hits: [string, ThrottleRule][] = [];
  const checked: string[] = [];
  const repository = {
    insert(enquiry: NewEnquiry) {
      if (options.failInsert === true) return Promise.reject(new Error("database down"));
      if (seen.has(enquiry.submissionId)) return Promise.resolve({ stored: false });
      seen.add(enquiry.submissionId);
      stored.push(enquiry);
      return Promise.resolve({ stored: true });
    },
  };
  const throttles = {
    throttleBlockedUntil(key: string) {
      checked.push(key);
      return Promise.resolve(options.blocked === true ? new Date(Date.now() + 60_000) : null);
    },
    throttleHit(key: string, rule: ThrottleRule) {
      hits.push([key, rule]);
      return Promise.resolve(null);
    },
  };
  return { service: createEnquiryService(repository, throttles), stored, hits, checked };
}

describe("enquiry service", () => {
  const input = enquirySchema.parse(VALID);

  it("stores the enquiry, counts it against the address and gives its reference", async () => {
    const { service, stored, hits } = fakes();
    const receipt = await service.submit(input, { clientAddress: null });
    expect(receipt).toEqual({ reference: "E-3F9A21C0B4", stored: true });
    expect(stored).toEqual([
      {
        submissionId: SUBMISSION,
        name: "Asha Rao",
        email: "Asha@Example.in",
        projectType: "residential",
        location: "Pune",
        timeline: null,
        budget: null,
        preferredContact: "email",
        phone: null,
        message: VALID.message,
        requestType: "project_enquiry",
        services: [],
        propertySize: null,
        preferredDate: null,
        preferredTime: null,
      },
    ]);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.[1]).toEqual(ENQUIRY_THROTTLES.perAddress);
  });

  it("stores the same form once, however often it is sent, and counts it once", async () => {
    const { service, stored, hits } = fakes();
    const first = await service.submit(input, { clientAddress: null });
    const again = await service.submit(input, { clientAddress: null });
    expect(again).toEqual({ reference: first.reference, stored: false });
    expect(stored).toHaveLength(1);
    expect(hits).toHaveLength(1);
  });

  it("keys counters by a hash: no email or network address is ever stored in them", async () => {
    const { service, hits } = fakes();
    await service.submit(input, { clientAddress: "203.0.113.7" });
    expect(hits.map(([key]) => key)).toEqual([
      expect.stringMatching(/^enquiry:address:[0-9a-f]{32}$/),
      expect.stringMatching(/^enquiry:client:[0-9a-f]{32}$/),
    ]);
    expect(JSON.stringify(hits)).not.toMatch(/asha|example|203\.0/i);
  });

  it("counts one address however it is capitalised", async () => {
    const first = fakes();
    const second = fakes();
    await first.service.submit(input, { clientAddress: null });
    await second.service.submit(enquirySchema.parse({ ...VALID, email: "asha@example.IN" }), {
      clientAddress: null,
    });
    expect(first.hits[0]?.[0]).toBe(second.hits[0]?.[0]);
  });

  it("refuses a filled-in hidden field without storing anything", async () => {
    const { service, stored, hits } = fakes();
    await expect(
      service.submit(enquirySchema.parse({ ...VALID, website: "http://spam.example" }), {
        clientAddress: null,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(stored).toEqual([]);
    expect(hits).toEqual([]);
  });

  it("refuses a blocked address with a time to retry, without storing", async () => {
    const { service, stored } = fakes({ blocked: true });
    const error = await service
      .submit(input, { clientAddress: null })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAfterSeconds).toBeGreaterThan(0);
    expect(stored).toEqual([]);
  });

  it("does not use up the allowance when storing fails", async () => {
    const { service, hits } = fakes({ failInsert: true });
    await expect(service.submit(input, { clientAddress: null })).rejects.toThrow("database down");
    expect(hits).toEqual([]);
  });
});

describe("enquiries without a database", () => {
  it("answers 503 rather than pretending to accept the enquiry", async () => {
    const app = createApp({
      logger: createLogger("silent"),
      database: null,
      databaseRequired: false,
      isShuttingDown: () => false,
    });
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/enquiries`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:5173" },
        body: JSON.stringify(VALID),
      });
      expect(response.status).toBe(503);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        "SERVICE_UNAVAILABLE",
      );
    } finally {
      server.close();
    }
  });
});
