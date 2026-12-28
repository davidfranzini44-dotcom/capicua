import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppleLogoIcon } from '@phosphor-icons/react';
import { PATIO } from '../lib/skin';
import { navidadGift } from '../lib/navidadSfx';
import { Chair, ChairArt, PatioGround, Prop, type ChairColor } from './patio';
import type { Mode, Ruleset } from '../../supabase/functions/_shared/domino.ts';
import { BONUS_POINTS, botFillWaitMs, botsAllowed, CHIPS, customBotsAllowed, LEAVER_XP, levelFromXp, MODES, REGLAS, TURN_SECONDS, xpForLevel, type CustomSettings } from '../../supabase/functions/_shared/table.ts';
import { useI18n } from '../i18n';
import { forgetTable, lastTable } from '../lib/lastTable';
import { dropLinkInvite, linkInvite, type InvitePeek, type LinkInvite } from '../lib/inviteLink';
import { api, ApiError, authReturnUrl, canClaimDaily, needsName, onlineEnabled, reloadProfile, supabase, useAuthProviders, useProfile, useSession, type Profile } from '../lib/supabase';
import { fitName, NAME_MAX, nextRename, RENAME_DAYS } from '../lib/names';
import { NameEditor } from './NameEditor';
import { usePlayerStats, type PlayerStats } from '../lib/useRoom';
import { setAvatar, uploadAvatar } from '../lib/avatar';
import { Avatar, ChipBalance, LevelBadge, useErrorText, useSaveAccountLabel } from './common';
import { useEmailSignIn, type checkEmailCode, type sendEmailCode } from '../lib/emailSignIn';
import { EmailCodeForm, SaveAccountSheet, type EmailFormStart } from './EmailSignIn';
import { useChests } from '../lib/useChests';
import { ChestSlots } from './Chests';
import { useInstall } from '../lib/install';
import { ArcadeSheet, GameShell, HomeTab, InstallSheet, ModeSheet, MoreModesSheet, SettingsSheet, shareGame, Sheet, SHOP_OPEN, TopBar, type Tab } from './MainScreen';
import { loadMyNights, nightCodeFrom, type NightCard, type NightLook } from '../lib/nights';
import { rememberPlayNow, takePlayNow } from '../lib/playNow';
import { NightFormSheet, NightScreen, NightWelcome } from './Night';
import { PracticeTable } from './PracticeTable';
import { ShopTab } from './Shop';
import { FeaturedTournaments, TournamentForm, TournamentScreen, TournamentsSection } from './Tournament';
import { TournamentHistoryList } from './Trophies';
import { useTournamentHistory, type TournamentHistoryRow } from '../lib/useTournament';
import { useMyPrizeClaims } from '../lib/prizes';
import { PrizeBanner, PrizeClaimSheet } from './Prizes';
import { DEAD_INVITE, FriendsSection, InviteToast, joinInvitedRoom, LastSeenRow, PushRow, QuickInviteSheet, TableNoticesRow } from './Friends';
import { usePresenceHeartbeat } from '../lib/presence';
import { SpectatorsHearRow } from './Spectators';
import { MissionsSheet } from './Missions';
import { useMissions } from '../lib/missions';
import { pushNeedsPrompt, usePush } from '../lib/push';
import { PushPromptSheet } from './PushPrompt';
import { LookPicker } from './LookPicker';
import { ProfileCard } from './ProfileCard';
import { LookContext, useLookState } from '../lib/look';
import { SocialContext, useSocial, useSocialState, type Friend } from '../lib/social';
import type { Invite } from '../lib/social';
import { leaveTable, loadMyTable, SeatContext, seatWith, useSeat, type InGameChoice, type MyTable } from '../lib/seating';
import { InboxSheet, useInboxSummary } from './Inbox';
import { useDirectMessages } from '../lib/directMessages';

const AdminScreen = lazy(() => import('./Admin').then((m) => ({ default: m.AdminScreen })));

// The table screens pull in LiveKit (voice) — only load them when someone sits down.
const RoomScreen = lazy(() => import('./RoomScreen').then((m) => ({ default: m.RoomScreen })));
const WatchScreen = lazy(() => import('./Watch'));

/** Invite links look like …/?sala=ABCD */
export const inviteCodeFromUrl = () => new URLSearchParams(location.search).get('sala')?.toUpperCase() ?? null;

type View =
  /** `prize`: a real-prize claim to open (back from Didit, or from the "you won" notification). */
  | { kind: 'main'; tab: Tab; notice?: string; inbox?: true | string; prize?: string }
  | { kind: 'queue'; stake: number; mode: Mode; ruleset?: Ruleset; notice?: string }
  | { kind: 'room'; roomId: string }
  | { kind: 'custom'; inviteFriend?: string }
  | { kind: 'practice'; mode: Mode; ruleset?: Ruleset }
  | { kind: 'signin' }
  | { kind: 'admin' }
  /** `back`: where ← goes (Mesas unless it was opened from Inicio or the admin panel). */
  | { kind: 'tournament'; id?: string; code?: string; back?: 'home' | 'tables' | 'admin' }
  /** `official`: an admin making one for everyone. */
  | { kind: 'newTournament'; official?: boolean }
  /** A noche de dominó's own screen (…/?noche=ABCDEF). */
  | { kind: 'night'; code: string }
  | { kind: 'watch'; friendId: string; name: string }
  /** A match of one of my tournaments, from the bracket (back to it on leaving). */
  | { kind: 'watchMatch'; roomId: string; tournamentId: string };

const home: View = { kind: 'main', tab: 'home' };

