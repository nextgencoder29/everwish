import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";

/**
 * Anti-abuse helpers for the wish form, signed with a key derived from the
 * server-only Supabase secret (it never reaches the browser).
 *
 * Form token: when the wish page renders, the server signs "this form, for this
 * tree, was shown at time T". On submit we check the signature and the age:
 * people need a few seconds to write a wish; scripts posting straight away, or
 * replaying a token from days ago, are refused.
 *
 * Client hash: the visitor's IP address, HMAC'd, so the database can rate-limit
 * per address without ever storing one.
 */
export const MIN_FORM_AGE_MS = 2_000;
export const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;

const key = (purpose: string) => createHmac("sha256", serverEnv().SUPABASE_SECRET_KEY).update(`everwish:${purpose}`).digest();
const sign = (payload: string) => createHmac("sha256", key("wish-form")).update(payload).digest("base64url");

export function issueFormToken(slug: string, now = Date.now()): string {
  return `${now}.${sign(`${slug}.${now}`)}`;
}

export type TokenCheck = "ok" | "invalid" | "too_fast" | "expired";

export function checkFormToken(token: string, slug: string, now = Date.now()): TokenCheck {
  const [issued, signature, ...rest] = token.split(".");
  if (rest.length || !issued || !signature || !/^\d{13}$/.test(issued)) return "invalid";
  const expected = Buffer.from(sign(`${slug}.${issued}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";
  const age = now - Number(issued);
  if (age < MIN_FORM_AGE_MS) return "too_fast";
  if (age > MAX_FORM_AGE_MS) return "expired";
  return "ok";
}

/** HMAC of the client address (64 hex chars), or null when the address is unknown. */
export function clientHash(ip: string | null | undefined): string | null {
  const address = ip?.trim();
  if (!address) return null;
  return createHmac("sha256", key("client-address")).update(address).digest("hex");
}

/** The first address in x-forwarded-for (set by the hosting proxy), else x-real-ip. */
export function clientAddress(headers: Pick<Headers, "get">): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || null;
}
