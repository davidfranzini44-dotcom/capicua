// "Entrar con correo": type your address, get a code by email, type it — you're in. No password.
// The same two steps keep a guest's account (SaveAccountSheet): the address joins the account
// they already have, so their level and chelitos stay.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../i18n';
import {
  checkEmailCode, cleanCode, cleanEmail, CODE_LENGTH, emailTypo, RESEND_SECONDS, sendEmailCode, shortEmail,
  validEmail, type EmailProblem, type EmailUse,
} from '../lib/emailSignIn';
import { Sheet } from './MainScreen';

export interface EmailFormStart {
  email?: string;
  step?: 'email' | 'code';
  code?: string;
  problem?: EmailProblem;
  /** Seconds left before another code can be asked for. */
  wait?: number;
}

/**
 * The two steps. `use`: signing in, or keeping the guest account that's open. When the address
 * already has an account, a guest is offered to enter that one instead (their guest games stay behind).
 */
export function EmailCodeForm({ use, onDone, send = sendEmailCode, check = checkEmailCode, start }: {
  use: EmailUse;
  /**
   * The code was right. `keep`: the guest account is now theirs for good. `signin`: they're in
   * another account (the new session moves the app on by itself).
   */
  onDone?: (as: EmailUse) => void;
  /** How the form reaches Supabase (the preview gallery passes stand-ins). */
  send?: typeof sendEmailCode;
  check?: typeof checkEmailCode;
  /** The preview gallery: open on a given step. */
  start?: EmailFormStart;
}) {
  const { t } = useI18n();
  const e = t.email;
  const [mode, setMode] = useState<EmailUse>(use);
  const [step, setStep] = useState<'email' | 'code'>(start?.step ?? 'email');
  const [typed, setTyped] = useState(start?.email ?? '');
  const [code, setCode] = useState(start?.code ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<EmailProblem | null>(start?.problem ?? null);
  /** The last code that went out: to whom, for what, and when another may follow. */
  const [sent, setSent] = useState<{ email: string; mode: EmailUse; until: number } | null>(
    start?.step === 'code' ? { email: cleanEmail(start.email ?? ''), mode: use, until: Date.now() + (start.wait ?? 0) * 1000 } : null);
  const [now, setNow] = useState(Date.now());
  const tried = useRef('');

  const email = cleanEmail(typed);
  const typo = step === 'email' && validEmail(email) ? emailTypo(email) : null;
  const wait = sent ? Math.max(0, Math.ceil((sent.until - now) / 1000)) : 0;

  useEffect(() => {
    if (!sent || sent.until <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [sent]);

  const sendTo = async (to: string, as: EmailUse) => {
    // The code that went out a moment ago still works: asking again would only be refused.
    if (sent && sent.email === to && sent.mode === as && sent.until > Date.now()) return setStep('code');
    setBusy(true);
    setProblem(null);
    const failed = await send(to, as);
    setBusy(false);
    if (failed) return setProblem(failed);
    setSent({ email: to, mode: as, until: Date.now() + RESEND_SECONDS * 1000 });
    setNow(Date.now());
    setCode('');
    tried.current = '';
    setStep('code');
  };

  const verify = async (digits: string) => {
    if (busy || digits.length !== CODE_LENGTH) return;
    tried.current = digits;
    setBusy(true);
    setProblem(null);
    const failed = await check(email, digits, mode);
    setBusy(false);
    if (failed) return setProblem(failed);
    onDone?.(mode);
  };

  const typeCode = (raw: string) => {
    const digits = cleanCode(raw);
    setCode(digits);
    if (problem) setProblem(null);
    // The last digit typed, pasted or filled in by the phone: check it right away (each code once).
    if (digits.length === CODE_LENGTH && digits !== tried.current) void verify(digits);
  };

  const submitEmail = (ev: FormEvent) => {
    ev.preventDefault();
    if (busy || !validEmail(email)) return;
    void sendTo(email, mode);
  };
  const submitCode = (ev: FormEvent) => {
    ev.preventDefault();
    void verify(code);
  };
  /** That address has an account already: leave the guest account and enter that one. */
  const enterThat = () => {
    setMode('signin');
    setProblem(null);
    void sendTo(email, 'signin');
  };

  const why = (p: EmailProblem) =>
    p === 'failed' ? (step === 'email' ? e.problems.send_failed : e.problems.check_failed) : p === 'taken' ? e.taken : e.problems[p];

  // Each step is its own form (the keys): the field of the new step is a new field, so it takes the cursor.
  if (step === 'email') {
    return (
      <form key="email" className="name-editor email-form" onSubmit={submitEmail} noValidate>
        <label className="label" htmlFor="email-address">{e.yourEmail}</label>
        <input id="email-address" className="text-input email-input" type="email" inputMode="email" autoComplete="email"
          autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send" autoFocus maxLength={254}
          placeholder={e.placeholder} value={typed} aria-invalid={problem === 'bad_email'} aria-describedby="email-status"
          onChange={(ev) => { setTyped(ev.target.value); if (problem) setProblem(null); }} />
        {typo && (
          <div className="name-suggest">
            <small>{e.didYouMean}</small>
            <button type="button" onClick={() => setTyped(typo)}>{shortEmail(typo)}</button>
          </div>
        )}
        {problem && <p id="email-status" className="name-status bad" role="alert">{why(problem)}</p>}
        {problem === 'taken' ? (
          <>
            <p className="fine">{e.takenNote}</p>
            <button type="button" className="btn primary big-btn" disabled={busy} onClick={enterThat}>{busy ? '…' : e.enterThat}</button>
          </>
        ) : (
          <button type="submit" className="btn primary big-btn" disabled={busy || !validEmail(email)}>{busy ? '…' : e.send}</button>
        )}
        <p className="fine">{e.how.replace('{n}', String(CODE_LENGTH))}</p>
      </form>
    );
  }

  return (
    <form key="code" className="name-editor email-form" onSubmit={submitCode} noValidate>
      <p className="email-sent">{e.sentTo} <b title={email}>{shortEmail(email)}</b></p>
      <input className="text-input code-input big email-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" enterKeyHint="done" autoFocus
        aria-label={e.codeLabel.replace('{n}', String(CODE_LENGTH))} placeholder={'•'.repeat(CODE_LENGTH)} value={code}
        aria-invalid={problem === 'bad_code'} aria-describedby="email-status" onChange={(ev) => typeCode(ev.target.value)} />
      {problem && <p id="email-status" className="name-status bad" role="alert">{why(problem)}</p>}
      <button type="submit" className="btn primary big-btn" disabled={busy || code.length !== CODE_LENGTH}>
        {busy ? '…' : mode === 'keep' ? t.saveAccount : e.enter}
      </button>
      <div className="email-links">
        <button type="button" className="link-btn" disabled={busy || wait > 0} onClick={() => void sendTo(email, mode)}>
          {wait > 0 ? e.resendIn.replace('{s}', String(wait)) : e.resend}
        </button>
        <button type="button" className="link-btn" disabled={busy} onClick={() => { setProblem(null); setStep('email'); }}>{e.change}</button>
      </div>
      <p className="fine">{e.spam}</p>
    </form>
  );
}

/** A guest keeps their account: with Google, or with their email and a code. */
export function SaveAccountSheet({ onGoogle, onClose, start, send, check }: {
  onGoogle: () => void;
  onClose: () => void;
  /** The preview gallery: open on the email steps, or on the "saved" note. */
  start?: EmailFormStart & { view?: 'choose' | 'email' | 'saved' };
  send?: typeof sendEmailCode;
  check?: typeof checkEmailCode;
}) {
  const { t } = useI18n();
  const e = t.email;
  const [view, setView] = useState<'choose' | 'email' | 'saved'>(start?.view ?? 'choose');
  return (
    <Sheet onClose={onClose} className="save-sheet">
      <h2>👤 {view === 'saved' ? e.savedTitle : e.saveTitle}</h2>
      {view === 'saved' ? (
        <>
          <p className="fine">{e.saved}</p>
          <button className="btn primary wide" onClick={onClose}>{e.done}</button>
        </>
      ) : view === 'email' ? (
        <>
          {/* Entered an account that already had this address instead: nothing was saved, just close. */}
          <EmailCodeForm use="keep" onDone={(as) => (as === 'keep' ? setView('saved') : onClose())} start={start} send={send} check={check} />
          <button className="link-btn" onClick={() => setView('choose')}>← {t.back}</button>
        </>
      ) : (
        <>
          <p className="fine">{e.saveSub}</p>
          <button className="btn primary wide" onClick={onGoogle}>{e.withGoogle}</button>
          <button className="btn ghost wide" onClick={() => setView('email')}>{e.withEmail}</button>
        </>
      )}
    </Sheet>
  );
}
