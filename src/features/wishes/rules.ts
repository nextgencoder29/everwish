import { z } from "zod";

/**
 * Wish rules shared by the form (instant feedback), the server action and, in
 * SQL, submit_wish (which enforces them again). Keep the three in step.
 */
export const NAME_MAX = 40;
export const MESSAGE_MAX = 2000;
export const MAX_LINKS = 2;
export const MAX_REPEAT = 24; // one character repeated 25+ times is spam

/** Same checks as public.wish_spam_reason in the database. */
export function spamReason(message: string): "TOO_MANY_LINKS" | "REPEATED_CHARACTERS" | null {
  const links = message.match(/(https?:\/\/|www\.)/gi)?.length ?? 0;
  if (links > MAX_LINKS) return "TOO_MANY_LINKS";
  if (new RegExp(`(.)\\1{${MAX_REPEAT},}`, "su").test(message)) return "REPEATED_CHARACTERS";
  return null;
}

const SPAM_COPY = {
  TOO_MANY_LINKS: `Please keep it to ${MAX_LINKS} links or fewer.`,
  REPEATED_CHARACTERS: "That's a lot of the same character in a row. Please shorten it.",
} as const;

/** The fields a visitor fills in. */
export const wishFormSchema = z
  .object({
    senderName: z.string().trim().max(NAME_MAX, `Your name can be at most ${NAME_MAX} characters.`),
    anonymous: z.boolean(),
    message: z
      .string()
      .trim()
      .min(1, "Please write your wish.")
      .max(MESSAGE_MAX, `Your wish can be at most ${MESSAGE_MAX} characters.`)
      .superRefine((text, ctx) => {
        const reason = spamReason(text);
        if (reason) ctx.addIssue({ code: "custom", message: SPAM_COPY[reason] });
      }),
    isPublic: z.boolean(),
    designId: z.string().min(1, "Please choose a card.").max(60),
    decorationId: z.string().min(1, "Please choose an ornament.").max(60),
  })
  .superRefine((v, ctx) => {
    if (!v.anonymous && !v.senderName) {
      ctx.addIssue({ code: "custom", path: ["senderName"], message: "Please enter your name, or send it anonymously." });
    }
  });

export type WishFormValues = z.input<typeof wishFormSchema>;

/** What the browser sends to the server action: the form plus anti-abuse fields. */
export const submitWishSchema = z.object({
  slug: z.string().regex(/^[2-9a-zA-Z]{6,16}$/),
  wish: wishFormSchema,
  /** One random id per wish being written: a retry or double click returns the first result. */
  submissionKey: z.uuid(),
  /** Signed by the server when the form was shown (see form-token.ts). */
  formToken: z.string().max(200),
  /** Honeypot: a field people never see. Bots fill it in. */
  website: z.string().max(500).optional(),
});

export type SubmitWishInput = z.input<typeof submitWishSchema>;

export type SubmitWishResult =
  | { ok: true; wishId: string; page: number; wishNumber: number; wishCount: number; replayed: boolean }
  | { ok: false; code: SubmitErrorCode; message: string; field?: keyof WishFormValues };

export type SubmitErrorCode =
  | "INVALID_INPUT"
  | "SESSION_REQUIRED"
  | "BOT_SUSPECTED"
  | "FORM_EXPIRED"
  | "TREE_NOT_FOUND"
  | "TREE_CLOSED"
  | "OWN_TREE"
  | "RATE_LIMITED"
  | "DUPLICATE_WISH"
  | "SPAM_DETECTED"
  | "INVALID_MESSAGE"
  | "INVALID_NAME"
  | "SIGNATURE_REQUIRED"
  | "INVALID_DECORATION"
  | "INVALID_DESIGN"
  | "ACCOUNT_SUSPENDED"
  | "UNKNOWN";

const COPY: Record<SubmitErrorCode, { message: string; field?: keyof WishFormValues }> = {
  INVALID_INPUT: { message: "Some details need another look." },
  SESSION_REQUIRED: { message: "We couldn't start your session. Please try again." },
  BOT_SUSPECTED: { message: "We couldn't send your wish. Please try again." },
  FORM_EXPIRED: { message: "This page was open for a long time. Please reload it and send your wish again." },
  TREE_NOT_FOUND: { message: "This tree doesn't exist anymore." },
  TREE_CLOSED: { message: "This tree isn't accepting wishes anymore." },
  OWN_TREE: { message: "You can't leave a wish on your own tree. Share it with friends instead!" },
  RATE_LIMITED: { message: "You've sent a lot of wishes in a short time. Please wait a few minutes and try again." },
  DUPLICATE_WISH: { message: "You've already hung this exact wish on this tree.", field: "message" },
  SPAM_DETECTED: { message: "This wish looks like spam (too many links or repeated characters).", field: "message" },
  INVALID_MESSAGE: { message: `Your wish needs 1 to ${MESSAGE_MAX} characters.`, field: "message" },
  INVALID_NAME: { message: `Your name can be at most ${NAME_MAX} characters.`, field: "senderName" },
  SIGNATURE_REQUIRED: { message: "Please enter your name, or send it anonymously.", field: "senderName" },
  INVALID_DECORATION: { message: "That ornament isn't available anymore. Please choose another.", field: "decorationId" },
  INVALID_DESIGN: { message: "That card isn't available anymore. Please choose another.", field: "designId" },
  ACCOUNT_SUSPENDED: { message: "Your account can't send wishes right now. Contact Everwish support if you think this is a mistake." },
  UNKNOWN: { message: "Something went wrong while sending your wish. Please try again." },
};

/** Database / server error code → the visitor-facing result. */
export function submitError(code: string): Extract<SubmitWishResult, { ok: false }> {
  const known = (code in COPY ? code : "UNKNOWN") as SubmitErrorCode;
  return { ok: false, code: known, ...COPY[known] };
}
