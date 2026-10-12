// Real prizes (official tournaments): the prize card and its rules before joining, the winner's
// "Reclamar premio" — WhatsApp, then an identity check with Didit (cédula + selfie) — and the
// banner on Inicio while a prize is waiting. Entry is always free: playing for it is never a bet.
import { useEffect, useRef, useState } from 'react';
import { GiftIcon } from '@phosphor-icons/react';
import { useI18n } from '../i18n';
import { api } from '../lib/supabase';
import { claimOpen, type PrizeClaim } from '../lib/prizes';
import { useErrorText } from './common';
import { Sheet } from './MainScreen';

const locale = (lang: string) => (lang === 'es' ? 'es-DO' : 'en-US');

/** The prize itself: 1st (and 2nd), free entry. */
export function RealPrizeCard({ first, second }: { first: string; second?: string | null }) {
  const { t } = useI18n();
  return (
    <section className="real-prize" aria-label={t.prize.title}>
      <span className="rp-icon" aria-hidden><GiftIcon size={30} weight="fill" /></span>
      <div className="rp-body">
        <small>{t.prize.title}</small>
        <b>🥇 {first}</b>
        {second && <span>🥈 {second}</span>}
        <em>{t.prize.freeEntry}</em>
      </div>
    </section>
  );
}

/** The rules to accept before signing up (and what a guest has to do first). */
export function PrizeRules({ accepted, onAccept, guest }: { accepted: boolean; onAccept: (v: boolean) => void; guest: boolean }) {
  const { t } = useI18n();
  return (
    <section className="card prize-rules">
      <span className="label">{t.prize.rulesTitle}</span>
      <ul>{t.prize.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
      {guest ? (
        <p className="fine left people-only">🔒 {t.prize.guest}</p>
      ) : (
        <label className="tour-check">
          <input type="checkbox" checked={accepted} onChange={(e) => onAccept(e.target.checked)} /> {t.prize.accept}
        </label>
      )}
    </section>
  );
}

/** Inicio (and the tournament): a prize waiting for its winner. Nothing when there's none. */
export function PrizeBanner({ claims, onOpen }: { claims: PrizeClaim[]; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const c = claims.find(claimOpen);
  if (!c) return null;
  const action = c.status === 'verified' ? t.prize.bannerVerified : c.status === 'verifying' ? t.prize.bannerChecking : t.prize.bannerClaim;
  return (
    <button className={`prize-banner ${c.status}`} onClick={() => onOpen(c.id)}>
      <GiftIcon size={22} weight="fill" aria-hidden />
      <span><b>{t.prize.won}</b> {c.prize}</span>
      <em>{action}</em>
    </button>
  );
}

/** "Reclamar premio": where the claim stands and the next step. */
export function PrizeClaimSheet({ claim, autoCheck, onClose, onChanged }: {
  claim: PrizeClaim;
  /** Just back from Didit: ask for the decision straight away. */
  autoCheck?: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const [phone, setPhone] = useState(claim.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const deadline = new Date(claim.claim_by).toLocaleDateString(locale(lang), { day: 'numeric', month: 'long' });

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ url?: string }>('prize_claim_start', { id: claim.id, phone });
      if (r.url) location.href = r.url; // to Didit; it brings them back to /?premio=<id>
      else onChanged();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('prize_claim_check', { id: claim.id });
      setChecked(true);
      onChanged();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const asked = useRef(false);
  useEffect(() => {
    if (!autoCheck || asked.current || claim.status !== 'verifying') return;
    asked.current = true;
    void check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCheck, claim.status]);

  const canRetry = claim.status === 'pending' || (claim.status === 'rejected' && (claim.reject_reason === 'declined' || claim.reject_reason === 'no_birth_date'));
  return (
    <Sheet onClose={onClose} className="prize-sheet">
      <div className="ps-icon" aria-hidden><GiftIcon size={42} weight="fill" /></div>
      <h2>{claim.place === 1 ? t.prize.wonFirst : t.prize.wonSecond}</h2>
      <p className="ps-prize">{claim.prize}</p>
      <p className="fine">{claim.tournament}</p>

      {claim.status === 'verified' && <p className="ps-done" role="status">✓ {t.prize.verified.replace('{name}', claim.verified_name ?? '').replace('{phone}', claim.phone ?? '')}</p>}
      {claim.status === 'paid' && <p className="ps-done" role="status">✓ {t.prize.paid}</p>}
      {claim.status === 'expired' && <p className="error">{t.prize.expired}</p>}
      {claim.status === 'rejected' && <p className="error">{t.prize.rejected[claim.reject_reason ?? 'declined']}</p>}

      {claim.status === 'verifying' && (
        <>
          <p className="fine">{t.prize.checking}{claim.didit_status ? ` (${claim.didit_status})` : ''}</p>
          <button className="btn primary wide" disabled={busy} onClick={check}>{t.prize.checkNow}</button>
          {checked && <small className="fine">{t.prize.stillChecking}</small>}
          <button className="btn ghost wide" disabled={busy} onClick={start}>{t.prize.continue}</button>
        </>
      )}

      {canRetry && (
        <>
          <ol className="ps-steps">
            <li>
              <span>{t.prize.step1}</span>
              <input className="text-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="809 555 1234"
                value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t.prize.step1} />
            </li>
            <li><span>{t.prize.step2}</span></li>
          </ol>
          <button className="btn primary wide" disabled={busy || phone.replace(/\D/g, '').length < 10} onClick={start}>
            {busy ? '…' : t.prize.verify}
          </button>
          <small className="fine">{t.prize.deadline.replace('{date}', deadline)} · {t.prize.privacy}</small>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
