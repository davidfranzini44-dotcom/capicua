// Saved friends: the list (with who's online), adding by code or from a
// player's card, inviting to a table or tournament, and the invite pop-up.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LEAVER_XP, levelFromXp } from '../../supabase/functions/_shared/table.ts';
import { useI18n } from '../i18n';
import { api, ApiError, type Profile } from '../lib/supabase';
import { getShowLastSeen, getTableNotices, setShowLastSeen, setTableNotices } from '../lib/presence';
import type { Push } from '../lib/push';
import { inviteKey, inviteStanding, useSocial, type Friend, type Invite, type InviteStanding, type InviteTarget, type Social } from '../lib/social';
import { useSeat, type MyTable } from '../lib/seating';
import { playSfx } from '../lib/sfx';
import { usePlayerStats, type PlayerStats } from '../lib/useRoom';
import { Avatar, useErrorText } from './common';
import { ProfileCard } from './ProfileCard';
import { Sheet } from './MainScreen';
import { BellIcon, CheckIcon, ClockIcon, EyeIcon, HandshakeIcon, ShareNetworkIcon, TrophyIcon, UserPlusIcon, UsersThreeIcon, XIcon } from '@phosphor-icons/react';
import { PATIO } from '../lib/skin';
import { Chair } from './patio';
import './social.css';

