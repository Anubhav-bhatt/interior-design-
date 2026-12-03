import { describe, expect, it } from "vitest";

import { ConfigError, loadConfig } from "../src/config/env.ts";

const DATABASE_URL = "postgresql://app_user:s3cret-value@127.0.0.1:5433/carpet_commerce_dev";

describe("email settings", () => {
  const resend = {
    DATABASE_URL,
    MAIL_TRANSPORT: "resend",
    RESEND_API_KEY: "re_test_key_not_real",
    MAIL_FROM: "Studio <enquiries@studio.example>",
  };

  it("send nothing in production unless a provider is chosen", () => {
    const config = loadConfig({
      DATABASE_URL,
      NODE_ENV: "production",
      PUBLIC_SITE_URL: "https://studio.example",
    });
    expect(config.mail.transport).toBe("disabled");
    expect(config.mail.settings).toEqual({ transport: "disabled" });
    expect(loadConfig({ DATABASE_URL }).mail.settings.transport).toBe("outbox");
  });

  it("accept a provider only with its key and a sender", () => {
    expect(loadConfig(resend).mail.settings).toEqual({
      transport: "resend",
      resend: { apiKey: "re_test_key_not_real", from: "Studio <enquiries@studio.example>" },
    });
    expect(loadConfig({ ...resend, MAIL_FROM: "enquiries@studio.example" }).mail.transport).toBe(
      "resend",
    );
    for (const name of ["RESEND_API_KEY", "MAIL_FROM"]) {
      expect(() => loadConfig({ ...resend, [name]: undefined })).toThrow(
        new RegExp(`${name}: Required when MAIL_TRANSPORT is resend`),
      );
    }
  });

  it("refuse a malformed key or sender by name, without echoing it", () => {
    for (const [name, value] of [
      ["RESEND_API_KEY", "sk_wrong_kind_of_key"],
      ["MAIL_FROM", "not an address"],
      ["MAIL_FROM", "Studio <a@b.example>\r\nBcc: everyone@example.in"],
    ] as const) {
      let message = "";
      try {
        loadConfig({ ...resend, [name]: value });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain(name);
      expect(message).not.toContain(value);
    }
  });
});

describe("loadConfig", () => {
  it("applies defaults when only the required variables are set", () => {
    const config = loadConfig({ DATABASE_URL });

    expect(config).toMatchObject({
      env: "development",
      host: "127.0.0.1",
      port: 3001,
      logLevel: "info",
      databaseRequired: true,
      shutdownTimeoutMs: 10_000,
    });
    expect(config.database).toMatchObject({ url: DATABASE_URL, poolMax: 10 });
  });

  it("coerces numeric and boolean variables from strings", () => {
    const config = loadConfig({
      DATABASE_URL,
      PORT: "4100",
      DATABASE_POOL_MAX: "4",
      DATABASE_REQUIRED: "false",
    });

    expect(config.port).toBe(4100);
    expect(config.database?.poolMax).toBe(4);
    expect(config.databaseRequired).toBe(false);
  });

  it("requires DATABASE_URL when the database is mandatory", () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({ DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
  });

  it("allows running without a database only when explicitly not required", () => {
    const config = loadConfig({ DATABASE_REQUIRED: "false" });

    expect(config.database).toBeNull();
    expect(config.databaseRequired).toBe(false);
  });

  it("rejects out-of-range and malformed values, naming each variable", () => {
    expect(() => loadConfig({ DATABASE_URL, PORT: "70000" })).toThrow(/PORT/);
    expect(() => loadConfig({ DATABASE_URL, NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
    expect(() => loadConfig({ DATABASE_URL: "mysql://u:p@localhost/db" })).toThrow(/DATABASE_URL/);
  });

  it("never includes variable values in the error message", () => {
    const badUrl = "postgresql://app_user:s3cret-value@127.0.0.1:not-a-port/db";
    let message = "";
    try {
      loadConfig({ DATABASE_URL: badUrl, PORT: "abc" });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("s3cret-value");
    expect(message).not.toContain("app_user");
  });
});
