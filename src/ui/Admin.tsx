// Admin panel (emails listed in the `admins` table). Everything goes through the `game`
// edge function's admin_* actions, which re-check the admin list each call.
import { useCallback, useEffect, useState } from 'react';
import { levelFromXp } from '../../supabase/functions/_shared/table.ts';
import { useI18n } from '../i18n';
import { api, supabase } from '../lib/supabase';
import { Avatar, useErrorText } from './common';
import { SponsorsView } from './AdminSponsors';

type Section = 'stats' | 'users' | 'fair' | 'sponsors' | 'tables' | 'tournaments' | 'prizes' | 'ledger' | 'purchases';

interface Stats {
  players: number; guests: number; new_today: number; games_today: number; live_tables: number; in_queue: number;
  chips_total: number; house_side_bets: number; revenue_cents: number; revenue_today_cents: number; chests_today: number;
}
interface UserRow {
  id: string; display_name: string; chips: number; xp: number; games: number; wins: number;
  created_at: string; banned_until: string | null; ban_reason: string | null; email: string | null; guest: boolean;
  avatar_url?: string | null;
}
interface TableRow { id: string; code: string; kind: string; mode: string; stake: number; phase: string; created_at: string; seats: { seat: number; name: string; bot: boolean; away: boolean }[] }
interface TournamentAdminRow {
  id: string; code: string; name: string; mode: string; size: number; phase: string; seeding: string;
  starts_at: string | null; created_at: string; buy_in: number; host: string; entries: number;
  /** From a server with open tournaments (after 7ab6646). */
  visibility?: 'private' | 'public'; official?: boolean; featured?: boolean; prize?: number; announced_at?: string | null;
  real_prize?: string | null;
}
interface LedgerRow { delta: number; reason: string; note: string | null; created_at: string; display_name?: string }
interface PurchaseRow { pack: string; chips: number; amount_cents: number; status: string; created_at: string; display_name?: string; email?: string }
interface FairReport {
  id: string; name: string; banned_until: string | null; reports: number; reporters: number; reporters_7d: number;
  reasons: string[]; last_note: string | null; last_at: string;
}
interface FairPair {
  u1: string; u2: string; name1: string; name2: string; games: number; public_games: number; partners: number; partner_wins: number;
  wins1: number; wins2: number; staked: number; flags: string[];
}
interface FairLeaver { id: string; name: string; left_app: number; screenshots: number; seconds_away: number; games: number }
interface FairUser {
  fair: { reports: number; open_reports: number; left_7d: number; screenshots_7d: number; games_7d: number };
  reports: { reason: string; note: string | null; status: string; created_at: string; reporter: string }[];
  sameNetwork: { id: string; display_name: string }[];
}