/** Online friends first, then by name. */
function sorted(s: Social, list: Friend[]) {
  const rank = (f: Friend) => (s.online.get(f.id) === 'online' ? 0 : s.online.has(f.id) ? 1 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/**
 * A friend's profile card. It opens at once with what the list already knows
 * (name, photo, level); the record fills in as soon as it has loaded.
 */
function FriendProfile({ friend, s, onClose, onQuickInvite, onWatch }: {
  friend: Friend; s: Social; onClose: () => void; onQuickInvite: (f: Friend) => void; onWatch?: (f: Friend) => void;
}) {
  const { t } = useI18n();
  const loaded = usePlayerStats([friend.id])[friend.id];
  const stats: PlayerStats = loaded ?? {
    id: friend.id, display_name: friend.name, avatar_url: friend.avatar, xp: friend.xp,
    games: 0, wins: 0, capicuas: 0, pollonas: 0, biggest_pot: 0, tournaments_won: 0,
  };
  const where = s.online.get(friend.id);
  const then = (fn: () => void) => () => { onClose(); fn(); };
  const action = friend.state !== 'friend' ? undefined
    : where === 'playing'
      ? onWatch && <button className="btn ghost wide" onClick={then(() => onWatch(friend))}><EyeIcon size={18} />{t.watch.see}</button>
      : <button className="btn primary wide" onClick={then(() => onQuickInvite(friend))}>{t.social.inviteToPlay}</button>;
  return <ProfileCard stats={stats} loading={!loaded} online={!!where} onClose={onClose} actions={action} />;
}

function FriendFace({ f, s }: { f: Friend; s: Social }) {
  const where = s.online.get(f.id);
  return (
    <span className={`avatar friend-face ${where ?? 'offline'}`}>
      <Avatar name={f.name} url={f.avatar} />
      {where && <i className="online-dot" aria-hidden />}
    </span>
  );
}

function useWhereText() {
  const { t } = useI18n();
  return (s: Social, id: string) => {
    const where = s.online.get(id);
    return where === 'online' ? t.social.online : where === 'playing' ? t.social.playing : t.social.offline;
  };
}

/** The "Mis amigos" card at the top of the Mesas tab. */
export function FriendsSection({ profile, onQuickInvite, onWatch, push }: {
  profile: Profile; onQuickInvite: (friend: Friend) => void; onWatch?: (friend: Friend) => void; push?: Push;
}) {
  const s = useSocial();
  const { t } = useI18n();
  const errText = useErrorText();
  const whereText = useWhereText();
  const [code, setCode] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  /** The friend whose profile card is open (by id, so it follows their latest state). */
  const [card, setCard] = useState<string | null>(null);
  // Opening "add by code" puts the cursor in the box, so the keyboard comes straight up.
  const toggleAdd = () => {
    setAddOpen(!addOpen);
    if (!addOpen) setTimeout(() => codeInput.current?.focus(), 0);
  };
  if (!s) return null;

  const friends = sorted(s, s.friends.filter((f) => f.state === 'friend'));
  const incoming = s.friends.filter((f) => f.state === 'incoming');
  const outgoing = s.friends.filter((f) => f.state === 'outgoing');
  const available = friends.filter((f) => s.online.get(f.id) === 'online');
  const playing = friends.filter((f) => s.online.get(f.id) === 'playing');
  const offlineFriends = friends.filter((f) => !s.online.has(f.id));
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setNote(null);
    try { await fn(); if (ok) setNote({ ok: true, text: ok }); } catch (e) { setNote({ ok: false, text: errText(e) }); }
  };
  const add = () => run(async () => {
    const r = await s.request({ code });
    setCode('');
    setNote({ ok: true, text: r.status === 'accepted' ? `${t.social.nowFriends} ${r.name} 🎉` : `${t.social.requestSent} ${r.name}` });
  });
  const share = async () => {
    const text = `${t.social.shareCode} ${profile.friend_code} — ${location.origin}${location.pathname}`;
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    try { await navigator.clipboard.writeText(profile.friend_code ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ }
  };
  const cardFriend = card ? s.friends.find((f) => f.id === card) : undefined;
  /** Photo + name: tapping it opens the player's profile card. */
  const opener = (f: Friend, main: ReactNode) => (
    <button type="button" className="friend-open" onClick={() => setCard(f.id)}>
      <FriendFace f={f} s={s} />
      {main}
    </button>
  );
  const friendRow = (f: Friend) => {
    const where = s.online.get(f.id);
    return (
      <div key={f.id} className={`friend-row friend-item ${where ?? 'offline'}`}>
        {opener(f, (
          <span className="friend-main">
            <b>{f.name} <small className="friend-level">{t.looks.lvl} {levelFromXp(f.xp)}</small></b>
            <small className={`friend-where ${where ?? 'offline'}`}>{whereText(s, f.id)}</small>
          </span>
        ))}
        {editing
          ? <button className="btn ghost small friend-action" onClick={() => confirm(`${t.social.removeConfirm} ${f.name}?`) && run(() => s.remove(f.id))}>{t.social.remove}</button>
          : where === 'playing' && onWatch
            ? <button className="btn ghost small friend-action" onClick={() => onWatch(f)}><EyeIcon size={17} />{t.watch.see}</button>
            : where === 'playing'
              ? null
              : <button className={`btn ${where === 'online' ? 'primary' : 'ghost'} small friend-action`} onClick={() => onQuickInvite(f)}>{t.social.invite}</button>}
      </div>
    );
  };
  const group = (title: string, list: Friend[], kind: string) => list.length > 0 && (
    <div className={`friends-group ${kind}`}>
      <div className="friends-group-head"><h4>{title}</h4><span>{list.length}</span></div>
      <div className="friends-list">{list.map(friendRow)}</div>
    </div>
  );

  return (
    <section className="card friends-card">
      <div className="friends-hero">
        <div className="friends-hero-title">
          <span className="friends-hero-icon"><UsersThreeIcon size={25} weight="fill" /></span>
          <div>
            <h3>{t.social.title}</h3>
            {friends.length > 0 && <p><i aria-hidden /> <strong>{available.length}</strong> {t.social.readyNow}</p>}
          </div>
        </div>
        <button className="friends-add-trigger" onClick={toggleAdd} aria-expanded={addOpen} aria-controls="friends-add-panel">
          {addOpen ? <XIcon size={18} weight="bold" /> : <UserPlusIcon size={19} weight="bold" />}{addOpen ? t.social.hideAdd : t.social.add}
        </button>
      </div>
      <div className="friends-add-panel" id="friends-add-panel" hidden={!addOpen}>
        <form className="friends-add-form" onSubmit={(e) => { e.preventDefault(); if (code.trim()) add(); }}>
          <label htmlFor="friends-code-input">{t.social.addByCode}</label>
          <div className="join-row">
            <input id="friends-code-input" ref={codeInput} className="text-input code-input" placeholder={t.social.codePh} value={code} maxLength={8}
              autoCapitalize="characters" autoComplete="off" spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="btn primary" disabled={code.trim().length < 6}>{t.social.add}</button>
          </div>
        </form>
      </div>
      {note && <p className={note.ok ? 'note-ok friends-note' : 'error friends-note'} role="status">{note.text}</p>}

      {(incoming.length > 0 || outgoing.length > 0) && <div className="friends-group friends-requests">
        <div className="friends-group-head"><h4>{t.social.requests}</h4><span>{incoming.length + outgoing.length}</span></div>
        {incoming.map((f) => (
          <div key={f.id} className="friend-row request">
            {opener(f, <span className="friend-main"><b>{f.name}</b><small>{t.social.wantsToBeFriends}</small></span>)}
            <button className="btn primary small friend-action" onClick={() => run(() => s.respond(f.id, true))}><CheckIcon size={16} weight="bold" />{t.social.accept}</button>
            <button className="icon-btn small friend-decline" aria-label={t.social.decline} onClick={() => run(() => s.respond(f.id, false))}><XIcon size={17} /></button>
          </div>
        ))}
        {outgoing.map((f) => (
          <div key={f.id} className="friend-row pending">
            {opener(f, <span className="friend-main"><b>{f.name}</b><small>{t.social.pending}</small></span>)}
            <button className="btn ghost small friend-action" onClick={() => run(() => s.remove(f.id))}>{t.cancel}</button>
          </div>
        ))}
      </div>}

      {friends.length === 0 && incoming.length === 0 && outgoing.length === 0 && (
        <div className="friends-empty">
          <span className="friends-empty-icon"><HandshakeIcon size={30} weight="duotone" /></span>
          <b>{t.social.emptyTitle}</b>
          <p>{t.social.empty}</p>
        </div>
      )}
      {group(t.social.available, available, 'available')}
      {group(t.social.atTable, playing, 'playing')}
      {group(t.social.otherFriends, offlineFriends, 'offline')}
      {friends.length > 0 && (
        <button className="link-btn friends-edit" onClick={() => setEditing((e) => !e)}>{editing ? t.social.done : t.social.edit}</button>
      )}

      <div className="friends-connect">
        <div className="friend-code">
          <span>{t.social.myCode}<b>{profile.friend_code}</b></span>
          <button className="btn ghost small" onClick={share}><ShareNetworkIcon size={17} />{copied ? t.copied : t.social.shareMine}</button>
        </div>
      </div>
      {push && (push.state === 'off' || push.state === 'install') && (
        <div className="push-nudge friends-push">
          <span><BellIcon size={17} />{push.state === 'install' ? t.push.install : t.push.nudge}</span>
          {push.state === 'off' && <button className="btn primary small" disabled={push.busy} onClick={push.toggle}>{push.busy ? t.push.turningOn : t.push.turnOn}</button>}
        </div>
      )}
      {cardFriend && (
        <FriendProfile friend={cardFriend} s={s} onClose={() => setCard(null)} onQuickInvite={onQuickInvite} onWatch={onWatch} />
      )}
    </section>
  );
}

/** The notifications switch in Settings, with why it's off when it can't be on. */
export function PushRow({ push }: { push: Push }) {
  const { t } = useI18n();
  const can = push.state === 'on' || push.state === 'off';
  const why = can ? t.push.why : push.state === 'denied' ? t.push.denied : push.state === 'install' ? t.push.install : t.push.unsupported;
  return (
    <label className="setting-row push-row">
      <span>🔔 {t.push.title}<small>{why}</small></span>
      {can && <input type="checkbox" checked={push.state === 'on'} disabled={push.busy} onChange={push.toggle} />}
    </label>
  );
}

/** Settings: «Fulano abrió una mesa» notices from my friends (on unless turned off). */
export function TableNoticesRow({ uid }: { uid: string }) {
  const { t } = useI18n();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    getTableNotices(uid).then((v) => { if (live) setOn(v); }, () => { if (live) setOn(true); });
    return () => { live = false; };
  }, [uid]);
  const toggle = async (v: boolean) => {
    setBusy(true);
    setOn(v);
    try { await setTableNotices(v); } catch { setOn(!v); } finally { setBusy(false); }
  };
  return (
    <label className="setting-row push-row">
      <span>📣 {t.social.tableNotices}<small>{t.social.tableNoticesHint}</small></span>
      <input type="checkbox" checked={on ?? true} disabled={busy || on === null} onChange={(e) => toggle(e.target.checked)} />
    </label>
  );
}

