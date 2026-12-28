// Noche de dominó: setting one (a sheet), its own screen (who's coming, «Me apunto», the link for
// the group, the table once it opens) and the line on the home screen.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { MoonStarsIcon } from '@phosphor-icons/react';
import type { Mode } from '../../supabase/functions/_shared/domino.ts';
import { MODES } from '../../supabase/functions/_shared/table.ts';
import { nightState } from '../../supabase/functions/_shared/night.ts';
import { useI18n, type Strings } from '../i18n';
import {
  nightDays, nightMoment, nightTimeOk, nightUrl, nightWhen, nightWhenShort, untilParts,
  type NightCard, type NightLook, type NightView,
} from '../lib/nights';
import type { Push } from '../lib/push';
import { useSeat } from '../lib/seating';
import { api, ApiError } from '../lib/supabase';
import { Avatar, useErrorText } from './common';
import { Sheet } from './MainScreen';
import { PushNudge } from './PushNudge';

/** "Faltan 2 días" / "Empieza en 14 min" / "¡Ya es la hora!" */
export function untilText(t: Strings, at: number, now: number): string {
  const u = untilParts(at, now);
  if (!u) return t.night.now;
  const n = String(u.n);
  if (u.unit === 'days') return t.night.inDays.replace('{n}', n);
  if (u.unit === 'hours') return t.night.inHours.replace('{n}', n);
  return t.night.inMinutes.replace('{n}', n);
}

const goingText = (t: Strings, n: number) => (n === 0 ? t.night.goingNone : n === 1 ? t.night.goingOne : t.night.going.replace('{n}', String(n)));

