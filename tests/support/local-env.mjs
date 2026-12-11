/**
 * Supabase keys for the tests, read from the environment or `.env.local` (the
 * same file the app uses). Nothing is hardcoded: run `npx supabase status` and
 * copy the local keys into `.env.local` (see README → Local development).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function fromFile() {
  try {
    const text = readFileSync(fileURLToPath(new URL("../../.env.local", import.meta.url)), "utf8");
    return Object.fromEntries(
      text
        .split("\n")
        .map((line) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line))
        .filter(Boolean)
        .map(([, k, v]) => [k, v.replace(/^(['"])(.*)\1$/, "$2")]),
    );
  } catch {
    return {};
  }
}

const file = fromFile();
const get = (name) => process.env[name] || file[name] || "";

function required(name) {
  const value = get(name);
  if (!value) throw new Error(`${name} is not set. Copy the local keys from \`npx supabase status\` into .env.local.`);
  return value;
}

export const SUPABASE_URL = get("NEXT_PUBLIC_SUPABASE_URL") || "http://127.0.0.1:54321";
export const SECRET = required("SUPABASE_SECRET_KEY");
export const PUBLISHABLE = required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