/** Settings: let other players see when I was last online (on unless turned off). */
export function LastSeenRow() {
  const { t } = useI18n();
  const [show, setShow] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    getShowLastSeen().then((v) => { if (live) setShow(v); }, () => { if (live) setShow(true); });
    return () => { live = false; };
  }, []);
  const toggle = async (v: boolean) => {
    setBusy(true);
    setShow(v);
    try { await setShowLastSeen(v); } catch { setShow(!v); } finally { setBusy(false); }
  };
  return (
    <label className="setting-row push-row">
      <span>🕒 {t.presence.show}<small>{t.presence.showHint}</small></span>
      <input type="checkbox" checked={show ?? true} disabled={busy || show === null} onChange={(e) => toggle(e.target.checked)} />
    </label>
  );
}

/**
 * Invite a friend when you're not at a table yet: start a friendly one (or set one up) and send it.
 * The table and the invite are one request: either both happen or neither, so a failed invite
 * never leaves me sitting alone at a table I can't see. Still waiting at a table of my own
 * (`myTable`)? The first choice is to bring them there.
 */
export function QuickInviteSheet({ friend, myTable, onClose, onRoom, onCustom, onShareGame, onCode, onNight }: {
  /** The friend to invite. Without one («Con amigos» on Inicio): just open my table — inviting happens there. */
  friend?: Friend | null;
  myTable?: MyTable | null; onClose: () => void; onRoom: (roomId: string) => void; onCustom: (friendId?: string) => void;
  /** Without a friend: the old "share the game's address" stays as the last, quiet option. */
  onShareGame?: () => void;
  /** Without a friend: «Tengo un código» and «Poner una noche de dominó», the other two ways to play with friends. */
  onCode?: () => void;
  onNight?: () => void;
}) {
  const s = useSocial();
  const seat = useSeat();
  const { t } = useI18n();
  const errText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Opening my table for whoever comes: my friends' phones can be told (on unless unticked). */
  const [announce, setAnnounce] = useState(true);
  if (!s) return null;
  const tell = !friend && s.friends.length > 0;
  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      const roomId = await fn();
      if (roomId) return onRoom(roomId);
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  };
  const start = (mode: '1v1' | '2v2' | 'arcade') => run(async () => {
    const r = await seat<{ roomId: string }>('create_custom', {
      settings: mode === 'arcade'
        ? { ruleset: 'arcade', turnSeconds: 25, visibility: 'private' }
        : { mode, stake: 0, target: 100, turnSeconds: 25, visibility: 'private' },
      ...(friend ? { invite: friend.id } : {}),
      ...(tell && announce ? { announce: true } : {}),
    });
    return r?.roomId ?? null;
  });
  const mine = myTable && myTable.kind === 'custom' && myTable.phase === 'lobby' ? myTable : null;
  const toMine = () => run(async () => {
    if (friend) await s.invite(friend.id, { roomId: mine!.roomId });
    return mine!.roomId;
  });
  return (
    <Sheet onClose={onClose} className="quick-invite">
      <h2>{friend ? `${t.social.inviteTitle} ${friend.name}` : t.social.playWithTitle}</h2>
      <p className="fine">{friend ? t.social.quickSub : t.social.playWithSub}</p>
      {mine && <button className="btn primary wide to-my-table" disabled={busy} onClick={toMine}>👥 {friend ? t.social.toMyTable : t.social.goToMyTable} {mine.code}</button>}
      <button className="btn primary wide" disabled={busy} onClick={() => start('1v1')}>🤝 {t.modes['1v1'].name} · {t.free}</button>
      <button className="btn primary wide" disabled={busy} onClick={() => start('2v2')}>🤝 {t.modes['2v2'].name} · {t.free}</button>
      <button className="btn primary wide arcade-invite" disabled={busy} onClick={() => start('arcade')}>⚡ {t.arcade.name} · {t.free}</button>
      {tell && (
        <label className="announce-check">
          <input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} />
          <span>📣 {t.social.announce}<small>{t.social.announceHint}</small></span>
        </label>
      )}
      <button className="btn ghost wide" disabled={busy} onClick={() => onCustom(friend?.id)}>⚙️ {t.social.customTable}</button>
      {!friend && (onCode || onNight) && (
        <div className="quick-more">
          {onCode && <button className="btn ghost" disabled={busy} onClick={onCode}>🔑 {t.social.haveCode}</button>}
          {onNight && <button className="btn ghost" disabled={busy} onClick={onNight}>🌙 {t.social.setNight}</button>}
        </div>
      )}
      {!friend && onShareGame && <button className="link-btn share-game" disabled={busy} onClick={onShareGame}>{t.social.shareGame}</button>}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** How long "Invitado ✓" stands alone after a tap before «Reinvitar» shows (the server ignores a resend sooner than 15 s). */