function useNow(everyMs: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

// ---------- setting one ----------

/** Name, how it's played, the day and the hour. `create` is the server call (the preview passes a stand-in). */
export function NightFormSheet({ onClose, onCreated, create = (settings) => api<{ code: string }>('night_create', { settings }) }: {
  onClose: () => void; onCreated: (code: string) => void;
  create?: (settings: { name: string; mode: Mode; startsAt: number }) => Promise<{ code: string }>;
}) {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const now = useNow(30_000);
  const days = nightDays(now);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode>('2v2');
  // Tonight when it's still early, otherwise tomorrow.
  const [day, setDay] = useState(() => (new Date().getHours() < 19 ? 0 : 1));
  const [time, setTime] = useState('20:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const at = nightMoment(days[day], time);
  const ok = nightTimeOk(at, now);
  const title = name.trim() || t.night.title;
  const dayLabel = (d: number, i: number) => (i === 0 ? t.night.today : i === 1 ? t.night.tomorrow
    : new Date(d).toLocaleDateString(lang === 'es' ? 'es-DO' : 'en-US', { weekday: 'short', day: 'numeric' }).replace('.', ''));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onCreated((await create({ name: title, mode, startsAt: nightMoment(days[day], time) })).code);
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };
  return (
    <Sheet onClose={onClose} className="night-form">
      <div className="night-moon" aria-hidden><MoonStarsIcon weight="fill" /></div>
      <h2>{t.night.newTitle}</h2>
      <p className="fine">{t.night.newSub}</p>
      <label className="label" htmlFor="night-name">{t.night.nameLbl}</label>
      <input id="night-name" className="text-input" maxLength={30} placeholder={t.night.title} value={name} onChange={(e) => setName(e.target.value)} />
      <label className="label">{t.modeLbl}</label>
      <div className="seg">
        {MODES.map((m) => <button key={m} className={m === mode ? 'on' : ''} onClick={() => setMode(m)}>{t.modes[m].short}</button>)}
      </div>
      <label className="label">{t.night.dayLbl}</label>
      <div className="night-days" role="radiogroup" aria-label={t.night.dayLbl}>
        {days.map((d, i) => (
          <button key={d} role="radio" aria-checked={i === day} className={i === day ? 'on' : ''} onClick={() => setDay(i)}>{dayLabel(d, i)}</button>
        ))}
      </div>
      <label className="label" htmlFor="night-time">{t.night.timeLbl}</label>
      <input id="night-time" className="text-input night-time" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
      <p className={`fine night-when-line ${ok ? '' : 'error'}`}>{ok ? `🌙 ${nightWhen(at, lang)}` : t.night.tooSoon}</p>
      {error && <p className="error">{error}</p>}
      <button className="btn primary wide" disabled={busy || !ok || title.length < 3} onClick={save}>{t.night.create}</button>
      <p className="fine">{t.night.free}</p>
    </Sheet>
  );
}

// ---------- the night's screen ----------

/**
 * `known`: the preview gallery hands the night over (nothing is asked of the server).
 * `push`: likewise, the device's answer about notifications.
 */
export function NightScreen({ code, uid, onBack, onRoom, known, push }: {
  code: string; uid: string; onBack: () => void; onRoom: (roomId: string) => void; known?: NightView | 'gone'; push?: Push;
}) {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const seat = useSeat();
  const now = useNow(15_000);
  const [night, setNight] = useState<NightView | 'gone' | null>(known ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(() => {
    if (known) return;
    api<NightView>('night_peek', { code })
      .then(setNight)
      .catch((e) => { if (e instanceof ApiError && e.code === 'night_not_found') setNight('gone'); });
  }, [code, known]);
  useEffect(() => {
    load();
    const id = setInterval(load, 20_000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);

  const frame = (body: ReactNode) => (
    <div className="screen night-screen">
      <div className="hub-top"><button className="link-btn back" onClick={onBack}>← {t.back}</button></div>
      {body}
    </div>
  );
  if (night === null) return frame(<p className="fine">{t.loading}</p>);
  if (night === 'gone') {
    return frame(<>
      <h2 className="screen-title">🌙 {t.night.title}</h2>
      <p className="fine">{t.night.notFound}</p>
      <button className="btn primary wide" onClick={onBack}>{t.back}</button>
    </>);
  }

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(errText(e)); }
    setBusy(false);
  };
  const answer = (going: boolean) => run(async () => setNight(await api<NightView>('night_answer', { code, going })));
  const walkIn = () => run(async () => {
    const r = await seat<{ roomId: string }>('night_open', { code });
    if (r) onRoom(r.roomId);
  });
  const cancel = () => run(async () => {
    await api('night_cancel', { code });
    setConfirmCancel(false);
    load();
    if (known) setNight({ ...night, cancelled: true });
  });

  // The clock here decides what shows; the server decides again when a button is pressed.
  const state = nightState(night.startsAt, now);
  const live = !night.cancelled && state !== 'over';
  const link = nightUrl(night.code);
  const shareText = `${t.night.shareText.replace('{name}', night.name).replace('{when}', nightWhen(night.startsAt, lang))} ${link}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ }
  };
  const table = night.table;
  const canSit = !!table && table.phase === 'lobby' && table.seated < table.seats;

  return frame(<>
    <section className={`night-card ${live ? '' : 'off'}`}>
      <div className="night-moon" aria-hidden><MoonStarsIcon weight="fill" /></div>
      <h2 className="night-name">{night.name}</h2>
      <p className="night-by">{night.isHost ? t.night.mine : t.night.by.replace('{host}', night.host)} · {t.modes[night.mode].short} · {t.free}</p>
      <p className="night-when">{nightWhen(night.startsAt, lang)}</p>
      {night.cancelled ? <p className="night-count bad">{t.night.cancelled}</p>
        : state === 'over' ? <p className="night-count bad">{t.night.over}</p>
        : <p className={`night-count ${state === 'open' ? 'on' : ''}`}>{untilText(t, night.startsAt, now)}</p>}
    </section>

    {live && state === 'open' && (
      <section className="night-table">
        <button className="btn primary wide big-btn" disabled={busy} onClick={walkIn}>
          {table ? t.night.enter : t.night.open}
        </button>
        <p className="fine">
          {!table ? t.night.openFirst
            : canSit ? t.night.seats.replace('{n}', String(table.seated)).replace('{m}', String(table.seats))
            : t.night.another}
        </p>
      </section>
    )}

    <section className="night-people">
      <h3>{goingText(t, night.going.length)}{night.declined > 0 && <small> · {t.night.declined.replace('{n}', String(night.declined))}</small>}</h3>
      {night.going.length > 0 && (
        <ul>
          {night.going.map((g) => (
            <li key={g.id} className={g.id === uid ? 'me' : ''}>
              <span className="night-face"><Avatar name={g.name} url={g.avatar} /></span>
              <span className="night-person">{g.name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>

    {live && !night.isHost && (
      <section className="night-answer">
        {night.me === null ? (
          <div className="night-answer-row">
            <button className="btn primary" disabled={busy} onClick={() => answer(true)}>✋ {t.night.imIn}</button>
            <button className="btn ghost" disabled={busy} onClick={() => answer(false)}>{t.night.cantGo}</button>
          </div>
        ) : (
          <p className="night-mine">
            <span>{night.me === 'going' ? `✅ ${t.night.youIn}` : t.night.youOut}</span>
            <button className="link-btn" disabled={busy} onClick={() => answer(night.me !== 'going')}>{night.me === 'going' ? t.night.cantGo : t.night.imIn}</button>
          </p>
        )}
      </section>
    )}

    {live && (
      <section className="night-share">
        <a className="btn wa wide" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">📲 {t.night.share}</a>
        <button className="btn ghost wide" onClick={copy}>{copied ? t.copied : t.copyLink}</button>
        {state === 'upcoming' && <p className="fine">{t.night.opensAt}</p>}
      </section>
    )}

    {live && (night.isHost || night.me === 'going') && <PushNudge uid={uid} where="night" why={t.night.nudge} push={push} />}
    {error && <p className="error">{error}</p>}

    {live && night.isHost && (
      confirmCancel ? (
        <section className="night-cancel">
          <p className="fine">{t.night.cancelAsk}</p>
          <div className="night-answer-row">
            <button className="btn danger" disabled={busy} onClick={cancel}>{t.night.cancelYes}</button>
            <button className="btn ghost" disabled={busy} onClick={() => setConfirmCancel(false)}>{t.night.keep}</button>
          </div>
        </section>
      ) : <button className="link-btn night-cancel-link" onClick={() => setConfirmCancel(true)}>{t.night.cancel}</button>
    )}
  </>);
}

// ---------- on the home screen ----------

/** The next night I set or said yes to: one line, straight to its screen. */
export function NightStrip({ nights, onOpen }: { nights: NightCard[]; onOpen: (code: string) => void }) {
  const { t, lang } = useI18n();
  const now = useNow(30_000);
  const next = nights.find((n) => nightState(n.startsAt, now) !== 'over');
  if (!next) return null;
  const open = nightState(next.startsAt, now) === 'open';
  return (
    <button className={`night-strip ${open ? 'open' : ''}`} onClick={() => onOpen(next.code)}>
      <MoonStarsIcon weight="fill" aria-hidden />
      <span className="night-strip-text">
        <b>{next.name}</b>
        <small>{open ? untilText(t, next.startsAt, now) : nightWhenShort(next.startsAt, lang)} · {goingText(t, next.going)}</small>
      </span>
      <em>{open ? t.night.enterShort : t.night.see} →</em>
    </button>
  );
}

// ---------- arriving by the link, not signed in ----------

/** What the link's welcome says (above the ways to sign in). `look`: undefined while asking, 'gone' when there's no such night. */
export function NightWelcome({ look }: { look: NightLook | null | undefined | 'gone' }) {
  const { t, lang } = useI18n();
  if (look === 'gone' || (look && (look.cancelled || look.state === 'over'))) {
    return (
      <section className="invite-welcome" aria-live="polite">
        <span className="invite-welcome-icon" aria-hidden>🌙</span>
        <h2>{look !== 'gone' ? look.name : t.night.title}</h2>
        <p className="bad">{look === 'gone' ? t.night.notFound : look.cancelled ? t.night.cancelled : t.night.over}</p>
      </section>
    );
  }
  return (
    <section className="invite-welcome" aria-live="polite">
      <span className="invite-welcome-icon" aria-hidden>🌙</span>
      <h2>{look?.host ? t.night.welcome.replace('{host}', look.host) : t.night.welcomePlain}</h2>
      {look === undefined && <p>{t.social.welcomeChecking}</p>}
      {look && (
        <>
          <p className="night-welcome-name">{look.name}</p>
          <div className="invite-welcome-facts">
            <span>{nightWhen(look.startsAt, lang)}</span>
            <span>{t.modes[look.mode as Mode]?.short ?? look.mode}</span>
            <span>{goingText(t, look.going)}</span>
          </div>
        </>
      )}
      <p>{t.night.welcomeEnter}</p>
    </section>
  );
}
