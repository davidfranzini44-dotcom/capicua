// Reading a Didit identity decision for a real-prize claim: whether it's done and approved, the
// legal name, the document number and the date of birth. Same rules as Reparando: a Dominican
// cédula declined ONLY for being expired (liveness and face match passed) counts as approved until
// 2027 — the JCE extended expired cédulas. Pure functions: the game function does the I/O.
/* eslint-disable @typescript-eslint/no-explicit-any */

export const EXPIRED_GRACE_UNTIL = Date.UTC(2027, 0, 1);
export const ADULT_AGE = 18;

/** running: not finished yet · review: Didit is checking by hand · approved · declined. */
export type KycState = 'running' | 'review' | 'approved' | 'declined';

export interface KycResult {
  state: KycState;
  /** Didit's own word for it ("Approved", "Declined", "In Review"…). */
  status: string;
  /** Approved only thanks to the expired-cédula exception. */
  expiredOverride: boolean;
  name: string | null;
  documentNumber: string | null;
  /** YYYY-MM-DD */
  birthDate: string | null;
}

type J = Record<string, any>;
const text = (v: unknown): string | null => (v ? String(v).trim() || null : null);
const identity = (d: J): J =>
  d?.id_verification ?? d?.data?.id_verification ?? (Array.isArray(d?.id_verifications) ? d.id_verifications[0] : null) ?? {};

/** Didit sends YYYY-MM-DD; DD/MM/YYYY is accepted too. */
export function dateOf(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Whole years old on `now` (UTC). */
export function ageOn(birth: string, now: number): number {
  const [y, m, d] = birth.split('-').map(Number);
  const at = new Date(now);
  let age = at.getUTCFullYear() - y;
  if (at.getUTCMonth() + 1 < m || (at.getUTCMonth() + 1 === m && at.getUTCDate() < d)) age--;
  return age;
}

/** The only blocking problem is an expired Dominican document, and liveness (and face match) passed. */
export function isExpiredCedulaOnly(decision: J): boolean {
  const idvs: J[] = Array.isArray(decision?.id_verifications) ? decision.id_verifications : [identity(decision)].filter((x) => x && Object.keys(x).length);
  if (!idvs.length) return false;
  let sawExpired = false;
  for (const idv of idvs) {
    const country = String(idv?.issuing_state ?? '') || String(idv?.nationality ?? '');
    if (country !== 'DOM') return false;
    const warns: J[] = Array.isArray(idv?.warnings) ? idv.warnings : [];
    const errs = warns.filter((w) => String(w?.log_type).toLowerCase() === 'error').map((w) => String(w?.risk));
    if (errs.some((r) => r !== 'DOCUMENT_EXPIRED')) return false;
    if (errs.includes('DOCUMENT_EXPIRED')) sawExpired = true;
  }
  if (!sawExpired) return false;
  const liveness: J[] = Array.isArray(decision?.liveness_checks) ? decision.liveness_checks : [];
  const faces: J[] = Array.isArray(decision?.face_matches) ? decision.face_matches : [];
  return liveness.length > 0 && liveness.every((l) => String(l?.status) === 'Approved') && faces.every((f) => String(f?.status) === 'Approved');
}

export function readDecision(decision: unknown, now = Date.now()): KycResult {
  const d = (decision ?? {}) as J;
  const status = String(d?.status ?? d?.decision?.status ?? '').trim();
  const lower = status.toLowerCase();
  const running = ['not started', 'not_started', 'in progress', 'in_progress', 'pending', ''].includes(lower);
  let approved = ['approved', 'verified', 'success', 'completed'].includes(lower);
  let expiredOverride = false;
  if (!approved && !running && now < EXPIRED_GRACE_UNTIL && isExpiredCedulaOnly(d)) {
    approved = true;
    expiredOverride = true;
  }
  const state: KycState = approved ? 'approved' : running ? 'running' : lower.includes('review') ? 'review' : 'declined';
  const idv = identity(d);
  const derived = [idv.first_name, idv.last_name].filter(Boolean).join(' ').trim();
  return {
    state, status, expiredOverride,
    name: approved ? text(idv.full_name) ?? (derived || null) : null,
    documentNumber: approved ? text(idv.document_number) ?? text(idv.personal_number) : null,
    birthDate: approved ? dateOf(idv.date_of_birth ?? idv.birth_date ?? idv.dob) : null,
  };
}

/** The last 4 digits of a document number, for the admin to match an ID at payout. */
export const docLast4 = (doc: string) => doc.replace(/\D/g, '').slice(-4);

/** Phone for WhatsApp: digits only, 10 to 15 of them (a Dominican number is 10). Null when not a phone. */
export function cleanPhone(p: unknown): string | null {
  const digits = String(p ?? '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}
