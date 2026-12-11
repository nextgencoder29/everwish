import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SMTPServer } from "smtp-server";
import type { AddressInfo } from "node:net";

vi.mock("server-only", () => ({}));

/** A real SMTP server on localhost that requires a login, like Gmail does. */
type Received = { user?: string; from?: string; to: string[]; raw: string };
const received: Received[] = [];
let server: SMTPServer;
let port = 0;

beforeAll(async () => {
  server = new SMTPServer({
    secure: false,
    disabledCommands: ["STARTTLS"],
    allowInsecureAuth: true,
    authMethods: ["PLAIN", "LOGIN"],
    onAuth(auth, _session, cb) {
      if (auth.username === "everwish.app@gmail.com" && auth.password === "abcdefghijklmnop") cb(null, { user: auth.username });
      else cb(new Error("535 Invalid login"));
    },
    onData(stream, session, cb) {
      let raw = "";
      stream.on("data", (c: Buffer) => (raw += c.toString()));
      stream.on("end", () => {
        received.push({
          user: session.user as string | undefined,
          from: session.envelope.mailFrom ? session.envelope.mailFrom.address : undefined,
          to: session.envelope.rcptTo.map((r) => r.address),
          raw,
        });
        cb();
      });
    },
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const KEYS = ["RESEND_API_KEY", "EMAIL_FROM", "SMTP_USER", "SMTP_PASSWORD", "SMTP_HOST", "SMTP_PORT"] as const;
afterEach(() => {
  for (const k of KEYS) delete process.env[k];
  received.length = 0;
});
function smtpEnv(password = "abcd efgh ijkl mnop") {
  Object.assign(process.env, { SMTP_USER: "everwish.app@gmail.com", SMTP_PASSWORD: password, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port) });
}

const mail = { to: "owner@example.com", subject: "A new wish on your tree", text: "Someone hung a wish.", html: "<p>Someone hung a wish.</p>", ids: ["n1"] };

describe("email driver", async () => {
  const { isEmailConfigured, sendEmail } = await import("@/features/notifications/email-driver");

  it("is off until a provider is set", async () => {
    expect(isEmailConfigured()).toBe(false);
    expect(await sendEmail(mail)).toEqual({ ok: false, error: "EMAIL_NOT_CONFIGURED" });
    process.env.SMTP_USER = "everwish.app@gmail.com"; // a login without a password is not enough
    expect(isEmailConfigured()).toBe(false);
  });

  it("sends through SMTP with a Gmail-style login (app password spaces ignored), from the Gmail address", async () => {
    smtpEnv();
    expect(isEmailConfigured()).toBe(true);
    expect(await sendEmail(mail)).toEqual({ ok: true });
    expect(received).toHaveLength(1);
    const [m] = received;
    expect(m.user).toBe("everwish.app@gmail.com");
    expect(m.from).toBe("everwish.app@gmail.com");
    expect(m.to).toEqual(["owner@example.com"]);
    expect(m.raw).toMatch(/^From: Everwish <everwish\.app@gmail\.com>/m);
    expect(m.raw).toMatch(/^Subject: A new wish on your tree/m);
    expect(m.raw).toContain("Someone hung a wish.");
  });

  it("uses EMAIL_FROM as the display sender when set", async () => {
    smtpEnv();
    process.env.EMAIL_FROM = "Everwish Wishes <everwish.app@gmail.com>";
    expect(await sendEmail(mail)).toEqual({ ok: true });
    expect(received[0].raw).toMatch(/^From: Everwish Wishes <everwish\.app@gmail\.com>/m);
  });

  it("reports a wrong password without leaking it", async () => {
    smtpEnv("wrongpassword123");
    const result = await sendEmail(mail);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("wrongpassword123");
    expect(received).toHaveLength(0);
  });

  it("prefers Resend when it is fully set up", async () => {
    smtpEnv();
    Object.assign(process.env, { RESEND_API_KEY: "re_test_0123456789", EMAIL_FROM: "Everwish <hi@example.com>" });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    expect(await sendEmail(mail)).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.resend.com/emails");
    expect(received).toHaveLength(0);
    fetchMock.mockRestore();
  });
});
