// Signing in with an email address and the 6-digit code sent to it: no password, and no link
// to tap (a link opens in whichever browser the mail app likes, not where the game is open).
// The same code keeps a guest's account: the address is added to the account they already have.
import { supabase, useAuthProviders } from './supabase';

/**
 * On since the game's mail service delivers to everybody (SETUP.md → "Entrar con correo").
 * Turn it off if that service stops: Supabase's own sender only reaches the project's team,
 * so players would see a button that cannot work.
 */
export const EMAIL_SIGNIN: boolean = true;

/** The preview gallery has no server to ask: it says whether the email screens show. */
let forced: boolean | null = null;
export const forceEmailSignIn = (on: boolean | null) => { forced = on; };

/** Does the game offer "Entrar con correo"? Switched on here and enabled in Supabase. */
export function useEmailSignIn(): boolean {
  const { email } = useAuthProviders();
  return forced ?? (EMAIL_SIGNIN && email);
}

/** Digits in the code: Supabase → Authentication → Sign In / Providers → Email → "Email OTP length". */
export const CODE_LENGTH = 6;
/** Supabase sends one code per address per minute. */
export const RESEND_SECONDS = 60;

/** `signin`: a new or returning player. `keep`: the guest account open on this phone gets the address. */
export type EmailUse = 'signin' | 'keep';

/**
 * Why a step didn't work, in the player's terms. `taken`: that address already has an account
 * (only when keeping a guest account). `failed`: anything else — the mail service, the server.
 */
export type EmailProblem = 'bad_email' | 'bad_code' | 'wait' | 'taken' | 'offline' | 'failed';

export const cleanEmail = (raw: string) => raw.trim().toLowerCase();

/** Good enough to send a code to: one @, a name before it, a dotted domain after it, no spaces. */
export function validEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/.test(email);
}

/** Slips of the thumb in the addresses most players have. A wrong letter here means the code never arrives. */
const DOMAIN_FIXES: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'gamil.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hormail.com': 'hotmail.com',
  'hotmil.com': 'hotmail.com', 'hotmail.co': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outllok.com': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yhaoo.com': 'yahoo.com',
  'iclou.com': 'icloud.com', 'icoud.com': 'icloud.com', 'iclod.com': 'icloud.com',
};
const ENDING_FIXES: [RegExp, string][] = [[/\.con$/, '.com'], [/\.cmo$/, '.com'], [/\.comm$/, '.com'], [/\.vom$/, '.com']];

/** "ana@gmial.com" → "ana@gmail.com". Null when the address looks fine; the player decides whether to take it. */
export function emailTypo(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at < 1) return null;
  let domain = email.slice(at + 1);
  for (const [bad, good] of ENDING_FIXES) domain = domain.replace(bad, good);
  domain = DOMAIN_FIXES[domain] ?? domain;
  const fixed = `${email.slice(0, at)}@${domain}`;
  return fixed === email ? null : fixed;
}

/** What was typed or pasted ("123 456", "Tu código: 123456") → the digits, no more than the code has. */
export const cleanCode = (raw: string) => raw.replace(/\D/g, '').slice(0, CODE_LENGTH);

/** Supabase's answer → what to tell the player. */
export function emailProblem(error: { code?: string; status?: number; name?: string }): EmailProblem {
  // No answer at all: no signal, or the request never left the phone.
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'offline';
  switch (error.code) {
    case 'email_exists': return 'taken';
    case 'otp_expired': return 'bad_code'; // wrong, used or too old: Supabase doesn't say which
    case 'validation_failed':
    case 'email_address_invalid': return 'bad_email';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return 'wait';
  }
  return error.status === 429 ? 'wait' : 'failed';
}

/** Sends the code. Null when it's on its way. */
export async function sendEmailCode(email: string, use: EmailUse): Promise<EmailProblem | null> {
  const { error } = use === 'keep'
    ? await supabase.auth.updateUser({ email })
    : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  return error ? emailProblem(error) : null;
}

/** Checks the code. Null when it was right: the player is in (or the guest account is now theirs for good). */
export async function checkEmailCode(email: string, token: string, use: EmailUse): Promise<EmailProblem | null> {
  const { error } = await supabase.auth.verifyOtp({ email, token, type: use === 'keep' ? 'email_change' : 'email' });
  if (error) return emailProblem(error);
  // The token in hand still says "guest" until it's renewed.
  if (use === 'keep') await supabase.auth.refreshSession().catch(() => {});
  return null;
}

/** "ana.perez@gmail.com" on a narrow phone: the name shortened, the domain whole (that's where slips hide). */
export function shortEmail(email: string, max = 26): string {
  if (email.length <= max) return email;
  const at = email.lastIndexOf('@');
  const domain = email.slice(at);
  const room = Math.max(3, max - domain.length - 1);
  return `${email.slice(0, room)}…${domain}`;
}
