import { describe, expect, it } from "vitest";

import {
  createMailer,
  createResendMailer,
  MailDeliveryError,
  MailUnavailableError,
  type MailMessage,
} from "../src/lib/mailer.ts";

/*
 * The prepared email provider. Nothing here reaches the network: every test
 * supplies its own `fetch`.
 */

const KEY = "re_test_key_not_real";
const FROM = "Studio <enquiries@studio.example>";
const MESSAGE: MailMessage = {
  to: "inbox@studio.example",
  replyTo: "asha@example.in",
  subject: "New enquiry E-3F9A21C0B4",
  text: "A private message about a private home.",
  idempotencyKey: "0199-notification",
};

function provider(reply: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve().then(reply);
  }) as unknown as typeof globalThis.fetch;
  return { calls, mailer: createResendMailer({ apiKey: KEY, from: FROM, fetch }) };
}

const failure = async (promise: Promise<void>): Promise<Error> => {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("Expected the message to be refused.");
};

describe("the Resend transport", () => {
  it("posts one plain-text message, with its idempotency key, over https", async () => {
    const { calls, mailer } = provider(() => new Response('{"id":"x"}', { status: 200 }));
    await mailer.send(MESSAGE);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect(calls[0]?.init).toMatchObject({ method: "POST", redirect: "error" });
    expect(calls[0]?.init.headers).toEqual({
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
      "idempotency-key": "0199-notification",
    });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      from: FROM,
      to: ["inbox@studio.example"],
      subject: MESSAGE.subject,
      text: MESSAGE.text,
      reply_to: "asha@example.in",
    });
  });

  it("leaves out what a message does not have", async () => {
    const { calls, mailer } = provider(() => new Response("{}", { status: 200 }));
    await mailer.send({ to: "a@example.in", subject: "Hello", text: "Text" });
    expect(Object.keys(JSON.parse(calls[0]?.init.body as string) as object)).not.toContain(
      "reply_to",
    );
    expect(Object.keys(calls[0]?.init.headers as object)).not.toContain("idempotency-key");
  });

  it.each([
    [401, "refused"],
    [403, "refused"],
    [429, "busy"],
  ] as const)(
    "treats %i as email being unavailable (%s), not as a bad message",
    async (status, reason) => {
      const { mailer } = provider(() => new Response("{}", { status }));
      const error = await failure(mailer.send(MESSAGE));
      expect(error).toBeInstanceOf(MailUnavailableError);
      expect((error as MailUnavailableError).reason).toBe(reason);
    },
  );

  it.each([400, 409, 422, 500, 503])("reports %i by its status only", async (status) => {
    const { mailer } = provider(
      () => new Response(`{"message":"rejected: ${MESSAGE.text}"}`, { status }),
    );
    const error = await failure(mailer.send(MESSAGE));
    expect(error).toBeInstanceOf(MailDeliveryError);
    expect(error.name).toBe(`MailDeliveryError:${status}`);
  });

  it("reports an outage or a timeout, never the cause's own text", async () => {
    const offline = provider(() => Promise.reject(new TypeError(`connect failed for ${KEY}`)));
    expect((await failure(offline.mailer.send(MESSAGE))).name).toBe("MailDeliveryError:network");
    const slow = provider(() => Promise.reject(new DOMException("too slow", "TimeoutError")));
    expect((await failure(slow.mailer.send(MESSAGE))).name).toBe("MailDeliveryError:timeout");
  });

  it("never puts the key, the message or the people in it into an error", async () => {
    for (const reply of [
      () => new Response(JSON.stringify(MESSAGE), { status: 422 }),
      () => new Response(KEY, { status: 401 }),
      () => Promise.reject(new Error(`${KEY} ${MESSAGE.text}`)),
    ]) {
      const error = await failure(provider(reply).mailer.send(MESSAGE));
      const shown = `${error.name} ${error.message} ${error.stack ?? ""} ${JSON.stringify(error)}`;
      for (const secret of [KEY, MESSAGE.text, MESSAGE.to, "asha@example.in"]) {
        expect(shown).not.toContain(secret);
      }
      expect(error.cause).toBeUndefined();
    }
  });
});

describe("createMailer", () => {
  it("builds exactly the transport the configuration names", () => {
    expect(createMailer({ transport: "disabled" }).transport).toBe("disabled");
    expect(createMailer({ transport: "outbox", outboxDir: "/nowhere" }).transport).toBe("outbox");
    expect(
      createMailer({ transport: "resend", resend: { apiKey: KEY, from: FROM } }).transport,
    ).toBe("resend");
  });

  it("sends nothing when disabled", async () => {
    const error = await failure(createMailer({ transport: "disabled" }).send(MESSAGE));
    expect((error as MailUnavailableError).reason).toBe("not_configured");
  });
});
