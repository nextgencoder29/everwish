/**
 * Maps Supabase Auth error codes to user-facing copy.
 * Copy is functional placeholder text until the owner's designs specify wording.
 */
const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match.",
  email_not_confirmed: "Please confirm your email first. Check your inbox for the link.",
  user_already_exists: "An account with this email already exists. Try signing in.",
  weak_password: "Choose a stronger password with letters and numbers.",
  same_password: "Your new password must be different from the old one.",
  over_email_send_rate_limit: "Too many emails sent. Please wait a minute and try again.",
  over_request_rate_limit: "Too many attempts. Please wait a minute and try again.",
  otp_expired: "This link has expired. Please request a new one.",
  session_not_found: "Your session has expired. Please sign in again.",
  provider_disabled: "This sign-in method is not available right now.",
  signup_disabled: "New sign-ups are currently closed.",
};

// An email link opened in a different browser from the one that asked for it.
const OTHER_BROWSER =
  "Please open this link in the same browser you used to sign up or ask for it. If you were confirming your email, it's confirmed: you can sign in now.";
for (const code of ["pkce_code_verifier_not_found", "bad_code_verifier", "flow_state_not_found", "flow_state_expired", "exchange_failed"]) {
  MESSAGES[code] = OTHER_BROWSER;
}

export const GENERIC_AUTH_ERROR = "Something went wrong. Please try again.";

export function authErrorMessage(error: { code?: string | null; message?: string } | null | undefined): string {
  if (!error) return GENERIC_AUTH_ERROR;
  return (error.code && MESSAGES[error.code]) || GENERIC_AUTH_ERROR;
}