const money = (cents: number) => `US$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });

/** The admin's last tab, so coming back from a tournament lands where they were. */
const remembered: { section: Section } = { section: 'stats' };

export function AdminScreen({ onExit, onTournament, onNewTournament }: {
  onExit: () => void; onTournament?: (id: string) => void; onNewTournament?: () => void;
}) {
  const { t } = useI18n();
  const [section, setSection] = useState<Section>(remembered.section);
  useEffect(() => { remembered.section = section; }, [section]);
  const [openUser, setOpenUser] = useState<string | null>(null);
  const tabs: [Section, string][] = [
    ['stats', t.admin.stats], ['users', t.admin.users], ['fair', t.admin.fair], ['sponsors', t.admin.sp.tab], ['tables', t.admin.tables],
    ['tournaments', t.tour.title], ['prizes', t.admin.prizes],
    ['ledger', t.admin.ledger], ['purchases', t.admin.purchases],
  ];
  return (
    <div className="admin">
      <header className="admin-head">
        <button className="link-btn back" onClick={onExit}>← {t.back}</button>
        <h1>🛡️ {t.admin.title}</h1>
      </header>
      <nav className="admin-tabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={section === id ? 'on' : ''} onClick={() => { setSection(id); setOpenUser(null); }}>{label}</button>
        ))}
      </nav>
      <main className="admin-body">
        {openUser ? <UserDetail key={openUser} id={openUser} onBack={() => setOpenUser(null)} onOpen={setOpenUser} />
          : section === 'stats' ? <StatsView />
          : section === 'users' ? <UsersView onOpen={setOpenUser} />
          : section === 'fair' ? <FairPlayView onOpen={setOpenUser} />
          : section === 'sponsors' ? <SponsorsView />
          : section === 'tables' ? <TablesView />
          : section === 'tournaments' ? <TournamentsAdminView onOpen={onTournament} onCreate={onNewTournament} />
          : section === 'prizes' ? <PrizesView onTournament={onTournament} />
          : section === 'ledger' ? <LedgerView />
          : <PurchasesView />}
      </main>
    </div>
  );
}

interface PrizeClaimRow {
  id: string; place: number; prize: string; status: string; reject_reason: string | null; phone: string | null;
  verified_name: string | null; doc_last4: string | null; expired_override: boolean; didit_status: string | null;
  claim_by: string; verified_at: string | null; paid_at: string | null; paid_note: string | null; created_at: string;
  tournament_id: string; tournament: string; player: string;
}

/**
 * Real prizes: the Didit key (so winners can verify), and every claim — verified ones to pay
 * first, with the legal name, the last 4 digits of the ID and the WhatsApp to arrange delivery.
 */
function PrizesView({ onTournament }: { onTournament?: (id: string) => void }) {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const kyc = useAdmin<{ configured: boolean }>('admin_kyc_status');
  const { data, error, reload } = useAdmin<PrizeClaimRow[]>('admin_prizes');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const act = async (id: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(id);
    setNote(null);
    try {
      await fn();
      if (done) setNote(done);
      reload();
      kyc.reload();
    } catch (e) {
      setNote(errText(e));
    } finally {
      setBusy(null);
    }
  };
  const saveKey = () => act('key', async () => { await api('admin_kyc_key', { key }); setKey(''); }, t.admin.kycSaved);
  const paid = (r: PrizeClaimRow) => {
    const ref = prompt(t.admin.claimPaidNote);
    if (ref === null) return;
    void act(r.id, () => api('admin_prize_paid', { id: r.id, note: ref }));
  };
  const day = (iso: string) => new Date(iso).toLocaleDateString(lang === 'es' ? 'es-DO' : 'en-US', { day: 'numeric', month: 'short' });
  if (error) return <p className="error">{error}</p>;
  return (
    <>
      <section className={`admin-card kyc-card ${kyc.data?.configured ? 'ok' : 'missing'}`}>
        <div>
          <b>🪪 {t.admin.kycTitle}</b>
          <small>{kyc.data?.configured ? t.admin.kycOn : t.admin.kycOff} {t.admin.kycHint}</small>
          <div className="kyc-key">
            <input className="text-input" type="password" autoComplete="off" placeholder={t.admin.kycPh} value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn primary" disabled={busy === 'key' || key.trim().length < 10} onClick={saveKey}>{t.admin.kycSave}</button>
          </div>
        </div>
      </section>
      <button className="btn ghost" onClick={reload}>↻ {t.refresh}</button>
      {note && <p className="note-ok">{note}</p>}
      {data?.length === 0 && <p className="fine">{t.admin.prizesNone}</p>}
      {data?.map((r) => (
        <div key={r.id} className={`admin-card prize-claim-row ${r.status}`}>
          <div>
            <b>{r.place === 1 ? '🥇' : '🥈'} {r.prize}</b>
            <small>
              <button className="link-btn inline" onClick={() => onTournament?.(r.tournament_id)}>{r.tournament}</button>
              {' · '}{r.player} · <em className={`claim-chip ${r.status}`}>{t.admin.claimStatus[r.status] ?? r.status}</em>
              {r.reject_reason && ` · ${t.prize.rejected[r.reject_reason] ?? r.reject_reason}`}
            </small>
            {r.verified_name && (
              <small>✓ {r.verified_name}{r.doc_last4 ? ` · ${t.admin.claimDoc.replace('{n}', r.doc_last4)}` : ''}{r.expired_override ? ` · ${t.admin.expiredOk}` : ''}</small>
            )}
            <small>
              {r.phone && <a href={`https://wa.me/${r.phone.length === 10 ? `1${r.phone}` : r.phone}`} target="_blank" rel="noreferrer">WhatsApp {r.phone}</a>}
              {r.phone && ' · '}
              {r.status === 'paid' && r.paid_at ? `✓ ${day(r.paid_at)}${r.paid_note ? ` · ${r.paid_note}` : ''}` : t.admin.claimDeadline.replace('{date}', day(r.claim_by))}
              {r.didit_status && r.status === 'verifying' ? ` · Didit: ${r.didit_status}` : ''}
            </small>
          </div>
          <div className="tour-admin-btns">
            {r.status === 'verifying' && (
              <button className="btn ghost" disabled={busy === r.id} onClick={() => act(r.id, () => api('prize_claim_check', { id: r.id }))}>{t.admin.claimCheck}</button>
            )}
            {r.status === 'verified' && <button className="btn primary" disabled={busy === r.id} onClick={() => paid(r)}>{t.admin.claimPaid}</button>}
          </div>
        </div>
      ))}
    </>
  );
}