const RESEND_AFTER_MS = 16_000;

/** What the sender reads for each standing, and whether it's good news, bad news or neither. */
function useStandingText() {
  const { t } = useI18n();
  return (st: InviteStanding): { text: string; tone: '' | 'ok' | 'no' } => {
    switch (st) {
      case 'here': return { text: `${t.social.atMyTable} ✓`, tone: 'ok' };
      case 'waiting': return { text: t.social.onScreen, tone: '' };
      case 'notified': return { text: t.social.notified, tone: '' };
      case 'unreached': return { text: t.social.unreached, tone: 'no' };
      case 'declined': return { text: t.social.cantNow, tone: 'no' };
      case 'noAnswer': return { text: t.social.noAnswer, tone: 'no' };
      case 'left': return { text: t.social.gotUp, tone: 'no' };
    }
  };
}

/** Sending (and re-sending) invites to one table or tournament, shared by the list at the table and the sheet. */
function useInviteSender(s: Social | null, target: InviteTarget) {
  const errText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** When I tapped invite for each friend here (this phone's clock, only compared with itself). */
  const [tapped, setTapped] = useState<Map<string, number>>(new Map());
  const [, setTick] = useState(0);
  // Standings change with the clock (an invite runs out, «Reinvitar» comes back): look again every few seconds.
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 2000);
    return () => clearInterval(id);
  }, []);
  const sameTarget = (i: Invite) => ('roomId' in target ? i.room_id === target.roomId : i.tournament_id === target.tournamentId);
  const send = async (id: string) => {
    if (!s) return;
    setBusy(id);
    setError(null);
    try {
      await s.invite(id, target);
      setTapped((m) => new Map(m).set(id, Date.now()));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  };
  return {
    error, busy, send,
    inviteOf: (id: string) => s?.sent.find((i) => i.to_user === id && sameTarget(i)),
    /** Just tapped: the server won't send another one yet, so there's nothing to offer. */
    justSent: (id: string) => Date.now() - (tapped.get(id) ?? 0) < RESEND_AFTER_MS,
  };
}