/** Everything when online play is configured: main screen, sign-in, queue, custom tables, the table. */
export function Online() {
  const { session, loading } = useSession();
  const uid = session?.user.id;
  /** Anonymous sign-in: free tables only (the server enforces this too). */
  const guest = !!session?.user.is_anonymous;
  const profile = useProfile(uid);
  const [view, setView] = useState<View>(home);
  const [resolved, setResolved] = useState(false);
  const errText = useErrorText();
  const { t } = useI18n();
  const signedIn = !!session && !!profile && !needsName(profile);
  /**
   * Friends see me as busy only while a game is actually being played. Waiting in a lobby or
   * looking at the final score, I'm still someone they can invite.
   */
  const [inGame, setInGame] = useState(false);
  const social = useSocialState(signedIn ? uid : undefined, view.kind === 'room' && inGame ? 'playing' : 'online');
  usePresenceHeartbeat(signedIn);
  const look = useLookState(signedIn ? profile : null, guest);

  /** "You're in the middle of a game": the question every seating button asks before leaving it. */
  const [asking, setAsking] = useState<{ done: (c: InGameChoice) => void } | null>(null);
  const seat = useMemo(() => seatWith(
    () => new Promise<InGameChoice>((done) => setAsking({ done: (c) => { setAsking(null); done(c); } })),
    async () => {
      const s = await api<{ roomId?: string }>('queue_status').catch(() => ({}) as { roomId?: string });
      if (s.roomId) setView({ kind: 'room', roomId: s.roomId });
    },
  ), []);

  /** Where does this player belong right now? Seated → table, queued → queue, else the main screen. */
  const resolve = useCallback(async (notice?: string) => {
    // «Jugar ahora» tapped before coming in. Answered once, here: wherever this ends up, it doesn't linger for later.
    const playNow = takePlayNow();
    // Back from Stripe Checkout?
    const compra = new URLSearchParams(location.search).get('compra');
    if (compra) {
      history.replaceState(null, '', location.pathname);
      if (!SHOP_OPEN) return setView(home);
      return setView({ kind: 'main', tab: 'shop', notice: compra === 'ok' ? t.shop.thanks : t.shop.cancelled });
    }
    // Tournament invite link: …/?torneo=ABCDE
    const torneo = new URLSearchParams(location.search).get('torneo');
    if (torneo) {
      history.replaceState(null, '', location.pathname);
      return setView({ kind: 'tournament', code: torneo.toUpperCase() });
    }
    // A noche de dominó: its link from the group, or the reminder's notification — …/?noche=ABCDEF
    const noche = nightCodeFrom();
    if (noche) {
      history.replaceState(null, '', location.pathname);
      return setView({ kind: 'night', code: noche });
    }
    // A real prize: back from Didit's identity check, or the "you won" notification — …/?premio=<claim>
    const premio = new URLSearchParams(location.search).get('premio');
    if (premio) {
      history.replaceState(null, '', location.pathname);
      return setView({ kind: 'main', tab: 'home', prize: premio });
    }
    // From a notification: an invite to accept, or the friends list.
    const params = new URLSearchParams(location.search);
    const invitation = params.get('invitacion');
    if (invitation) {
      history.replaceState(null, '', location.pathname);
      try {
        const { data: inv } = await supabase.from('table_invites').select('room_id').eq('id', invitation).eq('status', 'sent').maybeSingle();
        if (inv?.room_id) {
          // A table: sit down first (moving from a lobby is automatic), then mark it accepted.
          const j = await joinInvitedRoom(inv.room_id);
          if (j !== 'in_game') {
            api('invite_respond', { inviteId: invitation, accept: true }).catch(() => {});
            return setView({ kind: 'room', roomId: j.roomId });
          }
          // Mid-game: back to it. The invite stays up on screen and warns before leaving the game.
        } else {
          const r = await api<{ roomId: string | null; tournamentId: string | null }>('invite_respond', { inviteId: invitation, accept: true });
          if (r.tournamentId) return setView({ kind: 'tournament', id: r.tournamentId });
          if (r.roomId) {
            const j = await joinInvitedRoom(r.roomId);
            if (j !== 'in_game') return setView({ kind: 'room', roomId: j.roomId });
          }
        }
      } catch (e) {
        // The notification was tapped after the table started, filled up or closed.
        const gone = e instanceof ApiError && DEAD_INVITE.includes(e.code) && !['room_full', 'game_in_progress'].includes(e.code);
        return setView({ kind: 'main', tab: 'home', notice: gone ? t.social.tableGone : errText(e) });
      }
    }
    if (params.get('tab') === 'tables') {
      history.replaceState(null, '', location.pathname);
      return setView({ kind: 'main', tab: 'tables' });
    }
    if (params.get('tab') === 'inbox') {
      const chat = params.get('chat');
      history.replaceState(null, '', location.pathname);
      return setView({ kind: 'main', tab: 'home', inbox: chat || true });
    }
    const code = inviteCodeFromUrl();
    if (code) {
      history.replaceState(null, '', location.pathname);
      try {
        // Waiting at another table (not playing) just moves you; in a game, the app asks before leaving it.
        const r = await seat<{ roomId: string }>('join_room', { code });
        if (r) return setView({ kind: 'room', roomId: r.roomId });
        // In a game and chose to stay: carry on below, which opens that game.
      } catch (e) {
        return setView({ kind: 'main', tab: 'home', notice: errText(e) });
      }
    }
    const s = await api<{ roomId?: string }>('queue_status').catch(() => ({}) as { roomId?: string });
    if (s.roomId) return setView({ kind: 'room', roomId: s.roomId });
    // The game you left open finished while you were away: show how it ended.
    const last = lastTable();
    if (last) {
      const { data: old } = await supabase.from('rooms').select('phase, current_game').eq('id', last).maybeSingle();
      if (old?.phase === 'finished' && old.current_game) return setView({ kind: 'room', roomId: last });
      forgetTable();
    }
    const { data: q } = await supabase.from('queue').select('stake, mode, ruleset').eq('user_id', uid!).maybeSingle();
    if (q) return setView({ kind: 'queue', stake: q.stake, mode: q.mode as Mode, ruleset: (q.ruleset ?? 'traditional') as Ruleset, notice });
    // «Jugar ahora» was tapped before coming in: that's where they were going.
    if (!notice && playNow) {
      try {
        const res = await seat<{ roomId?: string }>('queue_join', { stake: 0, mode: '2v2', ruleset: 'traditional' });
        if (res) return setView(res.roomId ? { kind: 'room', roomId: res.roomId } : { kind: 'queue', stake: 0, mode: '2v2', ruleset: 'traditional' });
      } catch { /* the home screen, then */ }
    }
    setView({ kind: 'main', tab: 'home', notice });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  useEffect(() => {
    if (!uid || !profile || needsName(profile) || resolved) return;
    setResolved(true);
    resolve();
  }, [uid, profile, resolved, resolve]);
  useEffect(() => { if (!uid) setResolved(false); }, [uid]);

  /** "No, gracias" on an invite link's welcome screen: the ordinary home screen from then on. */
  const [declinedLink, setDeclinedLink] = useState(false);

  const joinQueue = async (stake: number, mode: Mode, ruleset: Ruleset = 'traditional') => {
    try {
      // Still waiting at some table: the server gets me up from it first. In a game: the app asks.
      const res = await seat<{ roomId?: string }>('queue_join', { stake, mode, ruleset });
      if (!res) return;
      setView(res.roomId ? { kind: 'room', roomId: res.roomId } : { kind: 'queue', stake, mode, ruleset });
    } catch (e) {
      setView({ kind: 'main', tab: 'home', notice: errText(e) });
    }
  };

  const screen = ((): ReactNode => {
    if (loading) return <Loading />;
    if (view.kind === 'practice') return <PracticeTable key={`${view.mode}${view.ruleset}`} mode={view.mode} ruleset={view.ruleset} avatar={profile?.avatar_url} onExit={() => setView(home)} />;

    if (!session) {
      // Came by an invite link: the invitation goes first, with the ways to come in right under it.
      const invited = declinedLink ? null : linkInvite();
      if (view.kind === 'signin') return <SignIn onBack={() => setView(home)} />;
      if (invited) return <SignIn invited={invited} onBack={() => { dropLinkInvite(); setDeclinedLink(true); setView(home); }} />;
      return (
        <MainScreen
          profile={null} guest={false} online
          tab={view.kind === 'main' ? view.tab : 'home'}
          onTab={(tab) => setView({ kind: 'main', tab })}
          onPractice={(mode, ruleset) => setView({ kind: 'practice', mode, ruleset })}
          onSignIn={() => setView({ kind: 'signin' })}
        />
      );
    }
    if (!profile) return <Loading />;
    if (needsName(profile)) return <NamePrompt profile={profile} />;

    switch (view.kind) {
      case 'room':
        return (
          <Suspense fallback={<Loading />}>
            <RoomScreen
              key={view.roomId}
              roomId={view.roomId}
              uid={uid!}
              profile={profile}
              onLeave={(notice) => setView(notice ? { kind: 'main', tab: 'home', notice } : home)}
              onPlaying={setInGame}
              onBrokeUp={() => resolve(t.tableBroke)}
              onRequeue={joinQueue}
              onTournament={(id) => setView({ kind: 'tournament', id })}
            />
          </Suspense>
        );
      case 'tournament':
        return (
          <TournamentScreen
            key={view.id ?? view.code}
            id={view.id} code={view.code} uid={uid!} profile={profile} guest={guest}
            onBack={() => setView(view.back === 'home' ? home : view.back === 'admin' ? { kind: 'admin' } : { kind: 'main', tab: 'tables' })}
            onRoom={(roomId) => setView({ kind: 'room', roomId })}
            onWatch={(roomId, tournamentId) => setView({ kind: 'watchMatch', roomId, tournamentId })}
          />
        );
      case 'night':
        return <NightScreen key={view.code} code={view.code} uid={uid!} onBack={() => setView(home)} onRoom={(roomId) => setView({ kind: 'room', roomId })} />;
      case 'newTournament':
        return (
          <TournamentForm
            profile={profile} guest={guest} official={view.official}
            onBack={() => setView(view.official ? { kind: 'admin' } : { kind: 'main', tab: 'tables' })}
            onCreated={(id) => setView({ kind: 'tournament', id, back: view.official ? 'admin' : 'tables' })}
          />
        );
      case 'watch':
      return (
        <Suspense fallback={<Loading />}>
          <WatchScreen key={view.friendId} friendId={view.friendId} friendName={view.name} uid={uid!} onExit={() => setView({ kind: 'main', tab: 'tables' })} />
        </Suspense>
      );
    case 'watchMatch':
      return (
        <Suspense fallback={<Loading />}>
          <WatchScreen key={view.roomId} roomId={view.roomId} uid={uid!} onExit={() => setView({ kind: 'tournament', id: view.tournamentId })} />
        </Suspense>
      );
    case 'queue':
        return <QueueScreen {...view} onMatched={(roomId) => setView({ kind: 'room', roomId })} onCancel={() => setView(home)}
          onPractice={(mode, ruleset) => setView({ kind: 'practice', mode, ruleset })} onCustom={() => setView({ kind: 'custom' })} />;
      case 'admin':
        return (
          <Suspense fallback={<Loading />}>
            <AdminScreen onExit={() => setView(home)} onTournament={(id) => setView({ kind: 'tournament', id, back: 'admin' })}
              onNewTournament={() => setView({ kind: 'newTournament', official: true })} />
          </Suspense>
        );
      case 'custom':
        return (
          <CustomForm profile={profile} guest={guest} inviteFriend={view.inviteFriend}
            onBack={() => setView({ kind: 'main', tab: 'tables' })} onCreated={(roomId) => setView({ kind: 'room', roomId })} />
        );
      default:
        return (
          <MainScreen
            key={view.kind === 'main' ? view.notice ?? '' : ''}
            profile={profile} guest={guest} online
            tab={view.kind === 'main' ? view.tab : 'home'}
            notice={view.kind === 'main' ? view.notice : undefined}
            openInbox={view.kind === 'main' ? view.inbox : undefined}
            openPrize={view.kind === 'main' ? view.prize : undefined}
            onTab={(tab) => setView({ kind: 'main', tab })}
            onPractice={(mode, ruleset) => setView({ kind: 'practice', mode, ruleset })}
            onQueue={joinQueue}
            onRoom={(roomId) => setView({ kind: 'room', roomId })}
            onCustom={(inviteFriend) => setView({ kind: 'custom', inviteFriend })}
            onAdmin={() => setView({ kind: 'admin' })}
            onTournament={(id, back) => setView({ kind: 'tournament', id, back })}
            onTournamentCode={(code) => setView({ kind: 'tournament', code })}
            onWatch={(f) => setView({ kind: 'watch', friendId: f.id, name: f.name })}
            onNewTournament={() => setView({ kind: 'newTournament' })}
            onNight={(code) => setView({ kind: 'night', code })}
          />
        );
    }
  })();

  return (
    <LookContext.Provider value={look}>
      <SocialContext.Provider value={social}>
        <SeatContext.Provider value={seat}>
          {screen}
          {/* Everywhere, a table included: accepting from a game in progress warns before forfeiting it. */}
          <InviteToast compact={view.kind !== 'main'} onRoom={(roomId) => setView({ kind: 'room', roomId })} onTournament={(id) => setView({ kind: 'tournament', id })} />
          {asking && <InGameSheet onChoice={asking.done} />}
        </SeatContext.Provider>
      </SocialContext.Provider>
    </LookContext.Provider>
  );
}

/** Asked before any button takes me to another table while a game of mine is still going. */
export function InGameSheet({ onChoice }: { onChoice: (c: InGameChoice) => void }) {
  const { t } = useI18n();
  return (
    <Sheet onClose={() => onChoice('cancel')} className="in-game-sheet">
      <h2>⚠️ {t.inGameAsk.title}</h2>
      <p className="fine">{t.inGameAsk.sub}</p>
      <button className="btn primary wide" onClick={() => onChoice('back')}>▶ {t.inGameAsk.back}</button>
      <button className="btn danger wide" onClick={() => onChoice('forfeit')}>{t.inGameAsk.forfeit}</button>
      <p className="fine">{t.leaveSheet.forfeitSub.replace('{xp}', String(-LEAVER_XP))}</p>
      <button className="btn ghost wide" onClick={() => onChoice('cancel')}>{t.cancel}</button>
    </Sheet>
  );
}

/** Online play not configured yet: the same main screen, practice only. */
export function OfflineApp() {
  const [view, setView] = useState<{ tab: Tab } | { practice: Mode; ruleset?: Ruleset }>({ tab: 'home' });
  if ('practice' in view) return <PracticeTable key={`${view.practice}${view.ruleset}`} mode={view.practice} ruleset={view.ruleset} onExit={() => setView({ tab: 'home' })} />;
  return (
    <MainScreen
      profile={null} guest={false} online={false}
      tab={view.tab}
      onTab={(tab) => setView({ tab })}
      onPractice={(mode, ruleset) => setView({ practice: mode, ruleset })}
    />
  );
}

const Loading = () => {
  const { t } = useI18n();
  return <div className="screen center"><p>{t.loading}</p></div>;
};

// ---------- main screen, wired ----------

interface MainProps {
  profile: Profile | null;
  guest: boolean;
  online: boolean;
  tab: Tab;
  notice?: string;
  openInbox?: true | string;
  /** A real-prize claim to open, just back from Didit. */
  openPrize?: string;
  onTab: (t: Tab) => void;
  onPractice: (mode: Mode, ruleset?: Ruleset) => void;
  onSignIn?: () => void;
  onQueue?: (stake: number, mode: Mode, ruleset?: Ruleset) => void;
  onRoom?: (roomId: string) => void;
  onCustom?: (inviteFriend?: string) => void;
  onAdmin?: () => void;
  onTournament?: (id: string, back?: 'home' | 'tables') => void;
  onTournamentCode?: (code: string) => void;
  onNewTournament?: () => void;
  onWatch?: (friend: Friend) => void;
  /** Open a noche de dominó's screen. */
  onNight?: (code: string) => void;
}

type SheetState = null | 'settings' | 'coins' | 'code' | 'install' | 'push' | 'missions' | 'arcade' | 'inbox' | 'more' | 'night' | { mode: Mode };

/** How long someone looks at the home screen before we suggest installing. */
const INSTALL_NUDGE_MS = 8000;
/** …and before we ask for notifications (every time the app opens, until they're on — once they've played a game). */
const PUSH_PROMPT_MS = 1500;
/** Asked already since the app opened: "Ahora no" lasts until the next time it's opened. */
let pushPromptShown = false;
/** An installed app is rarely closed: coming back after this long counts as opening it again. */
const REOPEN_MS = 30 * 60_000;

export function MainScreen(p: MainProps) {
  const { t, lang } = useI18n();
  const errText = useErrorText();
  const [sheet, setSheet] = useState<SheetState>(null);
  const [error, setError] = useState<string | null>(p.notice ?? null);
  /** The table I'm still sitting at, if any: the card on Inicio to go back to it or leave it. */
  const [table, setTable] = useState<MyTable | null>(null);
  const [leavingTable, setLeavingTable] = useState(false);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [admin, setAdmin] = useState(false);
  /** The quick-invite sheet: for one friend, or 'anyone' (the «Invitar» button on Inicio: open my table, invite there). */
  const [quickInvite, setQuickInvite] = useState<Friend | 'anyone' | null>(null);
  /** «Guardar mi cuenta» (a guest, with email sign-in on): Google or their email. Stays up after saving, to say so. */
  const [saving, setSaving] = useState(false);
  const emailOn = useEmailSignIn();
  const social = useSocial();
  const seat = useSeat();
  const signedIn = !!p.profile;
  const { chests, reload: reloadChests } = useChests(signedIn && !p.guest ? p.profile!.id : undefined);
  const missions = useMissions(signedIn && p.online);
  const messages = useDirectMessages(signedIn ? p.profile!.id : undefined);
  const dailyReady = signedIn && !p.guest && canClaimDaily(p.profile);
  const inbox = useInboxSummary(social, missions, chests, dailyReady, messages.unread);
  const push = usePush(signedIn && p.online ? p.profile!.id : undefined, lang);
  const install = useInstall();

  // Notifications: ask every time the app opens until this device has them on (the device
  // tells us — see push.ts). Only on Inicio, never on top of another sheet — and only someone
  // who has already played: a newcomer hasn't seen what the notices are for yet, and a
  // permission question in their first second is the surest way to get a no. They're asked where
  // it means something instead (after inviting, after a game, on a noche de dominó: PushNudge).
  const [played, setPlayed] = useState(false);
  const myId = signedIn && p.online ? p.profile!.id : undefined;
  useEffect(() => {
    if (!myId) return;
    let on = true;
    supabase.from('profiles').select('games').eq('id', myId).maybeSingle()
      .then(({ data }) => { if (on) setPlayed(Number((data as { games?: number } | null)?.games ?? 0) > 0); });
    return () => { on = false; };
  }, [myId]);
  const wantsPush = signedIn && p.online && played && pushNeedsPrompt(push);
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (p.tab !== 'home' || !wantsPush || sheet || pushPromptShown) return;
    const id = setTimeout(() => { pushPromptShown = true; setSheet('push'); }, PUSH_PROMPT_MS);
    return () => clearTimeout(id);
  }, [p.tab, wantsPush, sheet, opened]);
  const { refresh: refreshPush } = push;
  useEffect(() => {
    let hiddenAt = 0;
    const onVisible = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (!hiddenAt || Date.now() - hiddenAt < REOPEN_MS) return;
      pushPromptShown = false;
      refreshPush();
      setOpened((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshPush]);
  const closeSheet = useCallback(() => setSheet(null), []);
  useEffect(() => { if (p.openInbox) setSheet('inbox'); }, [p.openInbox]);
  // Real prizes this player won: the banner on Inicio and "Reclamar premio".
  const prizes = useMyPrizeClaims(signedIn && !p.guest ? p.profile!.id : undefined);
  const [prizeOpen, setPrizeOpen] = useState<{ id: string; back: boolean } | null>(null);
  useEffect(() => { if (p.openPrize) setPrizeOpen({ id: p.openPrize, back: true }); }, [p.openPrize]);
  const prizeClaim = prizeOpen ? prizes.list.find((c) => c.id === prizeOpen.id) ?? null : null;

  // Suggest the home-screen install after a moment on Inicio — never on top of another sheet,
  // and not after the notifications prompt already said to install (iPhone).
  useEffect(() => {
    if (p.tab !== 'home' || !install.nudge || sheet || (pushPromptShown && push.state === 'install')) return;
    const id = setTimeout(() => setSheet('install'), INSTALL_NUDGE_MS);
    return () => clearTimeout(id);
  }, [p.tab, install.nudge, sheet, push.state]);

  // Is this the admin?
  useEffect(() => {
    if (signedIn && !p.guest) api<{ admin: boolean }>('am_i_admin').then((r) => setAdmin(r.admin)).catch(() => {});
  }, [signedIn, p.guest]);

  // Still sitting somewhere (walked out of a game, closed the app in a lobby, the host called a
  // rematch)? Show it — with the way back and the way out. Checked on arriving here, on every tab
  // change, when the app comes back to the front, and when my chair changes on the server.
  const uidForTable = signedIn && p.online ? p.profile!.id : undefined;
  /** The nights I set or said yes to (the line on Inicio). */
  const [nights, setNights] = useState<NightCard[]>([]);
  const reloadTable = useCallback(() => {
    if (!uidForTable) return;
    loadMyTable().then(setTable).catch(() => {});
    loadMyNights().then(setNights).catch(() => {});
  }, [uidForTable]);
  useEffect(() => { reloadTable(); }, [reloadTable, p.tab]);
  useEffect(() => {
    if (!uidForTable) return;
    const onVisible = () => { if (document.visibilityState === 'visible') reloadTable(); };
    document.addEventListener('visibilitychange', onVisible);
    const ch = supabase.channel(`my-seat:${uidForTable}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_seats', filter: `user_id=eq.${uidForTable}` }, reloadTable)
      .subscribe();
    return () => { document.removeEventListener('visibilitychange', onVisible); supabase.removeChannel(ch); };
  }, [uidForTable, reloadTable]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); } catch (e) { setError(errText(e)); }
  };
  /** Leave the table from the main screen. A game in progress is given up for good (asked first). */
  const leaveMyTable = async () => {
    if (!table) return;
    const playing = table.phase === 'playing';
    setConfirmForfeit(false);
    setLeavingTable(true);
    setError(null);
    const ok = await leaveTable(table.roomId, playing);
    setLeavingTable(false);
    if (!ok) return setError(t.myTable.leaveFailed);
    // Ask the server where I stand now: if the game started between the card and the tap, I'm
    // still in it (a bot holds my chair) and the card has to say so instead of "you left".
    const now = await loadMyTable().catch(() => null);
    setTable(now);
    if (now?.roomId === table.roomId) return;
    forgetTable();
    setError(playing ? t.myTable.forfeited : t.myTable.left);
  };
  const linkGoogle = () => run(async () => {
    const { error: e } = await supabase.auth.linkIdentity({ provider: 'google', options: { redirectTo: authReturnUrl() } });
    if (e) throw new ApiError('link_failed');
  });
  /** A guest keeping their account: straight to Google, or (with email sign-in on) a choice of Google or their email. */
  const saveAccount = () => {
    if (!emailOn) return void linkGoogle();
    setSheet(null);
    setSaving(true);
  };
  const signInOr = (fn: () => void) => () => (signedIn ? fn() : p.onSignIn?.());
  /** «Jugar ahora»: the free 2 vs 2 line. Not in yet → come in first, then straight there (playNow.ts). */
  const playNow = () => {
    if (!p.online) return p.onPractice('2v2');
    if (!signedIn) { rememberPlayNow(); return p.onSignIn?.(); }
    p.onQueue?.(0, '2v2');
  };
  const acceptInboxInvite = async (inv: Invite, forfeit = false): Promise<'in_game' | void> => {
    if (!social) return;
    if (inv.tournament_id) {
      // Open it either way: the tournament's own screen says whether there's still room.
      social.answer(inv, true).catch(() => {});
      setSheet(null);
      p.onTournament?.(inv.tournament_id);
      return;
    }
    if (!inv.room_id) return;
    try {
      const joined = await joinInvitedRoom(inv.room_id, forfeit);
      if (joined === 'in_game') return 'in_game';
      social.answer(inv, true).catch(() => {});
      setSheet(null);
      p.onRoom?.(joined.roomId);
    } catch (e) {
      // The table started, filled up or closed: take the invite off the list, then say why.
      if (e instanceof ApiError && DEAD_INVITE.includes(e.code)) {
        social.hide(inv.id);
        if (!['room_full', 'game_in_progress'].includes(e.code)) throw new ApiError('table_gone');
      }
      throw e;
    }
  };

  let body: ReactNode;
  if (p.tab === 'home') {
    body = (
      <HomeTab
        profile={p.profile} guest={p.guest} online={p.online}
        dailyReady={dailyReady}
        table={table}
        leavingTable={leavingTable}
        notice={error}
        onResume={() => table && p.onRoom?.(table.roomId)}
        onLeaveTable={() => (table?.phase === 'playing' ? setConfirmForfeit(true) : leaveMyTable())}
        onDaily={signInOr(() => setSheet('coins'))}
        onAvatar={signInOr(() => p.onTab('profile'))}
        onPlayNow={playNow}
        onFriends={p.online ? signInOr(() => setQuickInvite('anyone')) : () => shareGame(t.shareText)}
        onMore={() => setSheet('more')}
        onNight={p.online ? signInOr(() => setSheet('night')) : undefined}
        nights={nights} onOpenNight={p.onNight}
        onLinkGoogle={p.guest ? saveAccount : undefined}
        missions={signedIn && missions.missions.length
          ? { done: missions.done, total: missions.missions.length, claimable: missions.claimable, onOpen: () => setSheet('missions') }
          : undefined}
        prizeBanner={<PrizeBanner claims={prizes.list} onOpen={(id) => setPrizeOpen({ id, back: false })} />}
        tournaments={
          <FeaturedTournaments enabled={p.online} onOpen={(id) => (signedIn ? p.onTournament?.(id, 'home') : p.onSignIn?.())} />
        }
        chests={
          <ChestSlots
            chests={chests}
            enabled={signedIn && !p.guest}
            onNeedAccount={() => (p.guest ? saveAccount() : p.onSignIn?.())}
            onChanged={reloadChests}
          />
        }
      />
    );
  } else if (!signedIn) {
    body = (
      <div className="tab-page tab-empty">
        <p>{p.online ? t.signedOutTab : t.onlineSoon}</p>
        {p.online && p.onSignIn && <button className="btn primary" onClick={p.onSignIn}>{t.signIn}</button>}
      </div>
    );
  } else if (p.tab === 'tables') {
    body = (
      <TablesTab
        guest={p.guest} onCustom={() => p.onCustom?.()} onRoom={(id) => p.onRoom?.(id)} onCode={() => setSheet('code')}
        friends={<FriendsSection profile={p.profile!} onQuickInvite={setQuickInvite} onWatch={p.onWatch} push={push} />}
        tournaments={<TournamentsSection uid={p.profile!.id} onCreate={() => p.onNewTournament?.()} onOpen={(id) => p.onTournament?.(id)} />}
      />
    );
  } else if (p.tab === 'profile') {
    body = <ProfileTab profile={p.profile!} guest={p.guest} onLinkGoogle={saveAccount} onTournament={p.onTournament} />;
  } else if (p.tab === 'shop' && SHOP_OPEN) {
    body = <ShopTab profile={p.profile!} guest={p.guest} onLinkGoogle={saveAccount} />;
  } else {
    body = <RankingTab me={p.profile!.id} />;
  }

  const modeSheet = sheet && typeof sheet === 'object' ? sheet : null;

  return (
    <GameShell
      tab={p.tab}
      onTab={p.onTab}
      badges={{ home: p.tab === 'home' ? 0 : missions.claimable }}
      top={<TopBar profile={p.profile} onSettings={() => setSheet('settings')} onInbox={signedIn && social ? () => setSheet('inbox') : undefined} inboxCount={inbox.count} onCoins={() => setSheet('coins')} onLevel={() => p.onTab('profile')} onSignIn={p.online ? p.onSignIn : undefined} />}
    >
      {body}
      {p.tab !== 'home' && error && <p className={error === t.shop.thanks ? 'note-ok center' : 'error'}>{error}</p>}

      {sheet === 'settings' && (
        <SettingsSheet onClose={() => setSheet(null)} onInstall={install.available ? () => setSheet('install') : undefined} extra={signedIn && (
          <>
            {p.online && <PushRow push={push} />}
            {p.online && <TableNoticesRow uid={p.profile!.id} />}
            {p.online && <LastSeenRow />}
            {p.online && <SpectatorsHearRow initial={p.profile?.spectators_hear ?? true} />}
            {admin && <button className="btn primary wide" onClick={() => { setSheet(null); p.onAdmin?.(); }}>🛡️ {t.admin.title}</button>}
            <button className="link-btn signout" onClick={() => supabase.auth.signOut()}>{t.signOut}</button>
          </>
        )} />
      )}
      {sheet === 'missions' && <MissionsSheet m={missions} onClose={() => setSheet(null)} onChest={reloadChests} />}
      {sheet === 'inbox' && social && (
        <InboxSheet summary={inbox} missions={missions} social={social} messages={messages}
          initialFriendId={typeof p.openInbox === 'string' ? p.openInbox : undefined} onClose={() => setSheet(null)}
          onAcceptInvite={acceptInboxInvite} onChestChanged={reloadChests}
          onOpenDaily={() => setSheet('coins')}
          onOpenChests={() => { setSheet(null); p.onTab('home'); }} />
      )}
      {sheet === 'coins' && p.profile && (
        <CoinsSheet profile={p.profile} guest={p.guest} onClose={() => setSheet(null)} onError={setError} onLinkGoogle={saveAccount} />
      )}
      {saving && <SaveAccountSheet onGoogle={() => { setSaving(false); void linkGoogle(); }} onClose={() => setSaving(false)} />}
      {confirmForfeit && table && (
        <Sheet onClose={() => setConfirmForfeit(false)} className="in-game-sheet">
          <h2>⚠️ {t.myTable.forfeitTitle}</h2>
          <p className="fine">{t.leaveSheet.forfeitSub.replace('{xp}', String(-LEAVER_XP))}</p>
          <button className="btn danger wide" disabled={leavingTable} onClick={leaveMyTable}>{t.leaveSheet.forfeit}</button>
          <button className="btn primary wide" onClick={() => { setConfirmForfeit(false); p.onRoom?.(table.roomId); }}>▶ {t.inGameAsk.back}</button>
          <button className="btn ghost wide" onClick={() => setConfirmForfeit(false)}>{t.cancel}</button>
        </Sheet>
      )}
      {quickInvite && (
        <QuickInviteSheet friend={quickInvite === 'anyone' ? null : quickInvite} myTable={table} onClose={() => setQuickInvite(null)}
          onRoom={(id) => { setQuickInvite(null); p.onRoom?.(id); }}
          onCustom={(friendId) => { setQuickInvite(null); p.onCustom?.(friendId); }}
          onCode={() => { setQuickInvite(null); setSheet('code'); }}
          onNight={() => { setQuickInvite(null); setSheet('night'); }}
          onShareGame={() => { setQuickInvite(null); shareGame(t.shareText); }} />
      )}
      {sheet === 'more' && (
        <MoreModesSheet
          onMode={(mode) => setSheet({ mode })}
          onArcade={() => setSheet('arcade')}
          onPractice={() => p.onPractice('2v2')}
          onTournaments={signedIn ? () => { setSheet(null); p.onTab('tables'); } : undefined}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'night' && <NightFormSheet onClose={() => setSheet(null)} onCreated={(code) => { setSheet(null); p.onNight?.(code); }} />}
      {sheet === 'code' && <CodeSheet onClose={() => setSheet(null)} onJoined={(id) => p.onRoom?.(id)} onTournament={(code) => p.onTournamentCode?.(code)} />}
      {sheet === 'install' && <InstallSheet install={install} onClose={() => setSheet(null)} />}
      {sheet === 'push' && <PushPromptSheet push={push} onInstall={() => setSheet('install')} onClose={closeSheet} />}
      {sheet === 'arcade' && (
        <ArcadeSheet
          profile={p.profile} online={p.online} onSignIn={p.onSignIn} onClose={() => setSheet(null)}
          onPractice={() => p.onPractice('2v2', 'arcade')}
          onOnline={() => { setSheet(null); p.onQueue?.(0, '2v2', 'arcade'); }}
          onPrivate={() => run(async () => {
            const r = await seat<{ roomId: string }>('create_custom', { settings: { ruleset: 'arcade', turnSeconds: 25, visibility: 'private' } });
            if (!r) return;
            setSheet(null);
            p.onRoom?.(r.roomId);
          })}
        />
      )}
      {prizeClaim && (
        <PrizeClaimSheet claim={prizeClaim} autoCheck={prizeOpen?.back} onClose={() => setPrizeOpen(null)} onChanged={prizes.reload} />
      )}
      {modeSheet && (
        <ModeSheet
          mode={modeSheet.mode} profile={p.profile} guest={p.guest} online={p.online}
          onSala={(stake) => { setSheet(null); p.onQueue?.(stake, modeSheet.mode); }}
          onPractice={() => p.onPractice(modeSheet.mode)}
          onSignIn={p.onSignIn}
          onClose={() => setSheet(null)}
        />
      )}
    </GameShell>
  );
}

export function CoinsSheet({ profile, guest, onClose, onError, onLinkGoogle, call = api }: {
  profile: Profile; guest: boolean; onClose: () => void; onError: (e: string) => void; onLinkGoogle: () => void;
  /** How the sheet reaches the server (the preview harness passes a stand-in). */
  call?: (action: string) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const errText = useErrorText();
  const saveLabel = useSaveAccountLabel();
  const [busy, setBusy] = useState(false);
  const daily = canClaimDaily(profile);
  const rescue = profile.chips < CHIPS.rescueBelow && (!profile.last_rescue || profile.last_rescue < new Date().toISOString().slice(0, 10));
  const claim = (action: string) => async () => {
    setBusy(true);
    try {
      await call(action);
      if (action === 'claim_daily') navidadGift(); // the Aguinaldo was collected (bells in Navidad only)
    } catch (e) { onError(errText(e)); } finally { setBusy(false); onClose(); }
  };
  return (
    <Sheet onClose={onClose}>
      <h2>🪙 {t.getChips}</h2>
      <p className="big-balance">{profile.chips.toLocaleString()} <small>{t.chips}</small></p>
      {guest ? (
        <>
          <p className="fine">{t.guestBannerSub}</p>
          <button className="btn primary wide" onClick={onLinkGoogle}>{saveLabel}</button>
        </>
      ) : (
        <div className="menu">
          <button className="btn daily big-btn" disabled={!daily || busy} onClick={claim('claim_daily')}>
            🎁 {t.dailyClaim}
            {!daily && <small>{t.dailyTomorrow}</small>}
          </button>
          <button className="btn ghost big-btn" disabled={!rescue || busy} onClick={claim('rescue')}>
            🛟 {t.rescueClaim}
            {!rescue && <small>{t.rescueNotYet}</small>}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** One box for both: 4 letters = a table, 5 letters = a tournament. */
export function CodeSheet({ onClose, onJoined, onTournament }: { onClose: () => void; onJoined: (roomId: string) => void; onTournament: (code: string) => void }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const seat = useSeat();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = code.length === 4 || code.length === 5;
  const join = async () => {
    if (code.length === 5) return onTournament(code);
    setBusy(true);
    setError(null);
    try {
      const r = await seat<{ roomId: string }>('join_room', { code });
      if (r) return onJoined(r.roomId);
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  };
  return (
    <Sheet onClose={onClose}>
      <h2>🔑 {t.joinByCode}</h2>
      <input className="text-input code-input big" placeholder={t.code} value={code} maxLength={5} autoFocus
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && valid && join()} />
      <p className="fine">{t.codeHint}</p>
      {error && <p className="error">{error}</p>}
      <button className="btn primary wide" disabled={!valid || busy} onClick={join}>{t.join}</button>
    </Sheet>
  );
}

// ---------- tabs ----------

export function TablesTab({ guest, onCustom, onRoom, onCode, tournaments, friends, open }: {
  guest: boolean; onCustom: () => void; onRoom: (id: string) => void; onCode: () => void; tournaments: ReactNode; friends?: ReactNode;
  /** The open tables, already drawn (the preview gallery); the live list otherwise. */
  open?: ReactNode;
}) {
  const { t } = useI18n();
  const errText = useErrorText();
  const seat = useSeat();
  const [error, setError] = useState<string | null>(null);
  const joinOpen = async (roomId: string) => {
    setError(null);
    try {
      const r = await seat<{ roomId: string }>('join_room', { roomId });
      if (r) onRoom(r.roomId);
    } catch (e) {
      setError(errText(e));
    }
  };
  return (
    <div className="tab-page">
      <h2 className="tab-title">👥 {t.friendsTitle}</h2>
      <p className="fine">{t.friendsSub}</p>
      {friends}
      <div className="tab-actions">
        <button className="btn primary" onClick={onCustom}>＋ {t.quick.private}</button>
        <button className="btn ghost" onClick={onCode}>🔑 {t.quick.code}</button>
      </div>
      <button className="btn wa" onClick={() => shareGame(t.shareText)}>📲 {t.shareGame}</button>
      {guest && <p className="fine people-only">🔒 {t.guestFreeOnly}</p>}
      {tournaments}
      {open ?? <OpenTables guest={guest} onJoin={joinOpen} />}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

export function ProfileTab({ profile, guest, onLinkGoogle, onTournament, sample }: {
  profile: Profile; guest: boolean; onLinkGoogle: () => void; onTournament?: (id: string) => void;
  /** Numbers to show instead of the player's own (the preview gallery only). */
  sample?: { stats?: PlayerStats; history?: TournamentHistoryRow[] };
}) {
  const { t } = useI18n();
  const saveLabel = useSaveAccountLabel();
  const [renaming, setRenaming] = useState(false);
  const liveStats = usePlayerStats([profile.id])[profile.id];
  const liveHistory = useTournamentHistory(profile.id);
  const stats = sample?.stats ?? liveStats;
  const history = sample?.history ?? liveHistory;
  const level = levelFromXp(profile.xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  const winRate = stats?.games ? Math.round((100 * stats.wins) / stats.games) : 0;
  const idLine = (
    <>
      {profile.friend_code && <small className="player-code" title={t.names.codeTitle}>#{profile.friend_code}</small>}
      <button className="link-btn rename-btn" onClick={() => setRenaming(true)}>✏️ {t.names.change}</button>
    </>
  );
  const levelBox = (
    <>
      <LevelBadge xp={profile.xp} big />
      <div className="xp-bar wide"><span style={{ width: `${(100 * (profile.xp - from)) / (to - from)}%` }} /></div>
      <small className="fine">{(to - profile.xp).toLocaleString()} {t.xpToNext} {level + 1}</small>
    </>
  );
  const statsBox = (
    <>
      <h3 className="section-title">{t.myStats}</h3>
      <div className="stat-grid">
        <div><b>{stats?.games ?? 0}</b><small>{t.stats.games}</small></div>
        <div><b>{winRate}%</b><small>{t.stats.winRate}</small></div>
        <div><b>{stats?.capicuas ?? 0}</b><small>{t.stats.capicuas}</small></div>
        <div><b>{stats?.pollonas ?? 0}</b><small>{t.stats.pollonas}</small></div>
        <div><b>🏆 {stats?.tournaments_won ?? 0}</b><small>{t.tour.trophies}</small></div>
        <div><b>🪙 {(stats?.biggest_pot ?? 0).toLocaleString()}</b><small>{t.stats.biggestPot}</small></div>
      </div>
    </>
  );
  return (
    <div className="tab-page profile-page">
      {/* El patio: the same pieces — the player in their chair, the name on a plate, the level on a card, the numbers on a slate. */}
      <PhotoPicker profile={profile} level={level} />
      <h2 className="tab-title">{profile.display_name}</h2>
      {PATIO ? <div className="p-prof-row">{idLine}</div> : idLine}
      {renaming && <RenameSheet profile={profile} onClose={() => setRenaming(false)} />}
      {PATIO ? <div className="p-card p-prof-level">{levelBox}</div> : levelBox}
      <ChipBalance profile={profile} />
      {PATIO ? <div className="p-slate p-prof-stats">{statsBox}</div> : statsBox}
      <h3 className="section-title">🏆 {t.tour.history}</h3>
      <TournamentHistoryList rows={history} self onOpen={onTournament} />
      <LookPicker />
      {guest && (
        <section className="guest-card">
          <strong>👤 {t.guestBanner}</strong>
          <small>{t.guestBannerSub}</small>
          <button className="btn primary" onClick={onLinkGoogle}>{saveLabel}</button>
        </section>
      )}
      <button className="link-btn signout" onClick={() => supabase.auth.signOut()}>{t.signOut}</button>
    </div>
  );
}

/** The big profile picture: tap it to pick a photo from the phone; Google photo / remove underneath. */
export function PhotoPicker({ profile, level }: { profile: Profile; level: number }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googlePhoto, setGooglePhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!onlineEnabled) return;
    supabase.auth.getUser().then(({ data }) => {
      const u = data.user;
      const id = u?.identities?.find((i) => i.provider === 'google')?.identity_data;
      const photo = id?.avatar_url ?? id?.picture ?? u?.user_metadata?.avatar_url ?? u?.user_metadata?.picture;
      setGooglePhoto(typeof photo === 'string' && photo.startsWith('https://') ? photo : null);
    });
  }, []);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const current = profile.avatar_url ?? null;
  const pick = (
    <button className={`avatar-card big photo-pick ${busy ? 'busy' : ''}`} disabled={busy} onClick={() => file.current?.click()} aria-label={t.photo.change}>
      <span className="avatar-face"><Avatar name={profile.display_name} url={current} /></span>
      <span className="avatar-star">{level}</span>
      <span className="photo-cam" aria-hidden>{busy ? '⏳' : '📷'}</span>
    </button>
  );
  return (
    <>
      {PATIO ? <span className="p-ch blue p-prof-seat"><ChairArt />{pick}</span> : pick}
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) run(() => uploadAvatar(profile.id, f, current));
      }} />
      <div className="photo-actions">
        <button className="link-btn" disabled={busy} onClick={() => file.current?.click()}>{current ? t.photo.change : t.photo.add}</button>
        {googlePhoto && current !== googlePhoto && (
          <button className="link-btn" disabled={busy} onClick={() => run(() => setAvatar('google', current))}>{t.photo.useGoogle}</button>
        )}
        {current && <button className="link-btn" disabled={busy} onClick={() => run(() => setAvatar(null, current))}>{t.photo.remove}</button>}
      </div>
      {error && <p className="error">{error}</p>}
    </>
  );
}

export interface RankRow { id: string; display_name: string; xp: number; chips: number; wins: number; avatar_url: string | null }
type RankBy = 'xp' | 'chips' | 'wins';

function RankingTab({ me }: { me: string }) {
  const [by, setBy] = useState<RankBy>('xp');
  const [rows, setRows] = useState<RankRow[] | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const cardStats = usePlayerStats(card ? [card] : [])[card ?? ''];
  useEffect(() => {
    setRows(null);
    supabase.from('profiles').select('id, display_name, xp, chips, wins, avatar_url').order(by, { ascending: false }).limit(50)
      .then(({ data }) => setRows((data ?? []).map((r) => ({ ...r, chips: Number(r.chips) })) as RankRow[]));
  }, [by]);
  return (
    <RankingList rows={rows} by={by} onBy={setBy} me={me} onCard={setCard}>
      {card && cardStats && <ProfileCard stats={cardStats} onClose={() => setCard(null)} />}
    </RankingList>
  );
}

/** The ranking as drawn: the three ways to sort it and the rows (the tab above fetches them). */
export function RankingList({ rows, by, onBy, me, onCard, children }: {
  rows: RankRow[] | null; by: RankBy; onBy: (by: RankBy) => void; me: string; onCard: (id: string) => void; children?: ReactNode;
}) {
  const { t } = useI18n();
  const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}`;
  return (
    <div className="tab-page">
      <h2 className="tab-title">🏆 {t.rankingTitle}</h2>
      <div className="seg">
        <button className={by === 'xp' ? 'on' : ''} onClick={() => onBy('xp')}>{t.byLevel}</button>
        <button className={by === 'chips' ? 'on' : ''} onClick={() => onBy('chips')}>{t.byChips}</button>
        <button className={by === 'wins' ? 'on' : ''} onClick={() => onBy('wins')}>{t.byWins}</button>
      </div>
      <ol className="rank-list">
        {rows?.map((r, i) => (
          <li key={r.id} className={`${r.id === me ? 'me' : ''} ${i < 3 ? `top top-${i + 1}` : ''}`} onClick={() => onCard(r.id)} role="button" tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && onCard(r.id)}>
            <span className="rank-pos">{medal(i)}</span>
            <span className="avatar"><Avatar name={r.display_name} url={r.avatar_url} /></span>
            <span className="rank-name">{r.display_name}<LevelBadge xp={r.xp} /></span>
            <b className="rank-value">{by === 'xp' ? `${levelFromXp(r.xp)}` : by === 'chips' ? `🪙 ${r.chips.toLocaleString()}` : r.wins}</b>
          </li>
        ))}
      </ol>
      {rows === null && <p className="fine">{t.loading}</p>}
      {children}
    </div>
  );
}

// ---------- sign-in, name, queue, custom form, open tables ----------

/**
 * The invitation itself, for someone who opened an invite link without being signed in: who is
 * waiting, what is being played, and — when the table can't be joined any more — that, plainly.
 * `peek`: undefined while the server is asked, null when it couldn't say (older server, no signal).
 */
export function InviteWelcome({ invited, peek, night }: {
  invited: LinkInvite; peek: InvitePeek | null | undefined | 'gone';
  /** What the server says a night's link leads to. */
  night?: NightLook | null | 'gone';
}) {
  const { t } = useI18n();
  const emailOn = useEmailSignIn();
  const s = t.social;
  if (invited.kind === 'night') return <NightWelcome look={night} />;
  if (invited.kind === 'tournament') {
    return (
      <section className="invite-welcome" aria-live="polite">
        <span className="invite-welcome-icon" aria-hidden>🏆</span>
        <h2>{s.welcomeTour}</h2>
        <p>{s.welcomeTourEnter}</p>
      </section>
    );
  }
  const table = <span className="invite-welcome-code">{invited.code}</span>;
  if (peek === 'gone' || (peek && peek.state !== 'open')) {
    const why = peek === 'gone' ? s.welcomeGone : peek.state === 'started' ? s.welcomeStarted : s.welcomeFull;
    return (
      <section className="invite-welcome" aria-live="polite">
        <span className="invite-welcome-icon" aria-hidden>🁫</span>
        <h2>{s.welcomeTable} {table}</h2>
        <p className="bad">{why}</p>
      </section>
    );
  }
  return (
    <section className="invite-welcome" aria-live="polite">
      <span className="invite-welcome-icon" aria-hidden>🁫</span>
      <h2>{peek?.host ? <>{peek.host} {s.welcomeFrom}</> : s.welcomeTitle}</h2>
      <p>{s.welcomeTable} {table}</p>
      {peek === undefined && <p>{s.welcomeChecking}</p>}
      {peek && (
        <div className="invite-welcome-facts">
          <span>{peek.ruleset === 'arcade' ? '⚡ Arcade' : t.modes[peek.mode]?.short ?? peek.mode}</span>
          <span>{peek.stake ? `🪙 ${peek.stake.toLocaleString()}` : t.inbox.free}</span>
          <span>{s.welcomeSeats.replace('{n}', String(peek.seated)).replace('{m}', String(peek.seats))}</span>
        </div>
      )}
      <p>{peek && peek.stake > 0 ? (emailOn ? s.welcomeChipsEmail : s.welcomeChips) : s.welcomeEnter}</p>
    </section>
  );
}

/** Asks the server what an invite link leads to (no account needed). */
function useInvitePeek(invited: LinkInvite | undefined): InvitePeek | null | undefined | 'gone' {
  const [peek, setPeek] = useState<InvitePeek | null | undefined | 'gone'>(undefined);
  const code = invited?.kind === 'table' ? invited.code : null;
  useEffect(() => {
    if (!code) return;
    let on = true;
    setPeek(undefined);
    api<InvitePeek>('invite_peek', { code })
      .then((r) => { if (on) setPeek(r?.code ? r : null); })
      // "No such table" is an answer; anything else (no signal, an older server) just leaves the plain invitation.
      .catch((e) => { if (on) setPeek(e instanceof ApiError && e.code === 'room_not_found' ? 'gone' : null); });
    return () => { on = false; };
  }, [code]);
  return peek;
}

/** Asks the server what a night's link leads to (no account needed). */
function useNightLook(invited: LinkInvite | undefined): NightLook | null | undefined | 'gone' {
  const [look, setLook] = useState<NightLook | null | undefined | 'gone'>(undefined);
  const code = invited?.kind === 'night' ? invited.code : null;
  useEffect(() => {
    if (!code) return;
    let on = true;
    setLook(undefined);
    api<NightLook>('night_look', { code })
      .then((r) => { if (on) setLook(r?.code ? r : null); })
      .catch((e) => { if (on) setLook(e instanceof ApiError && e.code === 'night_not_found' ? 'gone' : null); });
    return () => { on = false; };
  }, [code]);
  return look;
}

export function SignIn({ onBack, invited, known }: {
  onBack: () => void;
  /** Came by an invite link: the invitation shows on top, and signing in seats them at that table. */
  invited?: LinkInvite;
  /** The preview gallery: what the server would say, already in hand (nothing is asked) — and the email steps, opened. */
  known?: { peek: InvitePeek | null | undefined | 'gone'; night?: NightLook | null | 'gone'; email?: EmailFormStart; send?: typeof sendEmailCode; check?: typeof checkEmailCode };
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const providers = useAuthProviders();
  const emailOn = useEmailSignIn();
  /** «Entrar con correo» was tapped: the address and the code take the place of the buttons. */
  const [byEmail, setByEmail] = useState(!!known?.email);
  const asked = useInvitePeek(known ? undefined : invited);
  const peek = known ? known.peek : asked;
  const askedNight = useNightLook(known ? undefined : invited);
  const night = known ? known.night : askedNight;
  // A night that was called off, is over or never existed: nothing to come in for.
  const nightClosed = invited?.kind === 'night' && (night === 'gone' || (!!night && (night.cancelled || night.state === 'over')));
  const social = async (provider: 'google' | 'apple') => {
    setBusy(true);
    setError(false);
    const { error: authError } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: authReturnUrl() } });
    if (authError) {
      setBusy(false);
      setError(true);
    }
  };
  const guest = async () => {
    setBusy(true);
    setError(false);
    const { error: authError } = await supabase.auth.signInAnonymously();
    setBusy(false);
    setError(!!authError);
  };
  // The table can't be joined any more: nothing to sign in for — offer the way home instead.
  const closed = nightClosed || (!!invited && invited.kind === 'table' && (peek === 'gone' || (!!peek && peek.state !== 'open')));
  // A table that plays for chelitos doesn't take guests.
  const forChips = !!invited && !!peek && peek !== 'gone' && peek.stake > 0;
  return (
    <div className={`screen ${invited ? 'signin-invited' : ''} ${byEmail ? 'by-email' : ''}`}>
      <button className="link-btn back" onClick={byEmail ? () => setByEmail(false) : onBack}>← {byEmail ? t.email.otherWays : invited ? t.social.welcomeHome : t.back}</button>
      <h1 className="logo small">Capicúa</h1>
      {invited ? <InviteWelcome invited={invited} peek={peek} night={night} /> : <h2 className="screen-title">{t.signInTitle}</h2>}
      {closed ? (
        <div className="menu">
          <button className="btn primary big-btn" onClick={onBack}>{t.social.welcomeHome}</button>
        </div>
      ) : byEmail ? (
        <div className="menu">
          <EmailCodeForm use="signin" start={known?.email} send={known?.send} check={known?.check} />
        </div>
      ) : (
        <div className="menu">
          <button className="btn primary big-btn" onClick={() => social('google')} disabled={busy}>{t.google}</button>
          {providers.apple && (
            <button className="btn big-btn apple-signin" onClick={() => social('apple')} disabled={busy}>
              <AppleLogoIcon size={24} weight="fill" aria-hidden />
              <span>{t.apple}</span>
            </button>
          )}
          {emailOn && <button className="btn ghost big-btn" onClick={() => { setError(false); setByEmail(true); }} disabled={busy}>{t.email.button}</button>}
          {!invited && (
            <button className="btn ghost big-btn" disabled>
              {t.whatsapp}
              <small className="soon">{t.soon}</small>
            </button>
          )}
          {!forChips && <button className="btn ghost big-btn" onClick={guest} disabled={busy}>{t.guest}</button>}
          {error && <p className="error" role="alert">{t.authFailed}</p>}
          {/* The guest small print is about chip tables: no use to someone invited to a free one. */}
          {!invited && <p className="fine">{emailOn ? t.guestNoteEmail : t.guestNote}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * Before playing: pick a name. Google's first name comes filled in; a player whose
 * name another player had first sees it here too, marked as taken, with free ones to tap.
 */
export function NamePrompt({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const tooLong = profile.display_name.trim().length > NAME_MAX;
  const prefilled = profile.display_name === 'Jugador' ? '' : fitName(profile.display_name);
  return (
    <div className="screen">
      <h1 className="logo small">Capicúa</h1>
      <h2 className="screen-title">{t.yourName}</h2>
      <p className="fine name-why">{tooLong ? t.names.tooLong : t.names.unique}</p>
      <div className="menu">
        <NameEditor initial={prefilled} submitLabel={t.save} onSaved={reloadProfile} />
      </div>
    </div>
  );
}

/** Perfil → Cambiar nombre: once every 7 days (the first change after picking it is free). */
export function RenameSheet({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { t, lang } = useI18n();
  const next = nextRename(profile.name_changed_at);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet rename-sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{t.names.change}</h2>
        {next ? (
          <p className="fine">{t.names.cooldown.replace('{date}', new Date(next).toLocaleDateString(lang === 'es' ? 'es-DO' : 'en-US', { day: 'numeric', month: 'long' }))}</p>
        ) : <>
          <p className="fine">{t.names.every.replace('{n}', String(RENAME_DAYS))}</p>
          <NameEditor initial={profile.display_name} current={profile.display_name} submitLabel={t.save} onSaved={() => { reloadProfile(); onClose(); }} />
        </>}
        {profile.friend_code && <p className="fine">{t.names.codeStays.replace('{code}', profile.friend_code)}</p>}
        <button className="btn ghost wide" onClick={onClose}>{t.close}</button>
      </div>
    </div>
  );
}

export interface OpenTable { id: string; code: string; mode: Mode; stake: number; rules: { target: number; ruleset?: Ruleset; tranque?: string }; seated: number; host: string }

function OpenTables({ guest, onJoin }: { guest: boolean; onJoin: (roomId: string) => void }) {
  const [tables, setTables] = useState<OpenTable[] | null>(null);
  const load = useCallback(async () => {
    const { data: rooms } = await supabase.from('rooms').select('id, code, mode, stake, rules, host')
      .eq('kind', 'custom').eq('visibility', 'public').eq('phase', 'lobby').order('created_at', { ascending: false }).limit(20);
    if (!rooms?.length) return setTables([]);
    const { data: seats } = await supabase.from('room_seats').select('room_id, user_id, name').in('room_id', rooms.map((r) => r.id));
    setTables(rooms.map((r) => ({
      ...r,
      seated: seats?.filter((s) => s.room_id === r.id).length ?? 0,
      host: seats?.find((s) => s.room_id === r.id && s.user_id === r.host)?.name ?? '',
    })) as OpenTable[]);
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [load]);

  return <OpenTablesCard tables={tables} guest={guest} onJoin={onJoin} onRefresh={load} />;
}

const OPEN_CHAIRS: Record<Mode, ChairColor[]> = { '1v1': ['blue', 'red'], '2v2': ['blue', 'red', 'blue', 'red'], ffa: ['blue', 'red', 'grn', 'amb'] };
const OPEN_ROT = [0, 90, 180, 270] as const;

/** The open tables as drawn (the list above fetches them). */
export function OpenTablesCard({ tables, guest, onJoin, onRefresh }: {
  tables: OpenTable[] | null; guest: boolean; onJoin: (roomId: string) => void; onRefresh: () => void;
}) {
  const { t } = useI18n();
  return (
    <section className={`card ${PATIO ? 'p-open' : ''}`}>
      <div className="card-head">
        <h3>{t.openTables}</h3>
        <button className="link-btn" onClick={onRefresh}>{t.refresh}</button>
      </div>
      {tables?.length === 0 && <p className="fine">{t.noOpenTables}</p>}
      {tables?.map((r) => {
        const chairs = OPEN_CHAIRS[r.mode];
        return (
          <button key={r.id} className={`open-table ${guest && r.stake ? 'locked' : ''}`} disabled={guest && r.stake > 0} onClick={() => onJoin(r.id)}>
            {/* El patio: the table from above — as many chairs taken as people seated, the rest free. */}
            {PATIO && (
              <span className={`p-open-scene n${chairs.length}`} aria-hidden>
                <i className="p-open-table" />
                {chairs.map((c, i) => (
                  <Chair key={i} className={`s${chairs.length === 2 ? i * 2 : i}`} color={c} rot={OPEN_ROT[chairs.length === 2 ? i * 2 : i]} empty={i >= r.seated}>
                    {i < r.seated ? <span className="p-pers"><span className="p-av">{i === 0 ? (r.host.trim()[0] ?? '').toUpperCase() : ''}</span></span> : <span className="p-plus">+</span>}
                  </Chair>
                ))}
              </span>
            )}
            <span>{r.rules.ruleset === 'arcade' ? <b>⚡ {t.arcade.name} · {t.arcade.goal}</b> : <><b>{t.modes[r.mode].name}</b> · {t.targetLbl} {r.rules.target}{r.rules.tranque === 'team' ? ` · ${t.reglasChip.general}` : ''}</>}</span>
            <span className="fine">{r.host} · {r.seated}/{r.mode === '1v1' ? 2 : 4} {t.players}</span>
            <span className="ot-stake">{r.stake ? `${guest ? '🔒' : '🪙'} ${r.stake.toLocaleString()}` : t.free}</span>
          </button>
        );
      })}
    </section>
  );
}

/** When to suggest something else: sooner when nobody else is searching, later when a table is just slow to fill. */
const QUIET_AFTER_S = { alone: 20, slow: 60, again: 120 };

export function QueueScreen({ stake, mode, ruleset = 'traditional', notice, onMatched, onCancel, onPractice, onCustom }: {
  stake: number; mode: Mode; ruleset?: Ruleset; notice?: string; onMatched: (roomId: string) => void; onCancel: () => void;
  /** Few players around: leave the line and play the bots offline instead. */
  onPractice?: (mode: Mode, ruleset: Ruleset) => void;
  /** …or open a private table to bring friends. */
  onCustom?: () => void;
}) {
  const { t } = useI18n();
  const [waiting, setWaiting] = useState(1);
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  /** "Seguir esperando" hides the suggestion; it comes back a while later. */
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const s = await api<{ roomId?: string; waiting?: number; idle?: boolean }>('queue_status');
        if (!alive) return;
        if (s.roomId) return onMatched(s.roomId);
        if (s.idle) return onCancel();
        if (s.waiting) setWaiting(s.waiting);
      } catch { /* try again next round */ }
    };
    poll();
    const id = setInterval(poll, 3000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; clearInterval(id); clearInterval(clock); };
  }, [onMatched, onCancel]);

  const secs = Math.floor((now - started) / 1000);
  const alone = waiting <= 1;
  // A free table seats bots by itself after a short wait, so there is nothing else to suggest there.
  const botsAfterMs = botFillWaitMs(mode, stake, 1);
  const botsIn = botsAfterMs === null ? null : Math.max(0, Math.ceil(botsAfterMs / 1000) - secs);
  const quiet = !!onPractice && botsIn === null && (dismissedAt === null
    ? secs >= (alone ? QUIET_AFTER_S.alone : QUIET_AFTER_S.slow)
    : secs - dismissedAt >= QUIET_AFTER_S.again);
  // Leaving the line has to reach the server (or a table shows up later with me in it): try twice.
  const leaveThen = async (go: () => void) => {
    await api('queue_leave').catch(() => new Promise((r) => setTimeout(r, 600)).then(() => api('queue_leave')).catch(() => {}));
    go();
  };
  const meta = ruleset === 'arcade' ? `⚡ ${t.arcade.name} · ${t.arcade.goal}` : `${stake === 0 ? `🤝 ${t.friendly}` : `${t.sala} ${stake.toLocaleString()}`} · ${t.modes[mode].name}`;
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  return (
    <div className={`screen center queue-screen ${PATIO ? 'p-queue' : ''} ${quiet ? 'quiet' : ''}`}>
      {PATIO ? (
        // El patio: the same title, clock and count, on a table that waits with its chairs empty
        // (who else is in line is not known here, so no one is drawn).
        <>
          <i className="p-deco" aria-hidden><PatioGround /><Prop kind="plant" className="p-queue-plant" /></i>
          <header className="p-queue-head p-slate">
            <h2 className="screen-title">{t.searching}</h2>
            <p className="queue-meta">{meta}</p>
          </header>
          <div className={`p-mesa p-queue-mesa mode-${mode}`}>
            <span className="p-mesa-table p-wood">
              <span className="p-felt">
                <span className="searching-tiles" aria-hidden><span /><span /><span /></span>
                <p className="queue-clock">{clock}</p>
                <p className="fine">{waiting} {t.inQueue}</p>
              </span>
            </span>
            <span className="p-mesa-seat bottom" aria-hidden><Chair color="blue" rot={180} /></span>
            <span className="p-mesa-seat top" aria-hidden><Chair color={mode === '2v2' ? 'blue' : mode === 'ffa' ? 'grn' : 'red'} rot={0} empty /></span>
            {mode !== '1v1' && <span className="p-mesa-seat left" aria-hidden><Chair color={mode === 'ffa' ? 'amb' : 'red'} rot={270} empty /></span>}
            {mode !== '1v1' && <span className="p-mesa-seat right" aria-hidden><Chair color="red" rot={90} empty /></span>}
          </div>
        </>
      ) : (
        <>
          <div className="searching-tiles" aria-hidden><span /><span /><span /></div>
          <h2 className="screen-title">{t.searching}</h2>
          <p className="queue-meta">{meta}</p>
          <p className="queue-clock">{clock}</p>
          <p className="fine">{waiting} {t.inQueue}</p>
        </>
      )}
      {/* A free table: bots sit down by themselves. With fichas at stake they only complete a table that already has two people. */}
      {botsIn !== null ? <p className="fine queue-bots" role="status">{botsIn > 0 ? t.botsIn.replace('{n}', String(botsIn)) : t.botsNow}</p>
        : botsAllowed(mode, stake) && <p className="fine">{t.botsSoon}</p>}
      {notice && <p className="note-ok">{notice}</p>}
      {quiet && (
        <section className="card quiet-card" role="status">
          <b>{alone ? t.quiet.aloneTitle : t.quiet.slowTitle}</b>
          <p>{alone ? t.quiet.alone : t.quiet.slow}</p>
          <button className="btn primary wide" onClick={() => leaveThen(() => onPractice!(mode, ruleset))}>
            🤖 {t.quiet.practice}<small>{t.quiet.practiceSub}</small>
          </button>
          {onCustom && ruleset !== 'arcade' && (
            <button className="btn ghost wide" onClick={() => leaveThen(onCustom)}>👥 {t.quiet.friends}</button>
          )}
          <button className="link-btn" onClick={() => setDismissedAt(secs)}>{t.quiet.keepWaiting}</button>
        </section>
      )}
      <button className={`btn ghost ${PATIO ? 'p-queue-cancel' : ''}`} onClick={() => leaveThen(onCancel)}>{t.cancel}</button>
    </div>
  );
}

export function CustomForm({ profile, guest = false, inviteFriend, onBack, onCreated }: {
  profile: Profile; guest?: boolean; onBack: () => void; onCreated: (roomId: string) => void;
  /** Came here from «Invitar» on a friend: the invite goes out with the table. */
  inviteFriend?: string;
}) {
  const { t } = useI18n();
  const errText = useErrorText();
  const seat = useSeat();
  const social = useSocial();
  /** «Avisar a mis amigos»: on unless they untick it (offered to someone who has friends to tell). */
  const [announce, setAnnounce] = useState(true);
  const hasFriends = !!social?.friends.length;
  const [c, setC] = useState<CustomSettings>({
    ruleset: 'traditional', mode: '2v2', stake: guest ? 0 : 500, target: 200, capicuaBonus: true, paseCorridoBonus: true, paseSalidaBonus: true,
    turnSeconds: TURN_SECONDS.customDefault, visibility: 'private', reglas: 'patio', redeal5: false, bonusPoints: 25,
  });
  const bonus = c.bonusPoints ?? 25;
  const arcade = c.ruleset === 'arcade';
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof CustomSettings>(k: K, v: CustomSettings[K]) => setC((x) => ({ ...x, [k]: v }));

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await seat<{ roomId: string }>('create_custom', { settings: c, announce: hasFriends && announce, ...(inviteFriend ? { invite: inviteFriend } : {}) });
      if (r) return onCreated(r.roomId);
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  };

  const Seg = <T extends string | number | boolean>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) => (
    <div className="seg">
      {options.map(([v, label]) => <button key={String(v)} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  );

  return (
    <div className="screen">
      <div className="hub-top">
        <button className="link-btn back" onClick={onBack}>← {t.back}</button>
        <ChipBalance profile={profile} />
      </div>
      <h2 className="screen-title">{t.createCustom}</h2>
      <section className="card form">
        <label className="label">{t.arcade.ruleset}</label>
        <Seg value={c.ruleset ?? 'traditional'} options={[['traditional', t.arcade.traditional], ['arcade', `⚡ ${t.arcade.name}`]]} onChange={(v) => set('ruleset', v)} />
        {arcade ? <p className="fine left">{t.arcade.tagline}</p> : <>
        <label className="label">{t.modeLbl}</label>
        <Seg value={c.mode} options={MODES.map((m) => [m, t.modes[m].name])} onChange={(v) => set('mode', v)} />
        {c.mode === '2v2' && <>
          <label className="label">{t.reglasLbl}</label>
          <Seg value={c.reglas ?? 'patio'} options={REGLAS.map((r) => [r, t.reglas[r]])} onChange={(v) => set('reglas', v)} />
          <p className="fine left">{t.reglasHelp[c.reglas ?? 'patio']}</p>
        </>}
        <label className="label">{t.stakePerPlayer}</label>
        {guest ? (
          <p className="fine left people-only">🔒 {t.guestFreeOnly}</p>
        ) : (
          <>
            <div className="join-row">
              <input className="text-input" type="number" min={0} step={50} value={c.stake}
                onChange={(e) => set('stake', Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
            </div>
            <Seg value={c.stake} options={[[0, t.free], [250, '250'], [500, '500'], [1000, '1,000'], [2500, '2,500']]} onChange={(v) => set('stake', v)} />
          </>
        )}
        <label className="label">{t.targetLbl}</label>
        <Seg value={c.target} options={[[100, '100'], [150, '150'], [200, '200']]} onChange={(v) => set('target', v)} />
        <label className="label">{t.bonusesLbl}</label>
        <div className="seg">
          <button className={c.capicuaBonus ? 'on' : ''} onClick={() => set('capicuaBonus', !c.capicuaBonus)}>{c.capicuaBonus ? '✓ ' : ''}{t.capicuaBonusLbl} +{bonus}</button>
          <button className={c.paseCorridoBonus ? 'on' : ''} onClick={() => set('paseCorridoBonus', !c.paseCorridoBonus)}>{c.paseCorridoBonus ? '✓ ' : ''}{t.paseBonusLbl} +{bonus}</button>
        </div>
        {c.mode === '2v2' && (
          <div className="seg">
            <button className={c.paseSalidaBonus ? 'on' : ''} onClick={() => set('paseSalidaBonus', !c.paseSalidaBonus)}>{c.paseSalidaBonus ? '✓ ' : ''}{t.paseSalidaLbl}</button>
          </div>
        )}
        {(c.capicuaBonus || c.paseCorridoBonus) && <>
          <label className="label">{t.bonusPointsLbl}</label>
          <Seg value={bonus} options={BONUS_POINTS.map((p) => [p, `+${p}`])} onChange={(v) => set('bonusPoints', v)} />
        </>}
        <div className="seg">
          <button className={c.redeal5 ? 'on' : ''} onClick={() => set('redeal5', !c.redeal5)}>{c.redeal5 ? '✓ ' : ''}{t.redeal5Lbl}</button>
        </div>
        </>}
        <label className="label">{t.turnTimerLbl}</label>
        <Seg value={c.turnSeconds} options={[[15, '15s'], [25, '25s'], [40, '40s']]} onChange={(v) => set('turnSeconds', v)} />
        <label className="label">{t.visibilityLbl}</label>
        <Seg value={c.visibility} options={[['private', t.privateLbl], ['public', t.publicLbl]]} onChange={(v) => set('visibility', v)} />
        {!arcade && c.stake > 0 && <p className="fine left people-only">
          {c.mode === '2v2' && customBotsAllowed(c.mode, c.stake) ? t.botPartners : botsAllowed(c.mode, c.stake) ? t.ffaMinTwo : t.peopleOnly}
        </p>}
        {hasFriends && (
          <label className="announce-check">
            <input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} />
            <span>📣 {t.social.announce}<small>{t.social.announceHint}</small></span>
          </label>
        )}
      </section>
      {error && <p className="error">{error}</p>}
      <button className="btn primary wide" disabled={busy || (!arcade && c.stake > profile.chips)} onClick={create}>{t.create}</button>
    </div>
  );
}