function useAdmin<T>(action: string, payload: Record<string, unknown> = {}) {
  const errText = useErrorText();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(payload);
  const load = useCallback(() => {
    api<T>(action, JSON.parse(key)).then(setData).catch((e) => setError(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, key]);
  useEffect(load, [load]);
  return { data, error, reload: load };
}

function StatsView() {
  const { t } = useI18n();
  const { data: s, error, reload } = useAdmin<Stats>('admin_stats');
  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="fine">{t.loading}</p>;
  const cards: [string, string][] = [
    [t.admin.k.players, `${s.players.toLocaleString()} (${s.guests} ${t.admin.k.guests})`],
    [t.admin.k.newToday, s.new_today.toLocaleString()],
    [t.admin.k.gamesToday, s.games_today.toLocaleString()],
    [t.admin.k.live, `${s.live_tables} · ${s.in_queue} ${t.admin.k.queue}`],
    [t.admin.k.revenueToday, money(s.revenue_today_cents)],
    [t.admin.k.revenue, money(s.revenue_cents)],
    [t.admin.k.chips, s.chips_total.toLocaleString()],
    [t.admin.k.house, s.house_side_bets.toLocaleString()],
    [t.admin.k.chests, s.chests_today.toLocaleString()],
  ];
  return (
    <>
      <div className="kpi-grid">
        {cards.map(([label, value]) => <div key={label} className="kpi"><small>{label}</small><b>{value}</b></div>)}
      </div>
      <button className="btn ghost" onClick={reload}>↻ {t.refresh}</button>
    </>
  );
}

function UsersView({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const { data, error } = useAdmin<UserRow[]>('admin_users', { q: search });
  // Photos come straight from profiles (public to signed-in players), so moderation can see them at a glance.
  const [photos, setPhotos] = useState<Record<string, string | null>>({});
  const ids = data?.map((u) => u.id).join(',') ?? '';
  useEffect(() => {
    if (!ids) return;
    supabase.from('profiles').select('id, avatar_url').in('id', ids.split(',')).not('avatar_url', 'is', null)
      .then(({ data: rows }) => setPhotos(Object.fromEntries((rows ?? []).map((p) => [p.id, p.avatar_url]))));
  }, [ids]);
  return (
    <>
      <form className="join-row" onSubmit={(e) => { e.preventDefault(); setSearch(q); }}>
        <input className="text-input" placeholder={t.admin.searchPh} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary">{t.admin.search}</button>
      </form>
      {error && <p className="error">{error}</p>}
      <table className="admin-table">
        <thead><tr><th>{t.admin.col.player}</th><th>{t.admin.col.level}</th><th>🪙</th><th>{t.admin.col.games}</th></tr></thead>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id} onClick={() => onOpen(u.id)} className={u.banned_until ? 'banned' : ''}>
              <td className="admin-player">
                <span className="avatar"><Avatar name={u.display_name} url={photos[u.id]} /></span>
                <b>{u.display_name}</b>{u.guest && <em> · {t.admin.guest}</em>}{u.banned_until && <em> · ⛔</em>}
                <small>{u.email ?? '—'}</small>
              </td>
              <td>{levelFromXp(u.xp)}</td>
              <td>{Number(u.chips).toLocaleString()}</td>
              <td>{u.games} / {u.wins}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Cheat alerts: reports by player, pairs that play together suspiciously, who leaves the app. */
function FairPlayView({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const { data, error, reload } = useAdmin<{ reports: FairReport[]; suspects: FairPair[]; leavers: FairLeaver[] }>('admin_fairplay');
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="fine">{t.loading}</p>;
  const who = (id: string, name: string) => <button className="link-btn fair-name" onClick={() => onOpen(id)}>{name}</button>;
  return (
    <div className="fair-admin">
      <button className="btn ghost" onClick={reload}>↻ {t.refresh}</button>

      <h3 className="section-title">⚑ {t.admin.reports}</h3>
      {data.reports.length === 0 && <p className="fine">{t.admin.noReports}</p>}
      {data.reports.map((r) => (
        <div key={r.id} className={`admin-card fair-row ${r.reporters_7d >= 3 ? 'hot' : ''}`}>
          <div>
            {who(r.id, r.name)}{r.banned_until && new Date(r.banned_until).getTime() > Date.now() && ' ⛔'}
            {' '}· <b>{r.reports}</b> ({r.reporters} {t.admin.reporters})
            <small>{r.reasons.map((x) => t.fair.reasons[x] ?? x).join(', ')}{r.last_note && ` — “${r.last_note}”`}</small>
            <small>{when(r.last_at)}</small>
          </div>
        </div>
      ))}

      <h3 className="section-title">🕵️ {t.admin.suspects}</h3>
      {data.suspects.length === 0 && <p className="fine">{t.admin.noSuspects}</p>}
      {data.suspects.map((p) => (
        <div key={`${p.u1}${p.u2}`} className="admin-card fair-row">
          <div>
            {who(p.u1, p.name1)} + {who(p.u2, p.name2)}
            <span className="fair-flags">{p.flags.map((f) => <em key={f} className={`fair-flag ${f}`}>{t.admin.flags[f] ?? f}</em>)}</span>
            <small>
              {p.games} {t.admin.together}
              {p.partners > 0 && ` · ${p.partners} ${t.admin.asPartners} (${p.partner_wins} ${t.admin.partnerWins})`}
              {p.wins1 + p.wins2 > 0 && ` · ${p.name1} ${p.wins1}–${p.wins2} ${p.name2}`}
              {p.staked > 0 && ` · 🪙 ${p.staked.toLocaleString()} ${t.admin.staked}`}
            </small>
          </div>
        </div>
      ))}

      <h3 className="section-title">📵 {t.admin.leavers}</h3>
      {data.leavers.length === 0 && <p className="fine">{t.admin.noLeavers}</p>}
      {data.leavers.map((l) => (
        <div key={l.id} className="admin-card fair-row">
          <div>
            {who(l.id, l.name)}
            <small>
              {l.left_app} {t.admin.leftApp} · {l.screenshots} {t.admin.shots} · {Math.round(l.seconds_away / 60)} min {t.admin.away} · {l.games} {t.admin.gamesShort}
            </small>
          </div>
        </div>
      ))}
    </div>
  );
}

function UserDetail({ id, onBack, onOpen }: { id: string; onBack: () => void; onOpen: (id: string) => void }) {
  const [gone, setGone] = useState<string | null>(null);
  const { t } = useI18n();
  const errText = useErrorText();
  const { data, error, reload } = useAdmin<{ user: UserRow; ledger: LedgerRow[]; purchases: PurchaseRow[] } & Partial<FairUser>>('admin_user', { id });
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setMsg(null);
    try { await fn(); setMsg(done); reload(); } catch (e) { setMsg(errText(e)); }
  };
  if (gone) {
    return (
      <div className="admin-user">
        <button className="link-btn back" onClick={onBack}>← {t.admin.users}</button>
        <p className="note-ok">{gone}</p>
      </div>
    );
  }
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="fine">{t.loading}</p>;
  const u = data.user;
  const deleteUser = async () => {
    const typed = prompt(`${t.admin.deleteAsk} ${u.display_name}`);
    if (typed === null) return;
    setMsg(null);
    try {
      const r = await api<{ mode: 'deleted' | 'anonymized' }>('admin_delete_user', { userId: u.id, confirmName: typed });
      setGone(r.mode === 'deleted' ? t.admin.deleted : t.admin.anonymized);
    } catch (e) {
      setMsg(errText(e));
    }
  };
  const banned = u.banned_until && new Date(u.banned_until).getTime() > Date.now();
  return (
    <div className="admin-user">
      <button className="link-btn back" onClick={onBack}>← {t.admin.users}</button>
      <div className="admin-photo">
        <span className="avatar big"><Avatar name={u.display_name} url={u.avatar_url} /></span>
        {u.avatar_url && (
          <button className="btn ghost" onClick={() => confirm(t.admin.removePhotoConfirm) && act(async () => {
            const { error: e } = await supabase.rpc('admin_clear_avatar', { p_user: u.id });
            if (e) throw e;
          }, t.admin.done)}>🚫 {t.admin.removePhoto}</button>
        )}
      </div>
      <h2>{u.display_name} {u.guest && <em className="fine">({t.admin.guest})</em>}</h2>
      <p className="fine left">{u.email ?? '—'} · {t.admin.col.level} {levelFromXp(u.xp)} · {u.games} {t.admin.col.games} · {when(u.created_at)}</p>
      <p className="big-balance">🪙 {Number(u.chips).toLocaleString()}</p>
      {banned && <p className="error">⛔ {t.admin.bannedUntil} {u.banned_until === 'infinity' ? '∞' : when(u.banned_until!)} — {u.ban_reason}</p>}

      <section className="card">
        <h3>{t.admin.adjust}</h3>
        <div className="join-row">
          <input className="text-input" type="number" placeholder="+500 / -200" value={delta} onChange={(e) => setDelta(e.target.value)} />
        </div>
        <input className="text-input" placeholder={t.admin.notePh} value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn primary" disabled={!Number(delta) || !note.trim()}
          onClick={() => act(() => api('admin_adjust', { userId: u.id, delta: Math.trunc(Number(delta)), note }), t.admin.done)}>
          {t.admin.apply}
        </button>
      </section>

      <section className="card">
        <h3>{t.admin.ban}</h3>
        <div className="seg">
          <button onClick={() => act(() => api('admin_ban', { userId: u.id, hours: 24, reason: note || 'admin' }), t.admin.done)}>24h</button>
          <button onClick={() => act(() => api('admin_ban', { userId: u.id, hours: 168, reason: note || 'admin' }), t.admin.done)}>7d</button>
          <button onClick={() => confirm(t.admin.permConfirm) && act(() => api('admin_ban', { userId: u.id, hours: -1, reason: note || 'admin' }), t.admin.done)}>∞</button>
          <button className="on" disabled={!banned} onClick={() => act(() => api('admin_ban', { userId: u.id, hours: 0 }), t.admin.done)}>{t.admin.unban}</button>
        </div>
      </section>
      <section className="card admin-danger">
        <h3>🗑️ {t.admin.deleteUser}</h3>
        <p className="fine left">{t.admin.deleteHint}</p>
        <button className="btn danger" onClick={deleteUser}>{t.admin.deleteUser}</button>
      </section>
      {msg && <p className="note-ok">{msg}</p>}

      {data.fair && (
        <section className="card fair-user">
          <h3>🛡️ {t.admin.fairBlock}</h3>
          <p className="fine left">
            ⚑ {data.fair.reports} ({data.fair.open_reports} {t.admin.openReports}) · 📵 {data.fair.left_7d} {t.admin.leftApp}
            {' '}· 📸 {data.fair.screenshots_7d} {t.admin.shots} · {data.fair.games_7d} {t.admin.gamesShort}
          </p>
          {!!data.sameNetwork?.length && (
            <p className="fine left">
              🏠 {t.admin.sameNetwork}:{' '}
              {data.sameNetwork.map((o, i) => (
                <span key={o.id}>{i > 0 && ', '}<button className="link-btn fair-name" onClick={() => onOpen(o.id)}>{o.display_name}</button></span>
              ))}
            </p>
          )}
          {data.reports?.map((r, i) => (
            <p key={i} className={`fine left fair-report ${r.status}`}>
              {when(r.created_at)} · <b>{r.reporter}</b>: {t.fair.reasons[r.reason] ?? r.reason}{r.note && ` — “${r.note}”`}
            </p>
          ))}
          {data.fair.open_reports > 0 && (
            <div className="seg">
              <button onClick={() => act(() => api('admin_report_resolve', { userId: u.id, status: 'dismissed' }), t.admin.done)}>{t.admin.dismiss}</button>
              <button onClick={() => act(() => api('admin_report_resolve', { userId: u.id, status: 'actioned' }), t.admin.done)}>{t.admin.actioned}</button>
            </div>
          )}
        </section>
      )}

      <h3 className="section-title">{t.admin.ledger}</h3>
      <LedgerTable rows={data.ledger} />
      {data.purchases.length > 0 && (
        <>
          <h3 className="section-title">{t.admin.purchases}</h3>
          <PurchaseTable rows={data.purchases} />
        </>
      )}
    </div>
  );
}

function TablesView() {
  const { t } = useI18n();
  const errText = useErrorText();
  const { data, error, reload } = useAdmin<TableRow[]>('admin_tables');
  const close = async (r: TableRow) => {
    if (!confirm(`${t.admin.closeConfirm} ${r.code}?`)) return;
    try { await api('admin_close_table', { roomId: r.id }); reload(); } catch (e) { alert(errText(e)); }
  };
  if (error) return <p className="error">{error}</p>;
  return (
    <>
      <button className="btn ghost" onClick={reload}>↻ {t.refresh}</button>
      {data?.length === 0 && <p className="fine">{t.admin.noTables}</p>}
      {data?.map((r) => (
        <div key={r.id} className="admin-card">
          <div>
            <b>{r.code}</b> · {r.kind} · {r.mode} · {r.stake ? `🪙 ${r.stake}` : t.free} · <em>{r.phase}</em>
            <small>{r.seats.map((s) => `${s.name}${s.bot ? ' 🤖' : ''}${s.away ? ' 💤' : ''}`).join(', ')}</small>
          </div>
          <button className="btn ghost danger" onClick={() => close(r)}>{t.admin.close}</button>
        </div>
      ))}
    </>
  );
}

/**
 * Every tournament, the ones still to be played first: open one to edit it or fix its matches,
 * make an official one, pick which public ones show on the home screen, and tell everyone.
 */
function TournamentsAdminView({ onOpen, onCreate }: { onOpen?: (id: string) => void; onCreate?: () => void }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const { data, error, reload } = useAdmin<TournamentAdminRow[]>('admin_tournaments');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const act = async (id: string, fn: () => Promise<string | null | void>) => {
    setBusy(id);
    setNote(null);
    try {
      const msg = await fn();
      if (msg) setNote(msg);
      reload();
    } catch (e) {
      setNote(errText(e));
    } finally {
      setBusy(null);
    }
  };
  const feature = (r: TournamentAdminRow) => act(r.id, () => api('admin_tournament_feature', { id: r.id, featured: !r.featured }).then(() => null));
  const announce = (r: TournamentAdminRow) => confirm(t.tour.announceConfirm) && act(r.id, async () => {
    const res = await api<{ sent: number }>('admin_tournament_announce', { id: r.id });
    return t.tour.announceSent.replace('{n}', String(res.sent));
  });
  if (error) return <p className="error">{error}</p>;
  return (
    <>
      <div className="admin-actions">
        {onCreate && <button className="btn primary" onClick={onCreate}>{t.tour.createOfficial}</button>}
        <button className="btn ghost" onClick={reload}>↻ {t.refresh}</button>
      </div>
      <p className="fine">{t.tour.adminNote}</p>
      {note && <p className="note-ok">{note}</p>}
      {data?.length === 0 && <p className="fine">—</p>}
      {data?.map((r) => {
        const open = r.phase === 'lobby' && (!r.starts_at || new Date(r.starts_at).getTime() > Date.now());
        const pub = r.visibility === 'public';
        return (
          <div key={r.id} className={`admin-card tour-admin-row ${r.featured ? 'featured' : ''}`}>
            <div>
              <b>{r.name}</b> · {r.code} · {r.mode} · <em>{t.tour.phase[r.phase as 'lobby'] ?? r.phase}</em>
              <small>
                {r.official ? t.tour.officialBadge : t.tour.vis[r.visibility ?? 'private']}
                {r.real_prize && ` · ${t.admin.realPrizeChip}`}
                {r.featured && ` · ${t.tour.featuredChip}`}
                {' · '}{t.tour.seedChip[r.seeding] ?? r.seeding} · {r.entries}/{r.size} · {r.buy_in ? `🪙 ${r.buy_in.toLocaleString()}` : t.free}
                {r.prize ? ` · 🏅 ${r.prize.toLocaleString()}` : ''}
                {' · '}{r.official ? 'Capicúa' : `👑 ${r.host}`}{r.starts_at ? ` · 🕘 ${when(r.starts_at)}` : ''}
              </small>
            </div>
            <div className="tour-admin-btns">
              {onOpen && <button className="btn primary" onClick={() => onOpen(r.id)}>{t.tour.edit}</button>}
              {pub && (open || r.featured) && (
                <button className="btn ghost" disabled={busy === r.id} onClick={() => feature(r)}>{r.featured ? t.tour.unfeature : t.tour.feature}</button>
              )}
              {pub && open && (
                <button className="btn ghost" disabled={busy === r.id || !!r.announced_at} onClick={() => announce(r)}>
                  {r.announced_at ? t.tour.announced : t.tour.announce}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

function LedgerView() {
  const { data, error } = useAdmin<LedgerRow[]>('admin_ledger');
  if (error) return <p className="error">{error}</p>;
  return <LedgerTable rows={data ?? []} withName />;
}

function PurchasesView() {
  const { data, error } = useAdmin<PurchaseRow[]>('admin_purchases');
  if (error) return <p className="error">{error}</p>;
  return <PurchaseTable rows={data ?? []} withName />;
}

function LedgerTable({ rows, withName }: { rows: LedgerRow[]; withName?: boolean }) {
  return (
    <table className="admin-table compact">
      <tbody>
        {rows.map((l, i) => (
          <tr key={i}>
            <td><small>{when(l.created_at)}</small></td>
            {withName && <td>{l.display_name}</td>}
            <td>{l.reason}{l.note && <small>{l.note}</small>}</td>
            <td className={Number(l.delta) >= 0 ? 'up' : 'down'}>{Number(l.delta) >= 0 ? '+' : ''}{Number(l.delta).toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PurchaseTable({ rows, withName }: { rows: PurchaseRow[]; withName?: boolean }) {
  return (
    <table className="admin-table compact">
      <tbody>
        {rows.map((p, i) => (
          <tr key={i}>
            <td><small>{when(p.created_at)}</small></td>
            {withName && <td>{p.display_name}<small>{p.email}</small></td>}
            <td>{Number(p.chips).toLocaleString()} 🪙</td>
            <td>{money(p.amount_cents)}</td>
            <td><em>{p.status}</em></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