/**
 * From a table or tournament lobby: pick friends to invite. Each row says where that invite
 * stands and — unless they're already sitting here — always leaves a way to send it again:
 * a friend who missed it, said "not now", or came and left can be asked once more.
 */
export function InviteFriendsSheet({ target, seated, onClose }: {
  target: InviteTarget; onClose: () => void;
  /** Who is already sitting at this table (user ids). */
  seated?: string[];
}) {
  const s = useSocial();
  const { t } = useI18n();
  const whereText = useWhereText();
  const standingText = useStandingText();
  const sender = useInviteSender(s, target);
  if (!s) return null;
  const friends = sorted(s, s.friends.filter((f) => f.state === 'friend'));
  return (
    <Sheet onClose={onClose} className="invite-friends">
      <h2>👥 {t.social.inviteFriends}</h2>
      {friends.length === 0 && <p className="fine">{t.social.noFriendsYet}</p>}
      <div className="friend-list">
        {friends.map((f) => {
          const here = !!seated?.includes(f.id);
          const justSent = sender.justSent(f.id);
          const st = inviteStanding(sender.inviteOf(f.id), { here, online: s.online.has(f.id) });
          const said = st ? standingText(st) : null;
          const state = justSent && !here ? <span className="invite-state">{t.social.invited} ✓</span>
            : said ? <span className={`invite-state ${said.tone}`}>{said.text}</span>
            : null;
          return (
            <div key={f.id} className={`friend-row ${s.online.has(f.id) ? 'is-online' : ''}`}>
              <FriendFace f={f} s={s} />
              <span className="friend-main"><b>{f.name}</b><small className={`friend-where ${s.online.get(f.id) ?? ''}`}>{whereText(s, f.id)}</small></span>
              <span className="invite-cell">
                {state}
                {!here && !justSent && (
                  <button className={`btn ${state ? 'ghost' : 'primary'} small`} disabled={sender.busy === f.id} onClick={() => sender.send(f.id)}>
                    {state ? t.social.inviteAgain : t.social.invite}
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {sender.error && <p className="error">{sender.error}</p>}
      <p className="fine">{t.social.inviteHint}</p>
    </Sheet>
  );
}

/**
 * At my table, in plain sight: who I invited and where each invite stands, so nobody waits at an
 * empty table wondering. Every row has its next step — ask again, or (when the invite can't reach
 * a friend whose game is closed and has no notifications) send the table's link instead.
 * Friends who already sat down are on the chairs, not here.
 */
export function InvitedStrip({ roomId, seated, linkHref }: {
  roomId: string;
  /** Who is sitting at this table (user ids). */
  seated: string[];
  /** The WhatsApp link that carries this table's address. */
  linkHref: string;
}) {
  const s = useSocial();
  const { t } = useI18n();
  const standingText = useStandingText();
  const sender = useInviteSender(s, { roomId });
  const rows = !s ? [] : s.sent.flatMap((inv) => {
    if (inv.room_id !== roomId) return [];
    const friend = s.friends.find((f) => f.id === inv.to_user);
    const st = inviteStanding(inv, { here: seated.includes(inv.to_user), online: s.online.has(inv.to_user) });
    return friend && st && st !== 'here' ? [{ inv, friend, st }] : [];
  });
  // The list sits under the table, behind the «Empezar» bar on a phone: whenever it has news
  // (someone was invited, or answered) it comes into view, so the host reads it without scrolling.
  const strip = useRef<HTMLElement>(null);
  const news = rows.map((r) => `${r.inv.id}:${r.st}`).join('|');
  useEffect(() => {
    if (!news) return;
    // A moment later: the screen may still be laying itself out (it was just opened).
    const id = setTimeout(() => {
      // Smooth while the host is looking; at once when the game is in the background (nothing animates there).
      strip.current?.scrollIntoView?.({ block: 'nearest', behavior: document.hidden ? 'instant' : 'smooth' });
    }, 350);
    return () => clearTimeout(id);
  }, [news]);
  if (!s || !rows.length) return null;
  return (
    <section className="invited-strip" aria-label={t.social.invitedTitle} ref={strip}>
      <h4>{t.social.invitedTitle}</h4>
      {rows.map(({ inv, friend, st }) => {
        const said = standingText(st);
        const justSent = sender.justSent(friend.id);
        return (
          <div key={inv.id} className={`friend-row invited-row ${st}`}>
            <FriendFace f={friend} s={s} />
            <span className="friend-main">
              <b>{friend.name}</b>
              <small className={`invite-state ${justSent ? '' : said.tone}`}>{justSent ? `${t.social.invited} ✓` : said.text}</small>
            </span>
            <span className="invite-cell">
              {st === 'unreached' && <a className="btn wa small" href={linkHref} target="_blank" rel="noreferrer">{t.social.sendLink}</a>}
              {st !== 'unreached' && !justSent && (
                <button className="btn ghost small" disabled={sender.busy === friend.id} onClick={() => sender.send(friend.id)}>{t.social.inviteAgain}</button>
              )}
            </span>
          </div>
        );
      })}
      {rows.some((r) => r.st === 'unreached') && <p className="fine invited-hint">{t.social.linkHint}</p>}
      {sender.error && <p className="error">{sender.error}</p>}
    </section>
  );
}

/** A friend invited me: shows on top of whatever screen I'm on (not at a table). */
export function InviteToast({ onRoom, onTournament, join = joinInvitedRoom, compact = false }: {
  onRoom: (roomId: string) => void; onTournament: (id: string) => void;
  /** How to sit at the invited table (the design preview swaps in a fake server). */
  join?: typeof joinInvitedRoom;
  /** El patio: keep it to the small strip at the top (a table is on screen), not the full card. */
  compact?: boolean;
}) {
  const s = useSocial();
  const { t } = useI18n();
  const errText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The invite whose "you'll forfeit your game" warning is showing. */
  const [warn, setWarn] = useState<string | null>(null);
  const inv = s?.invites[0];
  // The same friend inviting again reuses the invite's id: each sending is its own knock.
  const invId = inv ? inviteKey(inv) : null;
  // A new invite knocks (and buzzes the phone) so it isn't missed while looking at something else.
  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (!inv || !invId || announced.current === invId) return;
    announced.current = invId;
    playSfx('knock');
    try { navigator.vibrate?.([90, 60, 90]); } catch { /* not supported */ }
  }, [inv, invId]);
  // While it's on screen, keep asking the server whether the table is still there to join:
  // an invite to a table that started, filled up or closed takes itself down.
  const recheck = s?.recheck;
  // El patio: the invite opens as a card; tapping outside folds it into the strip at the top (nothing is answered).
  const [folded, setFolded] = useState(false);
  // …and it says how long the invite still stands, counted from its own expiry time.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!PATIO || !invId) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [invId]);
  useEffect(() => {
    setError(null);
    setWarn(null);
    setFolded(false);
    if (!invId || !recheck) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') void recheck(); }, 20_000);
    return () => clearInterval(id);
  }, [invId, recheck]);
  if (!s || !inv) return null;
  const d = inv.details;
  const friend = s.friends.find((f) => f.id === inv.from_user);
  const what = d.kind === 'tournament'
    ? `🏆 ${d.name} · ${t.modes[d.mode]?.name ?? d.mode}${d.stake ? ` · 🪙 ${d.stake.toLocaleString()}` : ''}`
    : d.ruleset === 'arcade' ? `⚡ ${t.arcade.name} · ${t.arcade.goal}`
    : `${t.modes[d.mode]?.name ?? d.mode} · ${d.stake ? `🪙 ${d.stake.toLocaleString()}` : t.free}${d.target ? ` · ${t.targetLbl} ${d.target}` : ''}`;
  const accept = async (forfeit = false) => {
    setBusy(true);
    setError(null);
    try {
      if (!inv.room_id) {
        // A tournament: open it either way — its own screen says whether there's still room.
        s.answer(inv, true).catch(() => {});
        if (inv.tournament_id) onTournament(inv.tournament_id);
        else s.hide(inv.id);
        return;
      }
      // Sit down first, and only then mark the invite accepted: if I can't join, it stays up.
      const j = await join(inv.room_id, forfeit);
      if (j === 'in_game') return setWarn(inv.id);
      setWarn(null);
      s.answer(inv, true).catch(() => {});
      onRoom(j.roomId);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      if (DEAD_INVITE.includes(code)) {
        // Nothing left to join (it started, filled up or closed a second ago): say so, then get out of the way.
        setWarn(null);
        setError(code === 'room_full' || code === 'game_in_progress' ? errText(e) : t.social.tableGone);
        const id = inv.id;
        setTimeout(() => s.hide(id), 3500);
      } else {
        setError(errText(e));
      }
    } finally {
      setBusy(false);
    }
  };
  const warning = warn === inv.id;
  const leftSec = Math.max(0, Math.round((new Date(inv.expires_at).getTime() - now) / 1000));
  const left = `${Math.floor(leftSec / 60)}:${String(leftSec % 60).padStart(2, '0')}`;
  if (PATIO && !compact && !folded) {
    const tour = d.kind === 'tournament';
    const facts = (tour
      ? [t.modes[d.mode]?.name ?? d.mode, d.stake ? `🪙 ${d.stake.toLocaleString()}` : null]
      : d.ruleset === 'arcade' ? [`⚡ ${t.arcade.name}`, t.arcade.goal, t.free]
      : [t.modes[d.mode]?.name ?? d.mode, d.target ? `${t.targetLbl} ${d.target}` : null, d.stake ? `🪙 ${d.stake.toLocaleString()}` : t.free]
    ).filter(Boolean) as string[];
    // A 1 vs 1 table has two chairs; everything else has four. Who else is sitting there isn't known here,
    // so the other two are drawn as plain chairs.
    const two = !tour && d.mode === '1v1' && d.ruleset !== 'arcade';
    return (
      <div className="p-invite-back" onClick={() => setFolded(true)}>
        <div className={`p-invite p-card ${warning ? 'warning' : ''}`} role="alertdialog" aria-label={`${d.from} ${tour ? t.social.invitesYouTour : t.social.invitesYou}`}
          onClick={(e) => e.stopPropagation()}>
          <div className="p-invite-head">
            <span className="p-av"><Avatar name={d.from} url={friend?.avatar} /></span>
            <span className="p-invite-who"><b>{d.from}</b><small>{tour ? t.social.invitesYouTour : t.social.invitesYou}</small></span>
          </div>
          {tour ? (
            <div className="p-invite-tour"><TrophyIcon weight="fill" aria-hidden /><b>{d.name}</b></div>
          ) : (
            <div className={`p-invite-scene ${two ? 'two' : ''}`} aria-hidden>
              <span className="p-seat top">
                <i className="p-plate">{d.from}</i>
                <Chair color="amb"><span className="p-pers"><span className="p-av"><Avatar name={d.from} url={friend?.avatar} /></span></span></Chair>
              </span>
              {!two && <span className="p-seat left"><Chair rot={270} /></span>}
              {!two && <span className="p-seat right"><Chair rot={90} /></span>}
              <span className="p-seat bottom">
                <Chair color="blue" rot={180} mine />
                <i className="p-tag">{t.patio.yourChair}</i>
              </span>
              <span className="p-mini-table p-wood"><span className="p-felt" /></span>
            </div>
          )}
          <div className="p-invite-facts p-slate">{facts.map((f) => <span key={f}>{f}</span>)}</div>
          <p className="p-invite-time"><ClockIcon weight="bold" aria-hidden /> {t.patio.expiresIn} <b>{left}</b></p>
          {warning && <p className="p-invite-warn"><b>⚠️ {t.social.inGame}.</b> {t.social.forfeitWarn.replace('{xp}', String(-LEAVER_XP))}</p>}
          {error && <p className="error">{error}</p>}
          {warning ? (
            <div className="p-invite-actions">
              <button className="btn danger" disabled={busy} onClick={() => accept(true)}>{t.social.forfeitGo}</button>
              <button className="btn ghost" disabled={busy} onClick={() => setWarn(null)}>{t.social.keepPlaying}</button>
            </div>
          ) : (
            <div className="p-invite-actions">
              <button className="btn primary big" disabled={busy} onClick={() => accept()}>{t.social.join}</button>
              <button className="btn ghost decline" disabled={busy} onClick={() => { s.answer(inv, false).catch(() => {}); }}>{t.social.decline}</button>
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className={`invite-toast ${warning ? 'warning' : ''}`} role="alertdialog" aria-label={t.social.invitesYou}>
      <span className="avatar"><Avatar name={d.from} url={friend?.avatar} /></span>
      {/* El patio, folded from the card: a tap on the text opens the card again. */}
      <span className="invite-main" onClick={PATIO && !compact ? () => setFolded(false) : undefined}>
        <b>{d.from} {d.kind === 'tournament' ? t.social.invitesYouTour : t.social.invitesYou}</b>
        <small>{what}{PATIO && <span className="p-invite-left"> · <ClockIcon weight="bold" aria-hidden /> {left}</span>}</small>
        {warning && <small className="invite-warn"><b>⚠️ {t.social.inGame}.</b> {t.social.forfeitWarn.replace('{xp}', String(-LEAVER_XP))}</small>}
        {error && <small className="error">{error}</small>}
      </span>
      <span className="invite-actions">
        {warning ? (
          <>
            <button className="btn danger small" disabled={busy} onClick={() => accept(true)}>{t.social.forfeitGo}</button>
            <button className="btn ghost small" disabled={busy} onClick={() => setWarn(null)}>{t.social.keepPlaying}</button>
          </>
        ) : (
          <>
            <button className="btn primary small" disabled={busy} onClick={() => accept()}>{t.social.join}</button>
            <button className="btn ghost small" disabled={busy} onClick={() => { s.answer(inv, false).catch(() => {}); }}>{t.social.decline}</button>
          </>
        )}
      </span>
    </div>
  );
}

/** Join errors that mean the invite itself is over — trying again can't help. */
export const DEAD_INVITE = ['room_not_found', 'not_in_room', 'game_in_progress', 'room_full', 'invite_gone', 'tournament_started'];

/**
 * Sit at the table I was invited to. Waiting at another table (a lobby, a ready
 * check) doesn't stop me: I just move. In the middle of a game, the caller has to
 * ask first — `forfeit` leaves that game to a bot for good.
 */
export async function joinInvitedRoom(roomId: string, forfeit = false): Promise<{ roomId: string } | 'in_game'> {
  try {
    return await api<{ roomId: string }>('join_room', { roomId, switchTable: forfeit ? true : 'lobby' });
  } catch (e) {
    if (!forfeit && e instanceof ApiError && e.code === 'in_game') return 'in_game';
    throw e;
  }
}

/** On a player's card: add them, or see where you stand. */
export function AddFriendButton({ userId }: { userId: string }) {
  const s = useSocial();
  const { t } = useI18n();
  const errText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!s || userId === s.uid) return null;
  const state = s.stateOf(userId);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <>
      {state === 'friend' ? <span className="friend-badge">✓ {t.social.areFriends}</span>
        : state === 'outgoing' ? <span className="friend-badge">⏳ {t.social.requestPending}</span>
        : state === 'incoming' ? <button className="btn primary wide" disabled={busy} onClick={() => run(() => s.respond(userId, true))}>{t.social.acceptRequest}</button>
        : <button className="btn primary wide" disabled={busy} onClick={() => run(() => s.request({ userId }))}>➕ {t.social.addFriend}</button>}
      {error && <p className="error">{error}</p>}
    </>
  );
}
