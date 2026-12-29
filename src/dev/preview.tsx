// Dev-only screen gallery: /preview.html?s=main|main-guest|main-out|main-offline|main-profile|queue|ready|countdown|custom|profile|table|board-design|board-focus|board-motion|away|big-hand|voice|photo|photo-none|custom-guest|notice|missions|home-missions|settings-push|watch|watched|friends|friends-invite|friends-empty|invite-sheet|quick-invite|looks|table-look-<felt>-<tiles>|install-prompt|install-ios|install-ios-inapp|fair-alerts|fair-back|report|fx|fx-win|fx-lose|fx-salida|fx-sounds
// Renders the online screens with sample data so layouts can be checked without a backend.
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyMove, forcedMove, fullSet, legalMoves, newGame, nextHand, type GameEvent, type Move, type Rules, type Seat } from '../../supabase/functions/_shared/domino.ts';
import { chooseMove } from '../../supabase/functions/_shared/bot.ts';
import { customRules, publicRules, publicState } from '../../supabase/functions/_shared/table.ts';
import { LangContext, strings, type Lang } from '../i18n';
import type { Profile } from '../lib/supabase';
import { nameKey, setNameRpc } from '../lib/names';
import { forceEmailSignIn, type EmailProblem } from '../lib/emailSignIn';
import { SaveAccountSheet, type EmailFormStart } from '../ui/EmailSignIn';
import type { Voice } from '../lib/useVoice';
import { VoiceButton } from '../ui/VoiceButton';
import type { RoomData, RoomRow, SeatRow } from '../lib/useRoom';
import '../lib/skin';
import '../index.css';
import '../ui/patio.css';
import '../ui/patio-screens.css';
import '../ui/extras.css';
import { CodeSheet, CoinsSheet, CustomForm, InGameSheet, MainScreen, NamePrompt, SignIn, OpenTablesCard, PhotoPicker, ProfileTab, QueueScreen, RankingList, RenameSheet, TablesTab, type OpenTable, type RankRow } from '../ui/Online';
import { OnlineTable, Pregame, ProfileCard } from '../ui/RoomScreen';
import { ChestReveal, ChestSlots } from '../ui/Chests';
import { ShopTab } from '../ui/Shop';
import { PracticeTable } from '../ui/PracticeTable';
import { TableView, type ChatBubbles } from '../ui/TableView';
import { InstallSheet } from '../ui/MainScreen';
import type { InstallKind } from '../lib/install';
import { EventMedals, OpenTournamentsList, TournamentForm, TournamentInvite, TournamentView } from '../ui/Tournament';
import type { EntryRow, MatchRow, PairRow, PublicTournament, TournamentHistoryRow, TournamentRow } from '../lib/useTournament';
import type { GameState, Mode } from '../../supabase/functions/_shared/domino.ts';
import { BoardDesignPreview } from './BoardDesignPreview';
import { ArcadePreview } from './arcadePreview';
import { playDealSfx, playSfx, playSynth, preloadSfx, scheduleSfx, scheduleSynth, type SynthOpts, type SynthSfx } from '../lib/sfx';
import { dealPlan } from '../lib/dealFx';
import type { Sfx } from '../lib/tableFx';
import { LookContext, type LookState } from '../lib/look';
import { SocialContext, type Friend, type Invite, type Social } from '../lib/social';
import type { InvitePeek } from '../lib/inviteLink';
import { FriendsSection, InviteFriendsSheet, InviteToast, PushRow, QuickInviteSheet, TableNoticesRow } from '../ui/Friends';
import { MissionsSheet } from '../ui/Missions';
import type { Missions, Mission } from '../lib/missions';
import type { Push } from '../lib/push';
import { ArcadeSheet, GameShell, HomeTab, ModeSheet, MoreModesSheet, RulesSheet, SettingsSheet, TopBar } from '../ui/MainScreen';
import { NightFormSheet, NightScreen } from '../ui/Night';
import type { NightCard, NightLook, NightView } from '../lib/nights';
import { PushNudge } from '../ui/PushNudge';
import { cardFonts, drawResultCard } from '../lib/resultCard';
import { drawOgImage } from './ogImage';
import { resultCardOf, ShareResultButton } from '../ui/ShareResult';
import type { MyTable } from '../lib/seating';
import { PrizeBanner, PrizeClaimSheet } from '../ui/Prizes';
import type { PrizeClaim } from '../lib/prizes';
import { PushPromptSheet } from '../ui/PushPrompt';
import { LookPicker } from '../ui/LookPicker';
import { TileShape } from '../ui/Tile';
import { ReportButton } from '../ui/Report';
import type { TableAlert } from '../lib/fairPlay';
import { lookVars } from '../lib/look';
import { feltById, tilesById } from '../../supabase/functions/_shared/cosmetics.ts';
import '../ui/table.css';
import { SponsorBacks, SponsorCard, SponsorEditor, type SponsorStatsRow } from '../ui/AdminSponsors';
import { SponsorReportView } from '../ui/SponsorReport';
import { ListenButton, SpectatorsSheet, useUnread } from '../ui/Spectators';
import { ShareMatchSheet } from '../ui/ShareMatchSheet';
import { ChampionCelebration, FinalTrophy, TournamentHistoryList } from '../ui/Trophies';
import { HouseCard } from '../ui/ProfileCard';
import type { ShareLinkState } from '../lib/useShareLink';
import { BroadcastCanvas, BroadcastSetup, ShareProblem, SharedTableView, type SharedBoard } from '../ui/SharedWatch';
import '../ui/share.css';
import { ChatCircleDotsIcon } from '@phosphor-icons/react';
import type { SponsorReport, TableSponsor } from '../lib/sponsor';
import { SpectatorChatDock, SpectatorChatPreview } from '../ui/SpectatorChat';
import { InboxSheet, type InboxSummary } from '../ui/Inbox';
import type { DirectMessage, DirectMessages } from '../lib/directMessages';

/** A made-up sponsor logo (transparent SVG) for the sponsored-table previews. */
const FAKE_LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 470 200">
  <circle cx="90" cy="100" r="78" fill="#d62828"/><text x="90" y="122" font-family="Arial Black,Arial" font-weight="900" font-size="64" fill="#fff" text-anchor="middle">LE</text>
  <text x="185" y="92" font-family="Arial Black,Arial" font-weight="900" font-size="46" fill="#f5c542">COLMADO</text>
  <text x="185" y="146" font-family="Arial Black,Arial" font-weight="900" font-size="40" fill="#ffffff">LA ESQUINA</text></svg>`)}`;
/** The same made-up sponsor's square mark, for the face-down fichas. */
const FAKE_TILE_LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 200">
  <circle cx="60" cy="62" r="52" fill="#d62828"/><text x="60" y="84" font-family="Arial Black,Arial" font-weight="900" font-size="46" fill="#fff" text-anchor="middle">LE</text>
  <rect x="14" y="128" width="92" height="56" rx="10" fill="#f5c542"/><text x="60" y="168" font-family="Arial Black,Arial" font-weight="900" font-size="34" fill="#1c271b" text-anchor="middle">LE</text></svg>`)}`;
/** A logo made for dark backgrounds: white lettering (the cards give it a dark tile). */
const FAKE_LIGHT_LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 110">
  <rect x="8" y="10" width="14" height="14" rx="3" fill="#ff5a1f"/><text x="0" y="92" font-family="Arial Black,Arial" font-weight="900" font-size="84" fill="#ffffff">OsoFix</text></svg>`)}`;
const FAKE_SPONSOR: TableSponsor = {
  id: 'sp1', name: 'Colmado La Esquina', url: FAKE_LOGO, link: 'https://wa.me/18095551234',
  style: 'color', opacity: 0.45, size: 0.62,
};
const fakeSponsorRow = (over: Partial<SponsorStatsRow> = {}): SponsorStatsRow => ({
  id: 'sp1', name: 'Colmado La Esquina', image_path: 'x.webp', tile_image_path: null, link: 'https://wa.me/18095551234', style: 'color', opacity: 0.45, size: 0.6,
  salas: [0, 500, 1000], custom: true, tournaments: false, tournament_codes: [], weight: 1,
  starts_at: new Date(Date.now() - 9 * 86_400_000).toISOString(), ends_at: new Date(Date.now() + 21 * 86_400_000).toISOString(),
  max_views: 5000, views_used: 3920, report_token: 'demo',
  paused: false, created_at: new Date().toISOString(),
  games: 1284, games_7d: 402, players: 611, views: 3920, views_7d: 1180, taps: 57, tappers: 49, taps_7d: 19, ...over,
});

/** A stand-in profile photo (a coloured face) so avatar layouts can be checked offline. */
const face = (bg: string) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><circle cx="32" cy="26" r="12" fill="#f3d2b3"/><path d="M10 64c2-14 12-20 22-20s20 6 22 20z" fill="#f3d2b3"/></svg>`)}`;
const profile: Profile = { id: 'me', display_name: 'Wilfri', chips: 18_450, xp: 1_380, last_daily: null, last_rescue: null, avatar_url: face('#3b7dd8'), friend_code: 'K7M4QX' };

/** Sample friends: one asking, two online, one at a table, one offline, one request out. */
const sampleFriends: Friend[] = [
  { id: 'f-kirsy', name: 'Kirsy', avatar: null, xp: 2_900, state: 'incoming' },
  { id: 'f-yoka', name: 'Yokasta', avatar: face('#c0487a'), xp: 6_200, state: 'friend' },
  { id: 'f-robert', name: 'Robert', avatar: null, xp: 1_100, state: 'friend' },
  { id: 'f-chelo', name: 'Chelo', avatar: face('#2d8a5f'), xp: 4_000, state: 'friend' },
  { id: 'f-papo', name: 'Papo', avatar: null, xp: 300, state: 'friend' },
  { id: 'f-nando', name: 'Nando', avatar: null, xp: 800, state: 'outgoing' },
];
const sampleInvite: Invite = {
  id: 'i1', from_user: 'f-yoka', to_user: 'me', room_id: 'r9', tournament_id: null, status: 'sent',
  created_at: new Date(Date.now() - 60_000).toISOString(), expires_at: new Date(Date.now() + 600_000).toISOString(),
  details: { kind: 'room', from: 'Yokasta', mode: '2v2', stake: 500, code: 'QWER', target: 150 },
};
const sampleTournamentInvite: Invite = {
  id: 'it1', from_user: 'f-robert', to_user: 'me', room_id: null, tournament_id: 'tour-1', status: 'sent',
  created_at: new Date(Date.now() - 60_000).toISOString(), expires_at: new Date(Date.now() + 600_000).toISOString(),
  details: { kind: 'tournament', from: 'Robert', mode: '2v2', stake: 1000, code: 'PAREJ', name: 'Parejas del viernes' },
};
const fakeSocial = (over: Partial<Social> = {}): Social => ({
  uid: 'me', friends: sampleFriends, invites: [], sent: [{ ...sampleInvite, id: 'i2', from_user: 'me', to_user: 'f-robert', room_id: 'r1', status: 'sent' }],
  online: new Map([['f-yoka', 'online'], ['f-robert', 'online'], ['f-chelo', 'playing'], ['f-kirsy', 'online']]),
  stateOf: (id) => sampleFriends.find((f) => f.id === id)?.state ?? 'none',
  request: async () => ({ status: 'pending', name: 'Toño' }), respond: async () => {}, remove: async () => {},
  invite: async () => true, answer: async () => ({ roomId: null, tournamentId: null }), hide: () => {}, recheck: async () => {},
  ...over,
});
/** A look state that remembers picks locally, for trying the picker. */
function PreviewLook({ children, felt = 'verde', tiles = 'marfil', xp = 1_500 }: { children: React.ReactNode; felt?: string; tiles?: string; xp?: number }) {
  const [look, setLook] = useState({ felt, tiles, owned: new Set(['jade']) });
  const apply = (id: string) => setLook((l) => (['verde', 'azul', 'vino', 'morado', 'grafito', 'turquesa', 'atardecer'].includes(id) ? { ...l, felt: id } : { ...l, tiles: id }));
  const value: LookState = {
    felt: look.felt, tiles: look.tiles, xp, owned: look.owned, guest: false,
    equip: async (id) => apply(id),
    buy: async (id) => { setLook((l) => ({ ...l, owned: new Set([...l.owned, id]) })); apply(id); },
  };
  return <LookContext.Provider value={value}>{children}</LookContext.Provider>;
}
/** A pretend voice session in a given state, for the voice button previews. */
const fakeVoice = (over: Partial<Voice>): Voice => ({
  status: 'off', micOn: false, micBlocked: false, speaking: new Set(), mutedPeers: new Set(), needsTap: false, listeners: new Set(), airListeners: 0, listenOnly: false,
  join: async () => {}, leave: () => {}, setMic: async () => false, enableAudio: () => {}, togglePeer: () => {}, setAirAccess: () => {}, ...over,
});
const inFuture = (s: number) => new Date(Date.now() + s * 1000).toISOString();

function room(over: Partial<RoomRow>): RoomRow {
  return {
    id: 'r1', code: 'KXQT', kind: 'public', mode: '2v2', rules: publicRules('2v2'), stake: 1000, turn_seconds: 15,
    visibility: 'private', host: null, phase: 'countdown', phase_ends_at: inFuture(8), current_game: null, tournament_id: null, ...over,
  };
}
const seat = (s: number, name: string, level: number, over: Partial<SeatRow> = {}): SeatRow => ({
  seat: s as Seat, user_id: name === 'Wilfri' ? 'me' : `u-${name}`, is_bot: false, name, level, ready: false, away: false, left_game: false, ...over,
});

function data(over: Partial<RoomData>): RoomData {
  return {
    room: room({}), seats: [], game: null, hand: [], bets: [], chat: {}, gone: false, online: new Set<string>(), receivedAt: Date.now(), alerts: {}, lastAlert: null,
    sendChat: () => {}, reload: async () => {}, ...over,
  } as RoomData;
}

const fakePush = (state: Push['state']): Push => ({ state, ready: true, busy: false, issue: null, toggle: async () => {}, refresh: async () => {} });

/** A noche de dominó three days out, at 8 at night. */
const nightAt = (days: number, minutes = 0) => {
  if (minutes) return Date.now() + minutes * 60_000;
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(20, 0, 0, 0);
  return d.getTime();
};
const sampleNights: NightCard[] = [{ code: 'QWERTY', name: 'Viernes de dominó', mode: '2v2', startsAt: nightAt(3), host: 'Yokasta', isHost: false, going: 5, state: 'upcoming' }];

/** The picture «Compartir resultado» makes, drawn straight onto the page. */
function ResultCardPreview({ card }: { card: Parameters<typeof drawResultCard>[1] | 'og' }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { cardFonts().then(() => setReady(true)); }, []);
  return (
    <canvas id="result-card" data-ready={ready || undefined} style={{ width: card === 'og' ? '100vw' : 'min(100vw, 100vh)', display: 'block', margin: '0 auto' }}
      ref={(el) => { if (el && ready) { if (card === 'og') drawOgImage(el); else drawResultCard(el, card); } }} />
  );
}
/** Today's missions: the easy one ready to collect, the medium one done, the hard one under way. */
function fakeMissions(): Missions {
  const resets = new Date(Date.now() + (5 * 60 + 12) * 60_000).toISOString();
  const list: Mission[] = [
    { id: 'play2', tier: 1, kind: 'play', goal: 2, chips: 150, xp: 15, progress: 2, claimed: false, resets_at: resets },
    { id: 'win2', tier: 2, kind: 'win', goal: 2, chips: 300, xp: 30, progress: 2, claimed: true, resets_at: resets },
    { id: 'capicua1', tier: 3, kind: 'capicua', goal: 1, chips: 500, xp: 50, progress: 0, claimed: false, resets_at: resets },
  ];
  const ready = (m: Mission) => !m.claimed && m.progress >= m.goal;
  return {
    missions: list, bonus: { id: 'bonus', tier: 4, kind: 'bonus', goal: 3, chips: 0, xp: 0, progress: 1, claimed: false, resets_at: resets },
    resetsAt: Date.parse(resets), reload: async () => {}, claim: async () => ({ chips: 150, xp: 15 }), ready,
    claimable: 1, done: 2,
  };
}

/**
 * A scripted hand for sounds and bonus pop-ups: Yokasta plays (0.9 s), Robert
 * knocks (1.8 s), pase corrido for Yokasta (2.8 s), then the hand ends on a
 * capicúa (6.5 s) — for us, or for them in fx-lose — and fx-win / fx-lose also
 * end the game. Sounds are logged in window.__sfxLog.
 */
function FxDemo({ end }: { end: 'win' | 'lose' | null }) {
  const base = useMemo(() => {
    let g = newGame(Math.random, publicRules('2v2'));
    for (let i = 0; i < 5 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    return g;
  }, []);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const ids = [900, 1800, 2800, 6500].map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => ids.forEach(clearTimeout);
  }, []);
  const pv = publicState(base);
  const events = [...pv.events];
  if (step >= 1) events.push({ kind: 'play', seat: 1, tile: [2, 5], side: 'R' });
  if (step >= 2) events.push({ kind: 'pass', seat: 2 });
  if (step >= 3) events.push({ kind: 'pass', seat: 3 }, { kind: 'pass', seat: 0 }, { kind: 'paseCorrido', seat: 1, points: 25 });
  let view = { ...pv, events };
  if (step >= 4) {
    const winnerSeat = end === 'lose' ? 1 : 0;
    view = {
      ...view,
      events: [...events, { kind: 'play', seat: winnerSeat, tile: [3, 4], side: 'L' }],
      handResult: {
        kind: 'domino', winnerSeat, side: winnerSeat % 2, points: 42, capicua: true, bonus: 25, total: 67,
        counts: [0, 12, 14, 16], hands: [[], base.hands[1], base.hands[2], base.hands[3]], tieToMano: false,
      },
      ...(end ? { winner: winnerSeat % 2, scores: winnerSeat === 0 ? [112, 40] : [40, 112] } : {}),
    };
  }
  return (
    <TableView view={view} myHand={base.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']}
      onPlay={() => {}} onNextHand={() => {}} onExit={() => {}} chat={{}} onChat={() => {}}
      endActions={<button className="btn primary">Otra partida</button>} />
  );
}

/**
 * A real hand played by bots until my last ficha wins it (on a capicúa if asked), with plenty on the
 * board. Hold the ficha and let go to slam it; `auto` slams it by itself after a beat, full strength.
 */
function SlamDemo({ capicua, auto }: { capicua: boolean; auto: boolean }) {
  const start = useMemo(() => {
    for (let i = 0; i < 6000; i++) {
      let g = newGame(Math.random, publicRules('2v2'));
      for (let k = 0; k < 200 && !g.handResult; k++) {
        if (g.turn === 0 && g.hands[0].length === 1) {
          const win = legalMoves(g, 0).find((m) => m.type === 'play');
          const r = win && applyMove(g, win);
          if (r?.handResult && r.handResult.capicua === capicua && g.line.length >= 12) return g;
          break;
        }
        g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn));
      }
    }
    throw new Error('no deal found');
  }, [capicua]);
  const [g, setG] = useState(start);
  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => {
      const win = legalMoves(start, 0).find((m): m is Extract<Move, { type: 'play' }> => m.type === 'play')!;
      setG(applyMove(start, { ...win, slam: 1 }));
    }, 900);
    return () => clearTimeout(id);
  }, [auto, start]);
  return (
    <TableView view={publicState(g)} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']}
      onPlay={(m) => setG((x) => applyMove(x, m))} onNextHand={() => setG(start)} onExit={() => {}} chat={{}} onChat={() => {}} endActions={null} />
  );
}

/** A real opening: I lay the doble seis, the next player has no six → pase de salida (+30) after 1.2 s. */
function SalidaDemo() {
  const [before, after] = useMemo(() => {
    for (let i = 0; i < 5000; i++) {
      const g = newGame(Math.random, publicRules('2v2'));
      if (g.mano !== 0 || g.hands[1].some((t) => t[0] === 6 || t[1] === 6)) continue;
      const b = applyMove(g, legalMoves(g, 0)[0]);
      return [b, applyMove(b, { type: 'pass' })];
    }
    throw new Error('no deal found');
  }, []);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setStep(1), 1200);
    return () => clearTimeout(id);
  }, []);
  const g = step ? after : before;
  return (
    <TableView view={publicState(g)} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']}
      onPlay={() => {}} onNextHand={() => {}} onExit={() => {}} chat={{}} onChat={() => {}} endActions={null} />
  );
}

const soundLabels: { id: Sfx; label: string; detail: string }[] = [
  { id: 'tile', label: 'Ficha', detail: 'Golpe sobre la mesa · 4 variantes' },
  { id: 'knock', label: 'Pase', detail: 'Dos golpes de nudillos · 3 variantes' },
  { id: 'draw', label: 'Robar ficha', detail: 'Deslizamiento y toque · 3 variantes' },
  { id: 'paseCorrido', label: 'Pase corrido', detail: 'Celebración corta' },
  { id: 'capicua', label: 'Capicúa', detail: 'Fichas y campanas' },
  { id: 'win', label: 'Victoria', detail: 'Final de partida' },
  { id: 'second', label: 'Segundo lugar', detail: 'Final de todos contra todos' },
  { id: 'lose', label: 'Derrota', detail: 'Final discreto' },
];

/**
 * Sounds that are always synthesised (no recorded clip): the start-of-hand shuffle and deal, and the bells of the
 * Navidad skin. `seconds`: the longest each may last.
 */
const synthLabels: { key: string; id: SynthSfx; label: string; detail: string; opts?: SynthOpts; seconds: number; navidad?: boolean }[] = [
  { key: 'shuffle', id: 'shuffle', label: 'Barajando', detail: 'Las fichas chocando sobre la mesa', seconds: 1 },
  { key: 'deal', id: 'deal', label: 'Repartiendo', detail: 'Un toque suave por cada ficha', opts: { count: 28, step: 0.03 }, seconds: 1.2 },
  { key: 'sleigh', id: 'sleigh', label: 'Cascabeles', detail: 'Suenan mientras se baraja y se reparte', opts: { dur: 1.8 }, seconds: 2.2, navidad: true },
  { key: 'bell', id: 'bell', label: 'Campanitas', detail: 'Encima de ¡Capicúa!', seconds: 1.6, navidad: true },
  { key: 'bell3', id: 'bell', label: 'Campanas de victoria', detail: 'Tres repiques al ganar la partida', opts: { count: 3 }, seconds: 2.6, navidad: true },
  { key: 'bellFlourish', id: 'bellFlourish', label: 'Aguinaldo', detail: 'Al recoger el regalo del día', seconds: 1.8, navidad: true },
];
/** The Navidad layers as they are heard in the game: on top of the sound they dress. */
const mixes: { key: string; label: string; detail: string; seconds: number; build: (c: BaseAudioContext, out: AudioNode, t: number) => void; play: () => void }[] = [
  {
    key: 'deal+sleigh', label: 'Barajar y repartir con cascabeles', detail: 'Como suena en la mesa en Navidad', seconds: 2.3,
    build: (c, out, t) => { scheduleSynth('shuffle', c, out, t, { dur: 0.72 }); scheduleSynth('deal', c, out, t + 0.76, { count: 28, step: 0.03 }); scheduleSynth('sleigh', c, out, t, { dur: 1.8 }); },
    play: () => { playDealSfx(dealPlan([7, 7, 7, 7])); playSynth('sleigh', 0, 1, { dur: 1.8 }); },
  },
  {
    key: 'capicua+bell', label: '¡Capicúa! con campanitas', detail: 'La fanfarria de siempre y las campanitas encima', seconds: 2,
    build: (c, out, t) => { scheduleSfx('capicua', c, out, t); scheduleSynth('bell', c, out, t + 0.06); },
    play: () => { playSfx('capicua'); playSynth('bell', 60); },
  },
  {
    key: 'win+bell3', label: 'Ganar con campanas', detail: 'La victoria de siempre y tres repiques', seconds: 3.2,
    build: (c, out, t) => { scheduleSfx('win', c, out, t); scheduleSynth('bell', c, out, t + 0.26, { count: 3 }); },
    play: () => { playSfx('win'); playSynth('bell', 260, 1, { count: 3 }); },
  },
];
/**
 * Renders every synthesised sound offline and measures it: it must not be silent, must not clip (peak under 1)
 * and must end. Run from the console / automation on any preview page: await __synthCheck().
 */
(window as unknown as { __synthCheck: () => Promise<unknown> }).__synthCheck = async () => {
  const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const rate = 44100;
  const report: Record<string, { peak: number; rms: number; soundEndsAt: number; rendered: number; ok: boolean }> = {};
  const jobs = [
    ...synthLabels.map((x) => ({ key: x.key, seconds: x.seconds, build: (c: BaseAudioContext, out: AudioNode, t: number) => scheduleSynth(x.id, c, out, t, x.opts) })),
    ...mixes,
  ];
  for (const { key, seconds, build } of jobs) {
    const c = new Offline(1, Math.ceil(rate * (seconds + 1)), rate);
    const master = c.createGain();
    master.gain.value = 0.55; // the same master level the game uses
    master.connect(c.destination);
    build(c, master, 0.01);
    const d = (await c.startRendering()).getChannelData(0);
    let peak = 0, sum = 0, last = 0;
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]);
      if (v > peak) peak = v;
      sum += v * v;
      if (v > 0.003) last = i;
    }
    const r = { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), soundEndsAt: +(last / rate).toFixed(2), rendered: +(d.length / rate).toFixed(2), ok: false };
    r.ok = r.peak > 0.02 && r.peak < 1 && r.rms > 0.001 && r.soundEndsAt <= seconds;
    report[key] = r;
  }
  return report;
};

/**
 * deal | deal-1v1 | deal-ffa | deal-mirando: the shuffle and deal at the start of a hand. It plays when the page
 * opens and again on every tap of «Repartir» (a new hand each time); add &loop=1 to keep it going by itself.
 * &mueve=1: a rival plays 0.9 s into every deal (it must end at once and show the move).
 * &fija=1: always the same hand, to check that showing a deal again (a reload) does not replay it.
 */
function DealPreview({ mode, watching }: { mode: '2v2' | '1v1' | 'ffa'; watching: boolean }) {
  const noop = () => {};
  const [hand, setHand] = useState(1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const query = new URLSearchParams(location.search);
  const fixed = query.get('fija') === '1';
  const game = useMemo(() => newGame(fixed ? () => 0.37 : Math.random, publicRules(mode)), [hand, mode]);
  const loop = query.get('loop') === '1';
  const moves = query.get('mueve') === '1';
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (!moves) return;
    const id = setTimeout(() => setMoved(hand), 900);
    return () => clearTimeout(id);
  }, [moves, hand]);
  const shown = moves && moved === hand ? applyMove(game, chooseMove(game, game.turn)) : game;
  useEffect(() => {
    if (!loop) return;
    const id = setInterval(() => setHand((h) => h + 1), 3600);
    return () => clearInterval(id);
  }, [loop]);
  return <>
    <TableView view={{ ...publicState(shown), handNo: hand }} myHand={shown.hands[0]} mySeat={0} names={['Wilfri', 'Yokasta', 'Robert', 'Kirsy']}
      levels={[4, 13, 6, 5]} onPlay={noop} onNextHand={noop} onExit={noop} chat={{}} onChat={noop} endActions={null} pot={3000}
      turnDeadline={Date.now() + 15_000} watching={watching ? { name: 'Wilfri', onLeave: noop } : undefined} />
    <button type="button" className="deal-again" onClick={() => setHand((h) => h + 1)}
      style={{ position: 'fixed', left: 6, top: '46%', zIndex: 60, padding: '6px 10px', borderRadius: 99, border: 0, background: '#1d2a27', color: '#fff', font: '700 12px system-ui', opacity: 0.85 }}>
      ↻ Repartir
    </button>
  </>;
}

const synthButton = ({ key, label, detail, run }: { key: string; label: string; detail: string; run: () => void }) => (
  <button key={key} type="button" className="synth-sound" data-sound={key} onClick={run}
    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '17px 20px', border: '1px solid #ffffff32', borderRadius: 16, background: '#ffffff12', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
    <span><strong style={{ display: 'block', fontSize: 19 }}>{label}</strong><small style={{ display: 'block', opacity: 0.7, marginTop: 4 }}>{detail}</small></span>
    <span aria-hidden="true" style={{ fontSize: 24 }}>▶</span>
  </button>
);

function Soundboard() {
  useEffect(() => { preloadSfx(); }, []);
  return <main style={{ minHeight: '100dvh', padding: '32px 20px', color: '#fff5df', background: 'radial-gradient(circle at 50% 0%, #246154, #122d2b 65%, #0c201e)' }}>
    <div style={{ maxWidth: 640, margin: '0 auto' }}>
      <p style={{ color: '#e5ba6b', fontWeight: 800, letterSpacing: 2, textTransform: 'uppercase' }}>Capicúa · audio</p>
      <h1 style={{ fontSize: 'clamp(32px, 7vw, 52px)', lineHeight: 1.05, margin: '12px 0' }}>Sonidos de la mesa</h1>
      <p style={{ opacity: 0.8, lineHeight: 1.5, marginBottom: 24 }}>Toca cada botón para escuchar el nuevo sonido. Las fichas, los pases y el robo cambian ligeramente cada vez.</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {soundLabels.map(({ id, label, detail }) => <button key={id} type="button" onClick={() => playSfx(id)}
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '17px 20px', border: '1px solid #ffffff32', borderRadius: 16, background: '#ffffff12', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
          <span><strong style={{ display: 'block', fontSize: 19 }}>{label}</strong><small style={{ display: 'block', opacity: 0.7, marginTop: 4 }}>{detail}</small></span>
          <span aria-hidden="true" style={{ fontSize: 24 }}>▶</span>
        </button>)}
      </div>
      <h2 style={{ fontSize: 22, margin: '28px 0 12px' }}>Al empezar cada mano</h2>
      <div style={{ display: 'grid', gap: 10 }}>
        {[{ key: 'full', label: 'Barajar y repartir', detail: 'Los dos seguidos, como en la mesa', run: () => { playDealSfx(dealPlan([7, 7, 7, 7])); } },
          ...synthLabels.filter((x) => !x.navidad).map((x) => ({ key: x.key, label: x.label, detail: x.detail, run: () => { playSynth(x.id, 0, 1, x.opts); } }))].map(synthButton)}
      </div>
      <h2 style={{ fontSize: 22, margin: '28px 0 4px' }}>Navidad</h2>
      <p style={{ margin: '0 0 12px', opacity: 0.7, fontSize: 14 }}>Solo con el look de Navidad puesto y los Sonidos encendidos. Todo sintetizado: sin grabaciones y sin melodías.</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {[...mixes.map((x) => ({ key: x.key, label: x.label, detail: x.detail, run: x.play })),
          ...synthLabels.filter((x) => x.navidad).map((x) => ({ key: x.key, label: x.label, detail: `Solo: ${x.detail.toLowerCase()}`, run: () => { playSynth(x.id, 0, 1, x.opts); } }))].map(synthButton)}
      </div>
      <a href="/preview.html?s=fx" style={{ display: 'inline-block', marginTop: 25, color: '#efc77d' }}>Verlos durante una partida →</a>
    </div>
  </main>;
}

const previewWatchers = [
  { id: 'f-papo', name: 'Papo' }, { id: 'f-chelo', name: 'Chelo' }, { id: 'me', name: 'Wilfri' },
];
const initialSpectatorMessages = [
  { id: 1, user_id: 'f-papo', name: 'Papo', body: '¡Qué tranque tan bueno!', created_at: new Date(Date.now() - 4 * 60_000).toISOString() },
  { id: 2, user_id: 'f-chelo', name: 'Chelo', body: 'Robert está en llamas hoy 🔥', created_at: new Date(Date.now() - 2 * 60_000).toISOString() },
  { id: 3, user_id: 'me', name: 'Wilfri', body: 'Dale que ya casi', created_at: new Date().toISOString() },
];

function SpectatorChatTablePreview({ player = false, sponsored = false, empty = false, single = false }: { player?: boolean; sponsored?: boolean; empty?: boolean; single?: boolean }) {
  const [collapsed, setCollapsed] = useState(false);
  const [messages, setMessages] = useState(empty ? [] : single ? initialSpectatorMessages.slice(0, 1) : initialSpectatorMessages);
  const [open, setOpen] = useState(false);
  const [showMessages, setShowMessages] = useState(true);
  const unread = useUnread(messages, 'me', open || (showMessages && !collapsed));
  const count = empty ? 0 : 7;
  const watchers = empty ? [] : previewWatchers;
  const game = useMemo(() => {
    let next = newGame(() => 0.37, publicRules('2v2'));
    for (let i = 0; i < 14 && !next.handResult; i++) next = applyMove(next, forcedMove(next, next.turn) ?? chooseMove(next, next.turn, () => 0.5));
    return next;
  }, []);
  const view = { ...publicState(game), turn: 2 as Seat };
  const chat = player
    ? showMessages && (count > 0 || messages.length > 0) ? <SpectatorChatPreview count={count} uid="me" messages={messages} collapsed={collapsed} unread={unread}
        onCollapsedChange={setCollapsed} onOpen={() => setOpen(true)} onShare={() => {}} /> : undefined
    : <SpectatorChatDock watchers={watchers} count={count} uid="me" messages={messages} collapsed={collapsed} unread={unread}
        onCollapsedChange={setCollapsed} onOpenWatchers={() => setOpen(true)} onShare={() => {}}
        onSend={async (body) => setMessages((all) => [...all, { id: all.length + 1, user_id: 'me', name: 'Wilfri', body, created_at: new Date().toISOString() }])} />;
  return (
    <SocialContext.Provider value={fakeSocial()}>
      <TableView view={view} myHand={player ? game.hands[0] : []} mySeat={player ? 0 : 2}
        names={player ? ['Wilfri', 'Yokasta', 'Robert', 'Kirsy'] : ['Wilfri', 'Yokasta', 'Robert', 'Kirsy']}
        avatars={[face('#3b7dd8'), face('#c0487a'), null, face('#2d8a5f')]}
        onPlay={() => {}} onNextHand={() => {}} onExit={() => {}} chat={{}} onChat={() => {}} endActions={null}
        turnDeadline={Date.now() + 9000} watchers={watchers.map((w) => w.name)} watcherCount={count}
        onWatchersTap={() => setOpen(true)} watchersUnread={showMessages ? unread : 0} onShare={() => {}} spectatorChat={chat}
        sponsor={sponsored ? { ...FAKE_SPONSOR, id: 'sp-spectator-chat-preview-v5', tileUrl: FAKE_TILE_LOGO } : undefined} onSponsorTap={sponsored ? () => {} : undefined}
        watching={player ? undefined : { name: 'Robert', onLeave: () => {}, tools: <ListenButton voice={fakeVoice({ status: 'on' })} /> }} />
      {open && <SpectatorsSheet watchers={watchers} count={count} uid="me" messages={messages}
        player={player ? { showMessages, onShowMessages: (on) => { setShowMessages(on); if (on) setCollapsed(false); } } : undefined}
        onClose={() => setOpen(false)} />}
    </SocialContext.Provider>
  );
}

function Screen({ s }: { s: string }) {
  const noop = () => {};
  if (s === 'inbox' || s === 'inbox-chat') {
    const social = fakeSocial({ invites: [sampleInvite, sampleTournamentInvite] });
    const missions = fakeMissions();
    const readyChest = { id: 'ready', slot: 0, kind: 'gold' as const, unlock_at: new Date(Date.now() - 60_000).toISOString(), game_id: null };
    const direct: DirectMessage[] = [
      { id: 1, sender_id: 'f-yoka', recipient_id: 'me', body: '¿Jugamos una mesa esta noche?', created_at: new Date(Date.now() - 12 * 60_000).toISOString(), read_at: new Date().toISOString() },
      { id: 2, sender_id: 'me', recipient_id: 'f-yoka', body: 'Sí, después de las ocho 👍', created_at: new Date(Date.now() - 10 * 60_000).toISOString(), read_at: new Date().toISOString() },
      { id: 3, sender_id: 'f-robert', recipient_id: 'me', body: 'Ese juego estuvo buenísimo 🔥', created_at: new Date(Date.now() - 3 * 60_000).toISOString(), read_at: null },
      { id: 4, sender_id: 'me', recipient_id: 'f-robert', body: '¡Sí! Casi nos dan una pollona 😅', created_at: new Date(Date.now() - 2 * 60_000).toISOString(), read_at: null },
    ];
    const withUser = (id: string) => direct.filter((m) => (m.sender_id === 'me' && m.recipient_id === id) || (m.sender_id === id && m.recipient_id === 'me'));
    const dm: DirectMessages = {
      uid: 'me', messages: direct, loading: false, send: async () => {}, read: async () => {}, unread: 1,
      unreadWith: (id) => direct.filter((m) => m.sender_id === id && m.recipient_id === 'me' && !m.read_at).length,
      withUser, lastWith: (id) => withUser(id).at(-1),
    };
    const summary: InboxSummary = {
      incoming: sampleFriends.filter((f) => f.state === 'incoming'), roomInvites: [sampleInvite], tournamentInvites: [sampleTournamentInvite],
      missionRewards: missions.missions.filter(missions.ready), readyChests: [readyChest], dailyReady: true, unreadMessages: 1, count: 7,
    };
    return <SocialContext.Provider value={social}><div className="game-shell"><main className="game-body" /></div><InboxSheet
      summary={summary} missions={missions} social={social} messages={dm} initialFriendId={s === 'inbox-chat' ? 'f-robert' : undefined} onClose={noop} onAcceptInvite={async () => {}}
      onOpenDaily={noop} onOpenChests={noop} onChestChanged={noop} /></SocialContext.Provider>;
  }
  if (s === 'fx-sounds') return <Soundboard />;
  if (s.startsWith('deal')) return <DealPreview mode={s.includes('1v1') ? '1v1' : s.includes('ffa') ? 'ffa' : '2v2'} watching={s.includes('mirando')} />;
  if (s === 'board-motion') return <BoardDesignPreview auto />;
  if (s === 'board-design') return <BoardDesignPreview />;
  if (s === 'board-focus') return <BoardDesignPreview focus />;
  // practica | practica-1v1 | practica-ffa: a game against the bots with my picture; add -sin-foto for no picture.
  if (s.startsWith('practica')) return <PracticeTable mode={s.includes('1v1') ? '1v1' : s.includes('ffa') ? 'ffa' : '2v2'} avatar={s.includes('sin-foto') ? null : profile.avatar_url} onExit={noop} />;
  if (s.startsWith('arcade')) return <ArcadePreview s={s} />;
  if (s === 'spectator-chat' || s === 'spectator-chat-sponsored') return <SpectatorChatTablePreview sponsored={s.endsWith('sponsored')} />;
  if (s === 'player-spectator-chat') return <SpectatorChatTablePreview player sponsored />;
  if (s === 'player-spectator-chat-single') return <SpectatorChatTablePreview player sponsored single />;
  if (s === 'player-sponsored-empty') return <SpectatorChatTablePreview player sponsored empty />;
  if (s.startsWith('main')) {
    // main | main-guest | main-out (signed out) | main-offline (no Supabase) | main-<tab>
    const signedOut = s === 'main-out' || s === 'main-offline';
    const tab = (['tables', 'profile', 'friends', 'ranking'].find((x) => s.endsWith(x)) ?? 'home') as 'home';
    return <MainScreen profile={signedOut ? null : profile} guest={s === 'main-guest'} online={s !== 'main-offline'} tab={tab}
      onTab={noop} onPractice={noop} onSignIn={noop} onQueue={noop} onRoom={noop} onCustom={noop} />;
  }
  if (s === 'chests') {
    const soon = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
    return (
      <div className="game-shell"><main className="game-body" style={{ display: 'flex', alignItems: 'flex-end' }}>
        <div style={{ width: '100%' }}>
          <ChestSlots enabled onNeedAccount={noop} onChanged={noop} chests={[
            { id: 'a', slot: 0, kind: 'gold', unlock_at: soon(-1), game_id: null },
            { id: 'b', slot: 1, kind: 'silver', unlock_at: soon(95), game_id: null },
            { id: 'c', slot: 2, kind: 'diamond', unlock_at: null, game_id: null },
          ]} />
        </div>
      </main></div>
    );
  }
  if (s === 'tournament-invite') {
    return (
      <div className="screen tour-screen">
        <TournamentInvite busy={false} onJoin={noop} peek={{
          id: 't2', code: 'PAREJ', name: 'Parejas del viernes', mode: '2v2', size: 4, buyIn: 1000, phase: 'lobby', target: 150,
          host: 'Yokasta', pot: 5000, member: false, startsAt: new Date(Date.now() + 47 * 60_000).toISOString(),
          entries: [
            { id: 'e1', names: ['Yokasta', 'Robert'], open: false },
            { id: 'e2', names: ['Kirsy'], open: true },
            { id: 'e3', names: ['Chelo', 'Papo'], open: false },
          ],
        }} />
      </div>
    );
  }
  if (s === 'tournament-invite-official') {
    // What anyone sees before joining an official tournament: Capicúa organizes it, a house prize, a description.
    return (
      <div className="screen tour-screen">
        <TournamentInvite busy={false} onJoin={noop} peek={{
          id: 't3', code: 'COPAC', name: 'Copa Capicúa de octubre', mode: '1v1', size: 16, buyIn: 500, phase: 'lobby', target: 100,
          host: 'Capicúa', pot: 13_000, member: false, startsAt: new Date(Date.now() + 26 * 3_600_000).toISOString(), seeding: 'xp',
          turnSeconds: 25, visibility: 'public', official: true, prize: 10_000,
          description: 'El torneo del mes: el campeón se lleva el trofeo de octubre y su nombre sale en la pantalla de inicio.',
          entries: [
            { id: 'e1', names: ['Yokasta'], open: false }, { id: 'e2', names: ['Robert'], open: false },
            { id: 'e3', names: ['Kirsy'], open: false }, { id: 'e4', names: ['Chelo'], open: false },
            { id: 'e5', names: ['Wilfri'], open: false }, { id: 'e6', names: ['Papo'], open: false },
          ],
        }} />
      </div>
    );
  }
  if (s === 'tournament-new') return <TournamentForm profile={profile} guest={false} onBack={noop} onCreated={noop} />;
  if (s.startsWith('tournament-invite-prize')) {
    // An official tournament with a real prize: the prize, its rules and the checkbox (…-guest: a guest can't sign up).
    return (
      <div className="screen tour-screen">
        <TournamentInvite busy={false} onJoin={noop} guest={s.endsWith('guest')} peek={{
          id: 't4', code: 'PREMI', name: 'Copa Colmado La Esquina', mode: '1v1', size: 16, buyIn: 0, phase: 'lobby', target: 100,
          host: 'Capicúa', pot: 0, member: false, startsAt: new Date(Date.now() + 30 * 3_600_000).toISOString(), seeding: 'random',
          turnSeconds: 25, visibility: 'public', official: true, prize: 0,
          realPrize: 'RD$5,000 por transferencia', realPrizeSecond: 'Recarga de RD$500',
          description: 'Patrocinado por Colmado La Esquina. Gratis para jugar.',
          entries: [{ id: 'e1', names: ['Yokasta'], open: false }, { id: 'e2', names: ['Robert'], open: false }],
        }} />
      </div>
    );
  }
  if (s.startsWith('prize-claim-') || s === 'home-prize') {
    // The winner's claim: prize-claim-pending | -verifying | -verified | -rejected | -paid, and the banner on Inicio.
    const status = (s === 'home-prize' ? 'pending' : s.slice('prize-claim-'.length)) as PrizeClaim['status'];
    const claim: PrizeClaim = {
      id: 'c1', tournament_id: 't4', tournament: 'Copa Colmado La Esquina', place: 1, prize: 'RD$5,000 por transferencia',
      status, reject_reason: status === 'rejected' ? 'declined' : null, phone: status === 'pending' ? null : '8095551234',
      didit_status: status === 'verifying' ? 'In Review' : null, verified_name: status === 'verified' || status === 'paid' ? 'Juan Pérez' : null,
      claim_by: new Date(Date.now() + 29 * 86_400_000).toISOString(), paid_at: status === 'paid' ? new Date().toISOString() : null,
    };
    if (s === 'home-prize') {
      return (
        <div className="game-shell"><main className="game-body tab-home">
          <HomeTab profile={profile} guest={false} online dailyReady onResume={noop} onDaily={noop} onAvatar={noop}
            onPlayNow={noop} onFriends={noop} onMore={noop} onNight={noop} chests={null} prizeBanner={<PrizeBanner claims={[claim]} onOpen={noop} />} />
        </main></div>
      );
    }
    return <PrizeClaimSheet claim={claim} onClose={noop} onChanged={noop} />;
  }
  if (s === 'tournament-new-official') return <TournamentForm profile={profile} guest={false} official onBack={noop} onCreated={noop} />;
  if (s === 'tournament-open' || s.startsWith('home-featured')) {
    // Public tournaments: Mesas → Torneos abiertos, and the home screen's featured cards (home-featured, home-featured-2).
    const at = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    const base = { mode: '1v1' as const, size: 8, buy_in: 0, prize: 0, pot: 0, seeding: 'random' as const, official: false, featured: false, description: null, member: false, real_prize: null };
    const list: PublicTournament[] = [
      { ...base, id: 'o1', code: 'COPAC', name: 'Copa Capicúa de octubre', size: 16, buy_in: 500, prize: 10_000, pot: 13_000, starts_at: at(26),
        official: true, featured: true, host: 'Capicúa', people: 6, capacity: 16, seeding: 'xp' },
      { ...base, id: 'o4', code: 'PREMI', name: 'Copa Colmado La Esquina', size: 16, starts_at: at(30), official: true,
        featured: s === 'home-featured-2', host: 'Capicúa', people: 2, capacity: 16, real_prize: 'RD$5,000 por transferencia' },
      { ...base, id: 'o2', code: 'PAREJ', name: 'Parejas del viernes', mode: '2v2', size: 4, buy_in: 1000, pot: 5000, starts_at: at(2),
        host: 'Yokasta', people: 5, capacity: 8 },
      { ...base, id: 'o3', code: 'BARRI', name: 'Torneo del barrio', starts_at: at(0.6), host: 'Robert', people: 8, capacity: 8 },
    ];
    if (s === 'tournament-open') {
      return <div className="screen"><section className="tour-section"><OpenTournamentsList list={list} onOpen={noop} /><OpenTournamentsList list={[]} onOpen={noop} /></section></div>;
    }
    const featured = list.filter((x) => x.featured && !x.member);
    return (
      <div className="game-shell"><main className="game-body tab-home">
        <HomeTab profile={profile} guest={false} online dailyReady onResume={noop} onDaily={noop} onAvatar={noop}
          onPlayNow={noop} onFriends={noop} onMore={noop} onNight={noop} chests={null}
          tournaments={<EventMedals list={featured} onOpen={noop} />} />
      </main></div>
    );
  }
  if (s.startsWith('casa-')) {
    // House players (the names here are samples, not the real cast):
    // casa-mesa (a free table waiting, two of them seated) | casa-mesa-fichas (fichas at stake: they keep the "bot" tag)
    // casa-ficha (the card that opens on a tap: the only place the mark shows) | casa-juego (at the table, mid-hand)
    // casa-torneo (a free tournament filled up: one match plays itself) | casa-torneo-lobby (two people are enough)
    // casa-podio (a house player won: the prize goes to the people) | casa-sin-trofeo (a small tournament: no trophy)
    const pic = (n: string) => `/images/casa/${n}.svg`;
    const nena = seat(2, 'Doña Nena', 8, { is_bot: true, user_id: null, ready: true, avatar: pic('04') });
    const manolin = seat(3, 'Manolín', 3, { is_bot: true, user_id: null, ready: true, avatar: pic('03') });
    if (s === 'casa-ficha') {
      return (
        <>
          <Screen s="casa-mesa" />
          <HouseCard player={{ name: 'Doña Nena', level: 8, avatar: pic('04') }} onClose={noop} />
        </>
      );
    }
    if (s === 'casa-mesa' || s === 'casa-mesa-fichas') {
      const stake = s === 'casa-mesa' ? 0 : 1000;
      const r = data({
        room: room({ phase: 'ready', phase_ends_at: inFuture(14), stake }),
        seats: [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 13, { ready: true }), nena, manolin],
        online: new Set(['me', 'u-Yokasta']),
      });
      return <Pregame r={r} uid="me" profile={profile} voice={null} onLeave={noop} />;
    }
    if (s === 'casa-juego') {
      let g = newGame(Math.random, publicRules('2v2'));
      for (let i = 0; i < 9 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
      const r = data({
        room: room({ phase: 'playing', current_game: 'g1', stake: 0 }),
        seats: [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 13), nena, manolin],
        online: new Set(['me', 'u-Yokasta']),
        game: { id: 'g1', public_state: publicState(g), version: 9, stake: 0, pot: 0, turn_ms: 15000, auto_delay_ms: 2400, settled: false },
        hand: g.hands[0],
        chat: { 2: { id: 'dale', at: Date.now() } } as never,
      });
      return <OnlineTable r={r} uid="me" voice={null} onLeave={noop} onPlayAnother={noop} />;
    }
    if (s === 'casa-sin-trofeo') {
      return <ChampionCelebration tournament="La del colmado" names="Wilfri" prize={0} pair={false} trophy={false} onClose={noop} />;
    }
    const lobby = s === 'casa-torneo-lobby';
    const over = s === 'casa-podio';
    const cast: Record<string, { name: string; avatar: string | null; level: number }> = {
      'house:e2:1': { name: 'Ramoncito', avatar: pic('23'), level: 14 },
      'house:e3:1': { name: 'Yudelka', avatar: pic('10'), level: 2 },
    };
    const names = { me: 'Wilfri', y: 'Yokasta', 'house:e2:1': 'Ramoncito', 'house:e3:1': 'Yudelka' } as Record<string, string>;
    const entries: EntryRow[] = [
      { id: 'e0', player1: 'me', player2: null, eliminated_round: over ? 2 : null, placement: over ? 2 : null },
      { id: 'e1', player1: 'y', player2: null, eliminated_round: over ? 1 : null, placement: over ? 3 : null },
      { id: 'e2', player1: 'house:e2:1', player2: null, eliminated_round: null, placement: over ? 1 : null },
      { id: 'e3', player1: 'house:e3:1', player2: null, eliminated_round: over ? 1 : null, placement: over ? 3 : null },
    ];
    const match = (id: string, round: number, slot: number, a: string | null, b: string | null, m: Partial<MatchRow>): MatchRow =>
      ({ id, round, slot, entry_a: a, entry_b: b, room_id: null, winner: null, status: 'waiting', result: null, ready_by: null, ...m });
    const matches: MatchRow[] = lobby ? [] : over ? [
      match('m1', 1, 0, 'e0', 'e3', { winner: 'e0', status: 'done', result: 'played' }),
      match('m2', 1, 1, 'e1', 'e2', { winner: 'e2', status: 'done', result: 'played' }),
      match('m3', 2, 0, 'e0', 'e2', { winner: 'e2', status: 'done', result: 'played' }),
    ] : [
      match('m1', 1, 0, 'e0', 'e1', { room_id: 'r1', status: 'ready', ready_by: new Date(Date.now() + 83_000).toISOString() }),
      match('m2', 1, 1, 'e2', 'e3', { status: 'playing' }),
      match('m3', 2, 0, null, null, {}),
    ];
    const tour: TournamentRow = {
      id: 't1', code: 'KXQTB', name: 'Torneo de la semana', host: 'adm', mode: '1v1', size: 4, buy_in: 0, rules: publicRules('1v1'),
      turn_seconds: 25, phase: lobby ? 'lobby' : over ? 'finished' : 'playing', rounds: lobby ? null : 2, pot: 1000, champion: over ? 'e2' : null,
      starts_at: lobby ? new Date(Date.now() + 9 * 60_000).toISOString() : null, cancel_reason: null,
      seeding: 'random', partner_matching: 'random', visibility: 'public', official: true, featured: true, prize: 1000,
      description: null, real_prize: null, real_prize_second: null,
    };
    return (
      <div className="screen tour-screen">
        <TournamentView tour={lobby ? { ...tour, host: 'me', official: false, featured: false, prize: 0, pot: 0, name: 'La del colmado' } : tour}
          entries={lobby ? entries.slice(0, 2) : entries} matches={matches} names={names} uid="me" house={lobby ? {} : cast}
          checkins={new Set(lobby ? ['me', 'y'] : [])} xp={{ me: 1_240, y: 6_200 }}
          onEdit={noop} onPair={noop} onUnpair={noop}
          onStart={noop} onCancel={noop} onLeave={noop} onKick={noop} onPlay={noop} onCheckIn={noop} onWatch={noop} />
      </div>
    );
  }
  if (s.startsWith('tournament-')) {
    // tournament-lobby | tournament-bracket | tournament-final (I won: the celebration) | tournament-podium (seen by the
    // runner-up) | tournament-out (knocked out: watch the others) | tournament-noshow
    // | tournament-scheduled (before check-in) | tournament-checkin (open, not checked in) | tournament-checkin-host (all in: start now)
    // tournament-pick (players pick their opponent) | tournament-xp (seeded by XP) | tournament-admin (an admin fixing it)
    const scheduled = s === 'tournament-scheduled' || s.startsWith('tournament-checkin');
    const lobbyish = ['tournament-lobby', 'tournament-pick', 'tournament-xp', 'tournament-admin', 'tournament-official'].includes(s);
    // tournament-official: an admin's official tournament, seen by that admin (they run it, they don't play)
    const official = s === 'tournament-official';
    const phase = lobbyish || scheduled ? 'lobby' : s === 'tournament-final' || s === 'tournament-podium' ? 'finished' : 'playing';
    const seeding = s === 'tournament-pick' ? 'pick' : s === 'tournament-xp' || s === 'tournament-admin' ? 'xp' : 'random';
    const me = official ? 'adm' : s === 'tournament-podium' || s === 'tournament-out' ? 'y' : 'me';
    const names = { me: 'Wilfri', y: 'Yokasta', r: 'Robert', k: 'Kirsy', c: 'Chelo' } as Record<string, string>;
    const entries: EntryRow[] = ['me', 'y', 'r', 'k', 'c'].map((p, i) => ({
      id: `e${i}`, player1: p, player2: null,
      eliminated_round: phase === 'finished' ? [null, 3, 2, 2, 1][i] : phase === 'playing' ? [null, 1, null, null, null][i] : null,
      placement: phase === 'finished' ? [1, 2, 3, 3, 5][i] : phase === 'playing' ? [null, 5, null, null, null][i] : null,
    }));
    const soon = new Date(Date.now() + 83_000).toISOString();
    const done = (id: string, round: number, slot: number, a: string, b: string | null, winner: string, result: MatchRow['result'] = 'played'): MatchRow =>
      ({ id, round, slot, entry_a: a, entry_b: b, room_id: null, winner, status: 'done', result, ready_by: null });
    const matches: MatchRow[] = phase === 'lobby' ? [] : [
      done('m1', 1, 0, 'e0', 'e1', 'e0'),
      done('m2', 1, 1, 'e2', null, 'e2', 'bye'),
      done('m3', 1, 2, 'e3', null, 'e3', 'bye'),
      done('m4', 1, 3, 'e4', null, 'e4', 'bye'),
      ...(phase === 'finished' ? [
        done('m5', 2, 0, 'e0', 'e2', 'e0'),
        done('m6', 2, 1, 'e3', 'e4', 'e4', 'forfeit'),
        done('m7', 3, 0, 'e0', 'e4', 'e0'),
      ] : s === 'tournament-noshow' ? [
        { ...done('m5', 2, 0, 'e0', 'e2', ''), winner: null, result: 'no_show' } as MatchRow,
        { id: 'm6', round: 2, slot: 1, entry_a: 'e3', entry_b: 'e4', room_id: 'r2', winner: null, status: 'playing', result: null, ready_by: null } as MatchRow,
        { id: 'm7', round: 3, slot: 0, entry_a: null, entry_b: null, room_id: null, winner: null, status: 'waiting', result: null, ready_by: null } as MatchRow,
      ] : [
        { id: 'm5', round: 2, slot: 0, entry_a: 'e0', entry_b: 'e2', room_id: 'r1', winner: null, status: 'ready', result: null, ready_by: soon } as MatchRow,
        { id: 'm6', round: 2, slot: 1, entry_a: 'e3', entry_b: 'e4', room_id: 'r2', winner: null, status: 'playing', result: null, ready_by: null } as MatchRow,
        { id: 'm7', round: 3, slot: 0, entry_a: null, entry_b: null, room_id: null, winner: null, status: 'waiting', result: null, ready_by: null } as MatchRow,
      ]),
    ];
    const tour: TournamentRow = {
      id: 't1', code: 'KXQTB', name: 'Copa del barrio', host: 'me', mode: '1v1', size: 8, buy_in: official ? 0 : 500, rules: publicRules('1v1'),
      turn_seconds: 25, phase, rounds: phase === 'lobby' ? null : 3, pot: 2500, champion: phase === 'finished' ? 'e0' : null,
      starts_at: scheduled || lobbyish ? new Date(Date.now() + (s === 'tournament-scheduled' || lobbyish ? 95 : 9) * 60_000).toISOString() : null, cancel_reason: null,
      seeding, partner_matching: 'random', visibility: official ? 'public' : 'private', official, featured: official, prize: official ? 10_000 : 0,
      description: official ? 'El torneo del mes: el campeón se lleva el trofeo de octubre.' : null,
      real_prize: official ? 'RD$5,000 por transferencia' : null, real_prize_second: official ? 'Recarga de RD$500' : null,
    };
    const xp = { me: 1_240, y: 6_200, r: 380, k: 2_100, c: 90 } as Record<string, number>;
    const pairs: PairRow[] = s === 'tournament-pick' ? [{ entry_a: 'e1', entry_b: 'e2', set_by: 'player' }]
      : s === 'tournament-admin' ? [{ entry_a: 'e0', entry_b: 'e3', set_by: 'admin' }] : [];
    const checkins = new Set(s === 'tournament-checkin' ? ['y', 'r'] : s === 'tournament-checkin-host' ? ['me', 'y', 'r', 'k'] : []);
    return (
      <div className="screen tour-screen">
        <TournamentView tour={{ ...tour, host: official ? 'adm' : s === 'tournament-checkin' || s === 'tournament-admin' ? 'y' : 'me' }}
          entries={phase === 'lobby' ? (lobbyish && s !== 'tournament-lobby' ? entries : entries.slice(0, 4)) : entries}
          matches={matches} names={names} uid={me} checkins={checkins} admin={s === 'tournament-admin' || official} pairs={pairs} xp={xp}
          onEdit={noop} onPair={noop} onUnpair={noop}
          onStart={noop} onCancel={noop} onLeave={noop} onKick={noop} onPlay={noop} onCheckIn={noop} onWatch={noop} />
      </div>
    );
  }
  if (s === 'trophy-history') {
    // A player's tournaments on their profile.
    const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
    const rows: TournamentHistoryRow[] = [
      { id: 'a', name: 'Copa del barrio', mode: '1v1', size: 8, rounds: 3, pot: 2500, finished_at: day(1), placement: 1, eliminated_round: null, entries: 7, partner: null, champion: 'Wilfri' },
      { id: 'b', name: 'Viernes de dominó', mode: '2v2', size: 4, rounds: 2, pot: 0, finished_at: day(6), placement: 2, eliminated_round: 2, entries: 4, partner: 'Yokasta', champion: 'Robert & Kirsy' },
      { id: 'c', name: 'Torneo del colmado', mode: '1v1', size: 8, rounds: 3, pot: 4000, finished_at: day(12), placement: 3, eliminated_round: 2, entries: 8, partner: null, champion: 'Chelo' },
      { id: 'd', name: 'Liga de la esquina con un nombre largo', mode: '1v1', size: 16, rounds: 4, pot: 0, finished_at: day(30), placement: 9, eliminated_round: 1, entries: 12, partner: null, champion: 'Papo' },
    ];
    return (
      <div className="tab-page profile-page">
        <h3 className="section-title">🏆 Mis torneos</h3>
        <TournamentHistoryList rows={rows} self onOpen={noop} />
        <h3 className="section-title">🏆 Mis torneos (vacío)</h3>
        <TournamentHistoryList rows={[]} self />
      </div>
    );
  }
  if (s === 'final-trophy' || s === 'final-second') {
    // The end of a tournament's final, in the result sheet.
    let g = newGame(() => 0.37, publicRules('1v1'));
    for (let i = 0; i < 400 && !g.handResult; i++) g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, () => 0.5));
    const view = { ...publicState(g), scores: [104, 57], winner: s === 'final-trophy' ? 0 : 1 };
    return (
      <TableView view={view} myHand={[]} mySeat={0} names={['', 'Yokasta']} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} resultNote={<FinalTrophy won={s === 'final-trophy'} tournament="Copa del barrio" />}
        endActions={<><button className="btn primary">🏆 Ver el trofeo</button><button className="btn ghost">Salir</button></>} />
    );
  }
  if (s.startsWith('install-')) {
    // install-prompt (Android/Chrome) | install-ios | install-ios-inapp
    const kind = s.slice('install-'.length) as InstallKind;
    return (
      <>
        <MainScreen profile={null} guest={false} online tab="home" onTab={noop} onPractice={noop} onSignIn={noop} />
        <InstallSheet install={{ kind, available: true, nudge: true, install: async () => false }} onClose={noop} />
      </>
    );
  }
  if (s === 'reveal') return <ChestReveal reward={{ kind: 'gold', chips: 850, xp: 60 }} onClose={noop} />;
  if (s === 'shop') return <div className="game-shell"><main className="game-body"><ShopTab profile={profile} guest={false} onLinkGoogle={noop} /></main></div>;
  if (s === 'sponsor-table' || s === 'sponsor-table-white' || s === 'sponsor-table-1v1' || s === 'sponsor-table-tile') {
    // A sponsored table mid-hand: the logo printed on the felt under the dominoes.
    const mode = s === 'sponsor-table-1v1' ? '1v1' : '2v2';
    let g = newGame(Math.random, publicRules(mode));
    for (let i = 0; i < 9 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    const sponsor = { ...FAKE_SPONSOR, style: (s === 'sponsor-table-white' ? 'white' : 'color') as 'color' | 'white', opacity: s === 'sponsor-table-white' ? 0.28 : 0.45,
      tileUrl: s === 'sponsor-table-tile' ? FAKE_TILE_LOGO : null };
    return (
      <TableView view={publicState(g)} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} endActions={null} sponsor={sponsor} onSponsorTap={noop} onShare={noop} />
    );
  }
  if (s === 'sponsor-cards') {
    return (
      <div className="admin"><main className="admin-body"><div className="sp-list">
        <SponsorCard s={fakeSponsorRow()} url={FAKE_LOGO} copied={null} onEdit={noop} onPause={noop} onReport={noop} onDelete={noop} onCopyLink={noop} />
        <SponsorCard s={fakeSponsorRow({ id: 'sp2', name: 'Ferretería Popular', style: 'white', opacity: 0.3, paused: true, link: null, salas: [], tournaments: true, tournament_codes: ['KXQTB'], games: 88, players: 40, views: 190, taps: 0, games_7d: 0, views_7d: 0, taps_7d: 0, max_views: null, views_used: 190 })}
          url={FAKE_LOGO} copied="link" onEdit={noop} onPause={noop} onReport={noop} onDelete={noop} onCopyLink={noop} />
      </div></main></div>
    );
  }
  if (s === 'sponsor-ficha-admin') {
    return (
      <div className="admin"><main className="admin-body"><div className="sp-editor">
        <h2>Logo en las fichas</h2>
        <SponsorBacks sponsor={{ url: FAKE_LOGO, style: 'color', tileUrl: FAKE_TILE_LOGO }} />
      </div></main></div>
    );
  }
  if (s === 'sponsor-report' || s === 'sponsor-report-done' || s === 'sponsor-report-new') {
    // The page a sponsor opens from their private link: 30 days of made-up traffic.
    const today = new Date();
    const days = Array.from({ length: 30 }, (_, i) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29 + i);
      const started = i >= 20;
      const views = s === 'sponsor-report-new' ? (i === 29 ? 14 : 0) : started ? Math.round(260 + 180 * Math.sin(i / 1.7) + (i % 7 === 5 ? 220 : 0)) : 0;
      return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, views, taps: Math.round(views / 60) };
    });
    const views = days.reduce((a, d) => a + d.views, 0);
    const r: SponsorReport = {
      name: 'Colmado La Esquina', image_path: 'x.webp', link: 'https://wa.me/18095551234', style: 'color', opacity: 0.45, size: 0.62,
      salas: [0, 500, 1000], custom: true, tournaments: false, tournament_codes: [],
      starts_at: new Date(Date.now() - 9 * 86_400_000).toISOString(), ends_at: new Date(Date.now() + 21 * 86_400_000).toISOString(), paused: false,
      max_views: 5000, views_used: s === 'sponsor-report-done' ? 5000 : views, games: Math.round(views / 3.1), players: Math.round(views / 6.4), views,
      taps: days.reduce((a, d) => a + d.taps, 0), tappers: 40, days, updated_at: new Date().toISOString(),
    };
    return <SponsorReportView r={{ ...r, image_path: '' }} previewUrl={FAKE_LOGO} onRefresh={noop} />;
  }
  if (s === 'sponsor-editor') {
    return <div className="admin"><main className="admin-body"><SponsorEditor initial={null} onDone={noop} onCancel={noop} upload={async () => 'fake.webp'} /></main></div>;
  }
  if (s.startsWith('gameover')) {
    const won = s.includes('won');
    const sponsored = s.includes('sponsor');
    let g = newGame(Math.random, publicRules('2v2')) as GameState;
    g = { ...g, scores: won ? [104, 57] : [61, 112], winner: won ? 0 : 1, handNo: 6,
      tally: { capicuas: [2, 1], tranques: [1, 0], hands: won ? [4, 2] : [2, 4] },
      seatStats: won
        ? { points: [71, 32, 33, 25], dominoes: [3, 1, 1, 1], capicuas: [2, 1, 0, 0], tiles: [24, 21, 19, 22], passes: [3, 7, 6, 5] }
        : { points: [36, 60, 25, 52], dominoes: [1, 2, 1, 2], capicuas: [0, 1, 0, 0], tiles: [19, 23, 20, 24], passes: [6, 4, 7, 3] },
      handResult: { kind: 'domino', winnerSeat: 0, side: 0, points: 31, capicua: true, bonus: 25, total: 56, counts: [0, 12, 9, 10], hands: [[], [], [], []], tieToMano: false } };
    return (
      <TableView view={publicState(g)} myHand={[]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} showXp
        resultNote={<><div className="reward chips up"><span>🪙</span><b>+1,000</b></div>
          <div className="reward chest"><ChestArtPreview /><b>Cofre de plata</b></div></>}
        endActions={<><button className="btn primary">Jugar otra</button>
          {won && <ShareResultButton view={publicState(g)} mySeat={0} name={(seat) => ['Wilfri', 'Yokasta', 'Robert', 'Kirsy'][seat]} />}
          <button className="btn ghost">Salir</button>
          {s.includes('aviso') && <PushNudge uid="me" where="result" why={strings('es').push.nudgeGame} push={fakePush('off')} />}</>}
        sponsor={sponsored ? FAKE_SPONSOR : undefined} onSponsorTap={sponsored ? noop : undefined} />
    );
  }
  if (s === 'big-hand') {
    // 1v1 after drawing a lot: 15 tiles have to fit a phone without scrolling sideways.
    const g = newGame(Math.random, publicRules('1v1'));
    const hand = fullSet().slice(13);
    return (
      <TableView view={{ ...publicState(g), turn: 0 }} myHand={hand} mySeat={0} names={['', 'Yokasta']} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} avatars={[profile.avatar_url, face('#c0487a')]} speaking={new Set([1 as Seat])}
        voice={<VoiceButton voice={fakeVoice({ status: 'on', micOn: true })} me="me" />} endActions={null} />
    );
  }
  if (s === 'voice') {
    // Every state of the voice button, then a 2v2 table with Yokasta talking.
    const states: [string, Voice][] = [
      ['off, 2 on voice', fakeVoice({ status: 'off' })],
      ['connecting', fakeVoice({ status: 'connecting' })],
      ['live', fakeVoice({ status: 'on', micOn: true })],
      ['live + talking', fakeVoice({ status: 'on', micOn: true, speaking: new Set(['me']) })],
      ['muted', fakeVoice({ status: 'on', micOn: false })],
      ['mic blocked', fakeVoice({ status: 'on', micBlocked: true })],
      ['needs tap', fakeVoice({ status: 'on', needsTap: true })],
      ['error', fakeVoice({ status: 'error' })],
    ];
    return (
      <div className="screen" style={{ gap: 10 }}>
        {states.map(([label, v], i) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <small className="fine" style={{ width: 110, textAlign: 'left' }}>{label}</small>
            <VoiceButton voice={v} me="me" others={i === 0 ? 2 : 0} />
          </div>
        ))}
      </div>
    );
  }
  if (s.startsWith('invite-card')) {
    // El patio: an invite arriving on the menus opens as a card. invite-card | invite-card-1v1 | invite-card-arcade
    // | invite-card-torneo | invite-card-largo (12-letter name) | invite-card-juego (accepting would forfeit a game).
    const inv: Invite = s.includes('torneo') ? sampleTournamentInvite
      : { ...sampleInvite, expires_at: new Date(Date.now() + 581_000).toISOString(), details: {
        ...sampleInvite.details,
        ...(s.includes('1v1') ? { mode: '1v1', stake: 0, target: 100 } : {}),
        ...(s.includes('arcade') ? { ruleset: 'arcade', stake: 0 } : {}),
        ...(s.includes('largo') ? { from: 'Hermenegildo' } : {}),
      } };
    return (
      <SocialContext.Provider value={fakeSocial({ invites: [inv] })}>
        <Screen s="inicio" />
        <InviteToast onRoom={noop} onTournament={noop} join={async (roomId, forfeit) => (forfeit || !s.includes('juego') ? { roomId } : 'in_game')} />
      </SocialContext.Provider>
    );
  }
  if (s === 'invite-in-game') {
    // Invited while playing: Unirme warns that accepting forfeits the game in progress.
    return (
      <SocialContext.Provider value={fakeSocial({ invites: [sampleInvite] })}>
        <div className="game-shell"><main className="game-body" /></div>
        <InviteToast compact onRoom={noop} onTournament={noop} join={async (roomId, forfeit) => (forfeit ? { roomId } : 'in_game')} />
      </SocialContext.Provider>
    );
  }
  if (s === 'friends' || s === 'friends-invite' || s === 'friends-empty') {
    // Mesas tab's friend card; friends-invite adds Yokasta's invite on top; friends-empty is a brand-new player.
    const over = s === 'friends-invite' ? { invites: [sampleInvite] } : s === 'friends-empty' ? { friends: [], online: new Map() } : {};
    return (
      <SocialContext.Provider value={fakeSocial(over)}>
        <div className="game-shell"><main className="game-body"><div className="tab-page">
          <FriendsSection profile={profile} onQuickInvite={noop} onWatch={noop} push={fakePush('off')} />
        </div></main></div>
        <InviteToast onRoom={noop} onTournament={noop} />
      </SocialContext.Provider>
    );
  }
  if (s === 'invite-sheet' || s === 'invite-sheet-states') {
    // invite-sheet-states: one friend per state — sitting here, coming, said no, never answered, just invited.
    const at = (mins: number) => new Date(Date.now() + mins * 60_000).toISOString();
    const row = (id: string, to: string, status: Invite['status'], expires: number): Invite =>
      ({ ...sampleInvite, id, from_user: 'me', to_user: to, room_id: 'r1', status, created_at: at(-3), expires_at: at(expires) });
    const sent = s === 'invite-sheet' ? undefined : [
      row('s1', 'f-yoka', 'accepted', 7), row('s2', 'f-robert', 'declined', 7), row('s3', 'f-chelo', 'sent', -1), row('s4', 'f-papo', 'sent', 7),
    ];
    const friends = s === 'invite-sheet' ? sampleFriends : [...sampleFriends, { id: 'f-long', name: 'el papá de ustedes', avatar: null, xp: 9_000, state: 'friend' as const }];
    return (
      <SocialContext.Provider value={fakeSocial(sent ? { sent, friends } : {})}>
        <InviteFriendsSheet target={{ roomId: 'r1' }} seated={s === 'invite-sheet' ? undefined : ['f-long']} onClose={noop} />
      </SocialContext.Provider>
    );
  }
  if (s === 'entrar' || s.startsWith('correo') || s.startsWith('guardar')) {
    // Signing in. entrar: the screen as it is with email sign-in off. correo: the «Entrar con correo» button on it.
    // correo-dir (the address) | correo-typo (a slip caught) | correo-codigo (the code) | correo-mal (wrong code) | correo-espera
    // (asked too fast) | correo-sin (no signal) | correo-largo (a long address) | correo-mesa / correo-mesa-codigo (from an invite link).
    // A guest keeping their account: guardar (Google or email) | guardar-dir | guardar-codigo | guardar-ocupado (that address has
    // an account) | guardar-listo. Nothing is sent; 123456 is the right code, and ya@gmail.com already has an account.
    forceEmailSignIn(s !== 'entrar');
    const send = async (email: string, use: string): Promise<EmailProblem | null> => (use === 'keep' && email === 'ya@gmail.com' ? 'taken' : null);
    const check = async (_email: string, code: string): Promise<EmailProblem | null> => (code === '123456' ? null : 'bad_code');
    const long = 'maximiliano.delossantos.rodriguez@hotmail.com';
    const start: EmailFormStart | undefined =
      s.endsWith('-dir') ? { email: 'ana.perez@gmail.com' }
      : s.endsWith('-typo') ? { email: 'ana.perez@gmial.con' }
      : s.endsWith('-codigo') ? { email: 'ana.perez@gmail.com', step: 'code', wait: 48 }
      : s.endsWith('-mal') ? { email: 'ana.perez@gmail.com', step: 'code', code: '123450', problem: 'bad_code', wait: 0 }
      : s.endsWith('-espera') ? { email: 'ana.perez@gmail.com', problem: 'wait' }
      : s.endsWith('-sin') ? { email: 'ana.perez@gmail.com', problem: 'offline' }
      : s.endsWith('-largo') ? { email: long, step: 'code', wait: 48 }
      : s.endsWith('-ocupado') ? { email: 'ya@gmail.com', problem: 'taken' }
      : undefined;
    if (s.startsWith('guardar')) {
      const view = s === 'guardar' ? 'choose' : s === 'guardar-listo' ? 'saved' : 'email';
      return (
        <>
          <Screen s="inicio-invitado" />
          <SaveAccountSheet onGoogle={noop} onClose={noop} start={{ ...start, view }} send={send} check={check} />
        </>
      );
    }
    const mesa = s.includes('-mesa');
    const peek: InvitePeek = { code: 'KSNP', host: 'Yokasta', mode: '2v2', stake: 0, target: 100, ruleset: 'traditional', seated: 1, seats: 4, state: 'open' };
    const opened = s === 'correo' || s === 'entrar' || s === 'correo-mesa' ? undefined : start ?? {};
    return <SignIn onBack={noop} known={{ peek: mesa ? peek : undefined, email: opened, send, check }} invited={mesa ? { kind: 'table', code: 'KSNP' } : undefined} />;
  }
  if (s.startsWith('welcome')) {
    // Someone without an account opened an invite link: welcome (open table) | welcome-largo (12-letter host)
    // | welcome-chelitos (chip table: no guests) | welcome-llena | welcome-empezada | welcome-nohay (no such table)
    // | welcome-buscando (server not answered yet) | welcome-sin (server couldn't say) | welcome-arcade | welcome-torneo.
    const base: InvitePeek = { code: 'KSNP', host: 'Yokasta', mode: '2v2', stake: 0, target: 100, ruleset: 'traditional', seated: 1, seats: 4, state: 'open' };
    const peek: InvitePeek | null | undefined | 'gone' =
      s === 'welcome-largo' ? { ...base, host: 'Maximiliano9', mode: '1v1', seats: 2 }
      : s === 'welcome-chelitos' ? { ...base, stake: 25_000, seated: 3 }
      : s === 'welcome-llena' ? { ...base, seated: 4, state: 'full' }
      : s === 'welcome-empezada' ? { ...base, seated: 4, state: 'started' }
      : s === 'welcome-arcade' ? { ...base, ruleset: 'arcade', seated: 2 }
      : s === 'welcome-nohay' ? 'gone'
      : s === 'welcome-buscando' ? undefined
      : s === 'welcome-sin' ? null
      : base;
    if (s.startsWith('welcome-noche')) {
      // …by a noche de dominó's link: welcome-noche | welcome-noche-cancelada | welcome-noche-nohay | welcome-noche-buscando.
      const look: NightLook = { code: 'QWERTY', name: 'Viernes de dominó', mode: '2v2', startsAt: nightAt(3), host: 'Yokasta', going: 5, cancelled: s.endsWith('cancelada'), state: 'upcoming' };
      return <SignIn onBack={noop} known={{ peek: null, night: s.endsWith('nohay') ? 'gone' : s.endsWith('buscando') ? undefined : look }} invited={{ kind: 'night', code: 'QWERTY' }} />;
    }
    return <SignIn onBack={noop} known={{ peek }} invited={s === 'welcome-torneo' ? { kind: 'tournament', code: 'PAREJ' } : { kind: 'table', code: 'KSNP' }} />;
  }
  if (s.startsWith('noche')) {
    // A noche de dominó's screen: noche (a guest who hasn't answered) | noche-voy | noche-no | noche-mia (the host)
    // | noche-abierta (15 minutes before: nobody opened the table yet) | noche-mesa (a table with 2 of 4) | noche-llena
    // | noche-cancelada | noche-pasada | noche-nohay | noche-larga (long names, 12 people) | noche-nueva (the sheet to set one)
    // | noche-avisos-on (notifications already on: no card).
    if (s === 'noche-nueva') {
      return <><Screen s="inicio" /><NightFormSheet onClose={noop} onCreated={noop} create={async () => ({ code: 'QWERTY' })} /></>;
    }
    const people = ['Yokasta', 'Robert', 'Kirsy', 'Wilfri', 'Chelo', 'Papo', 'Maximiliano9', 'Fior', 'Juan', 'Luz', 'Pedro', 'Altagracia'];
    const going = (n: number) => people.slice(0, n).map((name, i) => ({ id: name === 'Wilfri' ? 'me' : `p${i}`, name, avatar: i % 3 === 0 ? face(['#d9534f', '#3b7dd8', '#7a3d8f'][i % 3]) : null }));
    const open = s.includes('abierta') || s.includes('mesa') || s.includes('llena');
    const mine = s.includes('mia');
    const base: NightView = {
      code: 'QWERTY', name: s.includes('larga') ? 'La noche de los compadres 2026' : 'Viernes de dominó', mode: '2v2',
      startsAt: s.includes('pasada') ? Date.now() - 6 * 3_600_000 : open ? nightAt(0, 9) : nightAt(3),
      host: mine ? 'Wilfri' : s.includes('larga') ? 'Maximiliano9' : 'Yokasta', isHost: mine, cancelled: s.includes('cancelada'),
      state: s.includes('pasada') ? 'over' : open ? 'open' : 'upcoming',
      going: going(s.includes('larga') ? 12 : s.includes('voy') || mine || open ? 4 : 3).filter((g) => g.id !== 'me' || s.includes('voy') || mine || open),
      declined: s.includes('larga') ? 3 : 1,
      me: mine || s.includes('voy') || open ? 'going' : s.includes('-no') && !s.includes('nohay') ? 'no' : null,
      table: s.includes('mesa') ? { code: 'KSNP', phase: 'lobby', seated: 2, seats: 4 } : s.includes('llena') ? { code: 'KSNP', phase: 'playing', seated: 4, seats: 4 } : null,
    };
    return <NightScreen code="QWERTY" uid="me" onBack={noop} onRoom={noop} known={s === 'noche-nohay' ? 'gone' : base} push={fakePush(s.includes('avisos-on') ? 'on' : 'off')} />;
  }
  if (s === 'mas-modos') return <><Screen s="inicio" /><MoreModesSheet onMode={noop} onArcade={noop} onPractice={noop} onTournaments={noop} onClose={noop} /></>;
  if (s.startsWith('aviso-')) {
    // The "turn on notifications" card where it shows: aviso-off | aviso-denied | aviso-install.
    const state = s.endsWith('denied') ? 'denied' : s.endsWith('install') ? 'install' : 'off';
    return <div className="screen"><PushNudge uid="me" where={s} why={strings('es').push.nudgeInvite} push={fakePush(state)} /><PushNudge uid="me" where={`${s}2`} why={strings('es').night.nudge} push={fakePush(state)} /></div>;
  }
  // The picture chat apps show beside a link to the game (tools/og.mjs turns it into public/og.png).
  if (s === 'og') return <ResultCardPreview card="og" />;
  if (s.startsWith('foto')) {
    // The picture for the group after a win: foto (2 vs 2) | foto-1v1 | foto-ffa | foto-larga (long names) | foto-arcade.
    const mode: Mode = s.includes('1v1') ? '1v1' : s.includes('ffa') ? 'ffa' : '2v2';
    let g = newGame(Math.random, publicRules(mode)) as GameState;
    g = { ...g, rules: { ...g.rules, target: mode === '2v2' ? 200 : 100 }, scores: mode === 'ffa' ? [104, 61, 88, 35] : mode === '1v1' ? [108, 74] : [205, 160], winner: 0, handNo: 11,
      tally: { ...g.tally, capicuas: mode === 'ffa' ? [2, 0, 1, 0] : [2, 1], hands: mode === 'ffa' ? [5, 2, 3, 1] : [7, 4] } };
    const names = s.includes('larga') ? ['Maximiliano9', 'Altagracia77', 'Bienvenido_RD', 'Encarnación12'] : ['Wilfri', 'Yokasta', 'Robert', 'Kirsy'];
    return <ResultCardPreview card={resultCardOf(strings('es'), publicState(g), 0, (seat) => names[seat]).card} />;
  }
  if (s === 'invitar' || s === 'invitar-mine') {
    // «Invitar» on Inicio: open my table (inviting happens there). invitar-mine: I already have one open.
    const mine: MyTable | null = s === 'invitar-mine' ? { roomId: 'r1', code: 'KSNP', kind: 'custom', mode: '2v2', phase: 'lobby', stake: 0, ruleset: 'traditional', others: 1 } : null;
    return (
      <SocialContext.Provider value={fakeSocial()}>
        <Screen s={mine ? 'inicio-mesa' : 'inicio'} />
        <QuickInviteSheet myTable={mine} onClose={noop} onRoom={noop} onCustom={noop} onShareGame={noop} onCode={noop} onNight={noop} />
      </SocialContext.Provider>
    );
  }
  if (s === 'lobby-invited' || s === 'lobby-invited-1' || s === 'lobby-invited-clasico') {
    // My private table with the list of who I invited: one friend per standing — on their screen, notified,
    // game closed and no notifications (send the link), said no, never answered, came and got up.
    // lobby-invited-1: a single friend the invite can't reach.
    const at = (mins: number) => new Date(Date.now() + mins * 60_000).toISOString();
    const row = (id: string, to: string, status: Invite['status'], expires: number, push: boolean, name: string): Invite =>
      ({ ...sampleInvite, id, from_user: 'me', to_user: to, room_id: 'r1', status, created_at: at(-3), expires_at: at(expires), details: { ...sampleInvite.details, from: 'Wilfri', push, name } });
    const friends: Friend[] = [...sampleFriends,
      { id: 'f-long', name: 'Maximiliano9', avatar: null, xp: 9_000, state: 'friend' },
      { id: 'f-fior', name: 'Fior', avatar: face('#8a5fd1'), xp: 2_000, state: 'friend' }];
    const all = [
      row('s1', 'f-yoka', 'sent', 7, true, 'Yokasta'), row('s2', 'f-long', 'sent', 7, true, 'Maximiliano9'), row('s3', 'f-papo', 'sent', 7, false, 'Papo'),
      row('s4', 'f-robert', 'declined', 7, true, 'Robert'), row('s5', 'f-chelo', 'sent', -1, true, 'Chelo'), row('s6', 'f-fior', 'accepted', 7, true, 'Fior'),
    ];
    const r = data({
      room: room({ id: 'r1', kind: 'custom', phase: 'lobby', phase_ends_at: null, host: 'me', stake: 0, turn_seconds: 25,
        rules: { mode: '2v2', target: 100, capicuaBonus: 25, paseCorridoBonus: 0 } }),
      seats: [seat(0, 'Wilfri', 4, { ready: true })],
    });
    return (
      <SocialContext.Provider value={fakeSocial({ friends, sent: s === 'lobby-invited-1' ? [all[2]] : all })}>
        <Pregame r={r} uid="me" profile={profile} voice={null} onLeave={noop} />
      </SocialContext.Provider>
    );
  }
  if (s === 'quick-invite' || s === 'quick-invite-mine') {
    const mine: MyTable | null = s === 'quick-invite-mine' ? { roomId: 'r1', code: 'KSNP', kind: 'custom', mode: '2v2', phase: 'lobby', stake: 0, ruleset: 'traditional', others: 1 } : null;
    return <SocialContext.Provider value={fakeSocial()}><QuickInviteSheet friend={sampleFriends[1]} myTable={mine} onClose={noop} onRoom={noop} onCustom={noop} /></SocialContext.Provider>;
  }
  if (s.startsWith('sheet-')) {
    // The sheets that open from Inicio and the top bar, over Inicio itself:
    // sheet-1v1 | sheet-2v2 | sheet-ffa (salas; add -pobre for a balance that locks the big ones, -fuera signed out)
    // | sheet-arcade | sheet-rules | sheet-settings | sheet-coins | sheet-coins-invitado | sheet-code.
    // sheet-coins never reaches a server: its buttons fail here, or succeed with &ok=1 (to hear the Aguinaldo bells).
    const giftOk = new URLSearchParams(location.search).get('ok') === '1';
    const fakeCall = () => (giftOk ? Promise.resolve({ ok: true }) : Promise.reject(new Error('preview')));
    const poor: Profile = { ...profile, chips: 640 };
    const who = s.includes('fuera') ? null : s.includes('pobre') ? poor : profile;
    const mode = (['1v1', '2v2', 'ffa'] as const).find((m) => s.includes(m));
    return (
      <>
        <Screen s="inicio" />
        {mode && <ModeSheet mode={mode} profile={who} guest={false} online onSala={noop} onPractice={noop} onSignIn={noop} onClose={noop} />}
        {s.includes('arcade') && <ArcadeSheet profile={who} online onPractice={noop} onOnline={noop} onPrivate={noop} onSignIn={noop} onClose={noop} />}
        {s.includes('rules') && <RulesSheet onClose={noop} />}
        {s.includes('settings') && <SettingsSheet onClose={noop} onInstall={noop} />}
        {s.includes('coins') && <CoinsSheet profile={s.includes('pobre') ? poor : profile} guest={s.includes('invitado')} onClose={noop} onError={noop} onLinkGoogle={noop} call={fakeCall} />}
        {s.includes('code') && <CodeSheet onClose={noop} onJoined={noop} onTournament={noop} />}
      </>
    );
  }
  if (s.startsWith('inicio')) {
    // The whole Inicio as a signed-in player sees it: top bar, sign, the four modes, gift / invite / missions, chests, tabs.
    // inicio | inicio-mesa (still seated) | inicio-largo (12-letter name, a balance in the millions) | inicio-simple (no arcade, no missions, no chests)
    // | inicio-invitado (guest) | inicio-aviso (a notice above the table).
    const soon = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
    const long = s.includes('largo');
    const simple = s.includes('simple');
    const guest = s.includes('invitado');
    const me: Profile = long ? { ...profile, display_name: 'Maximiliano9', chips: 12_345_678, xp: 96_000 } : profile;
    const seated: MyTable | undefined = s.includes('mesa')
      ? { roomId: 'r1', code: 'KSNP', kind: 'custom', mode: '2v2', phase: 'lobby', stake: 0, ruleset: 'traditional', others: 1 } : undefined;
    return (
      <GameShell tab="home" onTab={noop} badges={simple ? undefined : { tables: 2 }}
        top={<TopBar profile={me} onSettings={noop} onCoins={noop} onLevel={noop} onInbox={noop} inboxCount={simple ? 0 : 1} />}>
        <HomeTab profile={me} guest={guest} online dailyReady={!s.includes('reclamado')} table={seated} onResume={noop} onLeaveTable={noop}
          onDaily={noop} onAvatar={noop} onPlayNow={noop} onFriends={noop} onMore={noop} onNight={noop} nights={s.includes('noche') ? sampleNights : undefined} onOpenNight={noop} onLinkGoogle={guest ? noop : undefined}
          notice={s.includes('aviso') ? 'No se pudo salir de la mesa. Revisa tu conexión y toca «Salir de la mesa» otra vez.' : undefined}
          missions={simple ? undefined : { done: 2, total: 3, claimable: 2, onOpen: noop }}
          tournaments={s.includes('torneo') ? <EventMedals onOpen={noop} list={([
            { mode: '1v1', size: 16, buy_in: 500, prize: 10_000, pot: 13_000, seeding: 'xp', official: true, featured: true, description: null, member: false, real_prize: null,
              id: 'o1', code: 'COPAC', name: 'Copa Capicúa de octubre', starts_at: soon(26 * 60), host: 'Capicúa', people: 6, capacity: 16 },
            { mode: '1v1', size: 16, buy_in: 0, prize: 0, pot: 0, seeding: 'random', official: true, featured: true, description: null, member: false, real_prize: 'RD$5,000 por transferencia',
              id: 'o4', code: 'PREMI', name: 'Copa Colmado La Esquina', starts_at: soon(30 * 60), host: 'Capicúa', people: 2, capacity: 16 },
          ] as PublicTournament[]).slice(0, s.includes('torneos') ? 2 : 1)} /> : undefined}
          chests={simple ? null : <ChestSlots enabled onNeedAccount={noop} onChanged={noop} chests={[
            { id: 'a', slot: 0, kind: 'gold', unlock_at: soon(-1), game_id: null },
            { id: 'b', slot: 1, kind: 'silver', unlock_at: soon(95), game_id: null },
            { id: 'c', slot: 2, kind: 'diamond', unlock_at: null, game_id: null },
          ]} />} />
      </GameShell>
    );
  }
  if (s.startsWith('mesas') || s.startsWith('perfil') || s.startsWith('ranking')) {
    // The other three tabs inside the shell, with sample people (nothing is fetched):
    // mesas | mesas-vacio (new player, no open tables) | mesas-invitado · perfil | perfil-largo (12-letter name) | perfil-invitado · ranking | ranking-fichas.
    const long = s.includes('largo');
    const guest = s.includes('invitado');
    const me: Profile = long ? { ...profile, display_name: 'Maximiliano9', chips: 12_345_678, xp: 96_000 } : profile;
    const tab = s.startsWith('mesas') ? 'tables' : s.startsWith('perfil') ? 'profile' : 'ranking';
    const shell = (body: React.ReactNode) => (
      <GameShell tab={tab} onTab={noop} badges={{ tables: 2 }}
        top={<TopBar profile={me} onSettings={noop} onCoins={noop} onLevel={noop} onInbox={noop} inboxCount={1} />}>
        {body}
      </GameShell>
    );
    if (tab === 'tables') {
      const empty = s.includes('vacio');
      const en = new URLSearchParams(location.search).get('lang') === 'en';
      const open: OpenTable[] = empty ? [] : [
        { id: 't1', code: 'KSNP', mode: '2v2', stake: 0, rules: { target: 100 }, seated: 2, host: 'Fiordaliza' },
        { id: 't2', code: 'PLMO', mode: '1v1', stake: 500, rules: { target: 150 }, seated: 1, host: 'Wilkin' },
        { id: 't3', code: 'TODO', mode: 'ffa', stake: 1000, rules: { target: 200, tranque: 'team' }, seated: 3, host: 'Hermenegildo' },
        { id: 't4', code: 'ARCA', mode: '2v2', stake: 0, rules: { target: 100, ruleset: 'arcade' }, seated: 1, host: 'Maximiliano9' },
      ];
      const at = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
      const tours: PublicTournament[] = empty ? [] : [
        { mode: '1v1', size: 16, buy_in: 500, prize: 10_000, pot: 13_000, seeding: 'xp', official: true, featured: true, description: null, member: false, real_prize: null,
          id: 'o1', code: 'COPAC', name: 'Copa Capicúa de octubre', starts_at: at(26), host: 'Capicúa', people: 6, capacity: 16 },
        { mode: '2v2', size: 4, buy_in: 1000, prize: 0, pot: 5000, seeding: 'random', official: false, featured: false, description: null, member: false, real_prize: null,
          id: 'o2', code: 'PAREJ', name: 'Parejas del viernes', starts_at: at(2), host: 'Yokasta', people: 5, capacity: 8 },
      ];
      return (
        <SocialContext.Provider value={fakeSocial(empty ? { friends: [], online: new Map() } : {})}>
          {shell(
            <TablesTab guest={guest} onCustom={noop} onRoom={noop} onCode={noop}
              friends={<FriendsSection profile={me} onQuickInvite={noop} onWatch={noop} push={fakePush('off')} />}
              tournaments={<section className="tour-section">
                <h3 className="section-title">🏆 {en ? 'Tournaments' : 'Torneos'}</h3>
                <button className="btn primary">＋ {en ? 'Create tournament' : 'Crear torneo'}</button>
                <OpenTournamentsList list={tours} onOpen={noop} />
              </section>}
              open={<OpenTablesCard tables={open} guest={guest} onJoin={noop} onRefresh={noop} />} />,
          )}
        </SocialContext.Provider>
      );
    }
    if (tab === 'profile') {
      const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
      const stats = { id: 'me', display_name: me.display_name, xp: me.xp, games: 214, wins: 121, capicuas: 9, pollonas: 4, biggest_pot: 4000, tournaments_won: 1, avatar_url: me.avatar_url ?? null };
      const history: TournamentHistoryRow[] = guest ? [] : [
        { id: 'a', name: 'Copa del barrio', mode: '1v1', size: 8, rounds: 3, pot: 2500, finished_at: day(1), placement: 1, eliminated_round: null, entries: 7, partner: null, champion: me.display_name },
        { id: 'b', name: 'Viernes de dominó', mode: '2v2', size: 4, rounds: 2, pot: 0, finished_at: day(6), placement: 2, eliminated_round: 2, entries: 4, partner: 'Yokasta', champion: 'Robert & Kirsy' },
      ];
      return shell(
        <PreviewLook>
          <ProfileTab profile={me} guest={guest} onLinkGoogle={noop} onTournament={noop} sample={{ stats, history }} />
        </PreviewLook>,
      );
    }
    const names = ['Maximiliano9', 'Yokasta', 'Wilfri', 'Robert', 'Kirsy', 'Chelo', 'Fiordaliza', 'Papo', 'Hermenegildo', 'Wilkin', 'Altagracia', 'Junior'];
    const rows: RankRow[] = names.map((n, i) => ({
      id: n === 'Wilfri' ? 'me' : `r${i}`, display_name: n, xp: 96_000 - i * 7_300, chips: 12_345_678 - i * 1_020_000, wins: 412 - i * 31,
      avatar_url: i % 3 === 0 ? face(['#3b7dd8', '#d85a3b', '#2f9d6a', '#8a4fd0'][i % 4]) : null,
    }));
    const by = s.includes('fichas') ? 'chips' : s.includes('ganadas') ? 'wins' : 'xp';
    return shell(<RankingList rows={rows} by={by} onBy={noop} me="me" onCard={noop} />);
  }
  if (s.startsWith('home-table')) {
    // Still sitting at a table: a lobby left open, a game walked out of, a matched public table, a tournament match.
    const base: MyTable = { roomId: 'r1', code: 'KSNP', kind: 'custom', mode: '2v2', phase: 'lobby', stake: 0, ruleset: 'traditional', others: 1 };
    const table: MyTable = s === 'home-table-playing' ? { ...base, phase: 'playing', stake: 5000 }
      : s === 'home-table-public' ? { ...base, kind: 'public', phase: 'ready', stake: 1000 }
      : s === 'home-table-tournament' ? { ...base, kind: 'tournament', phase: 'playing' }
      : s === 'home-table-arcade' ? { ...base, ruleset: 'arcade' }
      : base;
    return (
      <GameShell tab="home" onTab={noop} top={<TopBar profile={profile} onSettings={noop} onCoins={noop} onLevel={noop} />}>
        <HomeTab profile={profile} guest={false} online dailyReady table={table} onResume={noop} onLeaveTable={noop} onDaily={noop} onAvatar={noop}
          notice={s === 'home-table-notice' ? 'No se pudo salir de la mesa. Revisa tu conexión y toca «Salir de la mesa» otra vez.' : undefined}
          onPlayNow={noop} onFriends={noop} onMore={noop} onNight={noop} chests={null} />
      </GameShell>
    );
  }
  if (s === 'in-game-ask') {
    return <><div className="game-shell"><main className="game-body" /></div><InGameSheet onChoice={noop} /></>;
  }
  if (s === 'looks') {
    return <PreviewLook><div className="game-shell"><main className="game-body"><div className="tab-page"><LookPicker /></div></main></div></PreviewLook>;
  }
  if (s.startsWith('table-look')) {
    // table-look-<felt>-<tiles>, e.g. table-look-vino-latino
    const [, , felt = 'vino', tiles = 'latino'] = s.split('-').slice(0);
    let g = newGame(Math.random, publicRules('2v2'));
    for (let i = 0; i < 9 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    return (
      <PreviewLook felt={felt} tiles={tiles}>
        <TableView view={publicState(g)} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']} onPlay={noop} onNextHand={noop} onExit={noop}
          chat={{}} onChat={noop} endActions={null} />
      </PreviewLook>
    );
  }
  if (s === 'photo' || s === 'photo-none') {
    const p = { ...profile, avatar_url: s === 'photo' ? profile.avatar_url : null };
    return <div className="game-shell"><main className="game-body"><div className="tab-page profile-page"><PhotoPicker profile={p} level={7} /><h2 className="tab-title">{p.display_name}</h2></div></main></div>;
  }
  if (s === 'name-prompt' || s === 'name-new' || s === 'name-long' || s === 'rename' || s === 'rename-wait') {
    // Picking a name: "David" is taken (Google's first name, or a clash), "Papo" is a bot's; the rest are free.
    const taken = ['david', 'pope', 'robert'];
    setNameRpc(async (_fn, { p_name }) => {
      const name = p_name.trim();
      const key = nameKey(name);
      await new Promise((r) => setTimeout(r, 200));
      const suggestions = [`${name} RD`, `${name} DR`, `${name}27`];
      if (name.length < 2) return { data: { ok: false, error: 'name_length' }, error: null };
      if (['papo', 'chelo', 'jugador'].includes(key)) return { data: { ok: false, error: 'name_reserved', suggestions }, error: null };
      if (taken.includes(key)) return { data: { ok: false, error: 'name_taken', suggestions }, error: null };
      return { data: { ok: true, name }, error: null };
    });
    if (s === 'name-prompt') return <NamePrompt profile={{ ...profile, display_name: 'David', needs_name: true }} />;
    if (s === 'name-new') return <NamePrompt profile={{ ...profile, display_name: 'Jugador', needs_name: true }} />;
    if (s === 'name-long') return <NamePrompt profile={{ ...profile, display_name: 'el papá de ustedes', needs_name: true }} />;
    return <RenameSheet profile={{ ...profile, name_changed_at: s === 'rename-wait' ? new Date(Date.now() - 2 * 86_400_000).toISOString() : null }} onClose={noop} />;
  }
  // queue: after 20 s alone in line, the "few players" card offers practice with bots or a private table.
  if (s === 'queue' || s === 'queue-friendly') {
    return <QueueScreen stake={s === 'queue' ? 1000 : 0} mode="2v2" onMatched={noop} onCancel={noop} onPractice={noop} onCustom={noop} />;
  }
  if (s === 'custom-form') return <CustomForm profile={profile} onBack={noop} onCreated={noop} />;
  // …by someone with friends: «Avisar a mis amigos» shows.
  if (s === 'custom-form-amigos') return <SocialContext.Provider value={fakeSocial()}><CustomForm profile={profile} onBack={noop} onCreated={noop} /></SocialContext.Provider>;
  if (s === 'profile' || s === 'profile-online') {
    return <ProfileCard stats={{ id: 'x', display_name: 'Yokasta', xp: 6_200, games: 214, wins: 131, capicuas: 58, pollonas: 7, biggest_pot: 12_000, tournaments_won: 2, avatar_url: face('#c0487a'), chips: 48_250 }}
      online={s === 'profile-online'} onClose={noop} />;
  }
  if (s === 'lobby-muted') {
    // Voice on in the lobby, Yokasta muted from her card.
    const r = data({ seats: [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 6), seat(2, 'Robert', 5), seat(3, 'Chelo', 5, { is_bot: true, user_id: null })] });
    return <Pregame r={r} uid="me" profile={profile} voice={fakeVoice({ status: 'on', micOn: true, mutedPeers: new Set(['u-Yokasta']) })} onLeave={noop} />;
  }
  if (s === 'sponsor-between') {
    let g = newGame(Math.random, publicRules('2v2'));
    for (let i = 0; i < 400 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    return (
      <TableView view={{ ...publicState(g), winner: null }} myHand={[]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']}
        onPlay={noop} onNextHand={noop} onExit={noop} chat={{}} onChat={noop} endActions={null}
        readyUp={{ ready: new Set([1 as Seat]), waiting: [0 as Seat, 2 as Seat], deadline: Date.now() + 22_000 }}
        sponsor={FAKE_SPONSOR} onSponsorTap={noop} />
    );
  }
  if (s === 'between' || s === 'between-ready' || s === 'between-1v1') {
    // A hand just ended online: "Listo" (or waiting for the others), the clock, and who is carrying the game.
    const mode = s === 'between-1v1' ? '1v1' : '2v2';
    let g = newGame(Math.random, publicRules(mode));
    for (let hand = 0; hand < 2; hand++) {
      if (hand) g = nextHand(g);
      for (let i = 0; i < 400 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    }
    const pub = { ...publicState(g), winner: null, nextReady: (s === 'between-ready' ? [0, 1] : [1]) as Seat[] };
    const seats = mode === '1v1'
      ? [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 13)]
      : [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 13), seat(2, 'Robert', 6), seat(3, 'Chelo', 5, { is_bot: true, user_id: null })];
    const r = data({
      room: room({ phase: 'playing', current_game: 'g1', mode, rules: publicRules(mode) }),
      seats,
      online: new Set(['me', 'u-Yokasta', 'u-Robert']),
      game: { id: 'g1', public_state: pub, version: 9, stake: 1000, pot: 3000, turn_ms: 15000, auto_delay_ms: 25_000, settled: false },
      hand: [],
      receivedAt: Date.now() - 4000,
    });
    return <OnlineTable r={r} uid="me" voice={null} onLeave={noop} onPlayAnother={noop} />;
  }
  if (s === 'tranque-patio' || s === 'tranque-general') {
    // A blocked hand just ended: who blocked and who they were counted against, or (general) the pair totals.
    const rules: Rules = s === 'tranque-general' ? { ...publicRules('2v2'), tranque: 'team', scoring: 'losers' } : publicRules('2v2');
    let g = newGame(Math.random, rules);
    for (let tries = 0; tries < 300; tries++) {
      g = newGame(Math.random, rules);
      for (let i = 0; i < 400 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
      if (g.handResult?.kind === 'tranque' && !g.handResult.tieToMano) break;
    }
    const pub = { ...publicState(g), winner: null, nextReady: [1] as Seat[] };
    const r = data({
      room: room({ phase: 'playing', current_game: 'g1', rules }),
      seats: [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 13), seat(2, 'Robert', 6), seat(3, 'Kirsy', 5)],
      online: new Set(['me', 'u-Yokasta', 'u-Robert', 'u-Kirsy']),
      game: { id: 'g1', public_state: pub, version: 9, stake: 0, pot: 0, turn_ms: 15000, auto_delay_ms: 25_000, settled: false },
      hand: [],
      receivedAt: Date.now() - 4000,
    });
    return <OnlineTable r={r} uid="me" voice={null} onLeave={noop} onPlayAnother={noop} />;
  }
  if (s === 'redeal') {
    // Someone was dealt five doubles on a table that throws that deal in: the table hears who.
    const g = newGame(() => 0.37, { ...publicRules('2v2'), redeal5: true });
    const view = { ...publicState(g), events: [{ kind: 'redeal', seat: 1, doubles: 5 }] as GameEvent[] };
    return (
      <TableView view={view} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} endActions={null} turnDeadline={Date.now() + 12_000} />
    );
  }
  if (s === 'custom-general') {
    // A host's table with house rules: Regla General, 5 doubles and +30 bonuses, with chips on it.
    const r = data({
      room: room({ kind: 'custom', phase: 'lobby', phase_ends_at: null, host: 'me', stake: 500, turn_seconds: 25,
        rules: customRules({ mode: '2v2', stake: 500, target: 200, turnSeconds: 25, visibility: 'private', capicuaBonus: true,
          paseCorridoBonus: true, paseSalidaBonus: true, reglas: 'general', redeal5: true, bonusPoints: 30 }) }),
      seats: [seat(0, 'Wilfri', 4, { user_id: 'me' }), seat(1, 'Yokasta', 13, { ready: true }), seat(2, 'Robert', 6)],
    });
    return <Pregame r={r} uid="me" profile={profile} voice={null} onLeave={noop} />;
  }
  if (s === 'ready') {
    const r = data({
      room: room({ phase: 'ready', phase_ends_at: inFuture(17), mode: '1v1', rules: publicRules('1v1') }),
      seats: [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 13, { ready: true })],
      bets: [{ kind: 'cap1', amount: 250, multiplier: 2.7, status: 'open', payout: 0, game_id: null }],
    });
    return <Pregame r={r} uid="me" profile={profile} voice={null} onLeave={noop} />;
  }
  if (s === 'custom-guest') {
    // Someone else's full 2v2 table: the switch button explains the other team is full.
    const r = data({
      room: room({ kind: 'custom', phase: 'lobby', phase_ends_at: null, host: 'u-Robert', stake: 0, turn_seconds: 25,
        rules: { mode: '2v2', target: 100, capicuaBonus: 25, paseCorridoBonus: 25 } }),
      seats: [seat(0, 'Robert', 6, { ready: true }), seat(1, 'Wilfri', 4), seat(2, 'Kirsy', 2, { ready: true }), seat(3, 'Yokasta', 13)],
    });
    return <Pregame r={r} uid="me" profile={profile} voice={null} onLeave={noop} />;
  }
  if (s.startsWith('board-')) {
    // board-<mode>-<moves>[-t<turn seat>], e.g. board-2v2-24, board-ffa-18-t3: a game N moves in.
    const [, m = '2v2', moves = '16', turn] = s.split('-');
    const mode = m as '1v1' | '2v2' | 'ffa';
    let g = newGame(() => 0.37, publicRules(mode));
    for (let i = 0; i < Number(moves) && !g.handResult; i++) g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, () => 0.5));
    const view = publicState(g);
    if (turn) view.turn = Number(turn.slice(1)) as Seat;
    const names = mode === '1v1' ? ['', 'Yokasta'] : ['', 'Yokasta', 'Robert', 'Kirsy'];
    return (
      <TableView view={view} myHand={g.hands[0]} mySeat={0} names={names} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} endActions={null} turnDeadline={Date.now() + 12_000}
        avatars={mode === '1v1' ? [profile.avatar_url, face('#c0487a')] : [profile.avatar_url, face('#c0487a'), null, face('#2d8a5f')]} />
    );
  }
  if (s === 'markers') {
    // Close-up of every ownership marker on the busiest tiles, in three domino styles.
    const roles = ['me', 'partner', 'top', 'left', 'right'] as const;
    const styles = ['marfil', 'noche', 'latino'];
    return (
      <div style={{ padding: 12, display: 'grid', gap: 12 }}>
        {styles.map((st) => (
          <PreviewLook key={st} tiles={st}>
            <div className="mode-2v2" style={{ ...lookVars(feltById('verde'), tilesById(st)), background: '#0b4934', borderRadius: 12, padding: 8, height: 'auto', minHeight: 0 }}>
              <svg viewBox="-0.2 -0.2 16.4 2.4" style={{ width: '100%', display: 'block' }}>
                {roles.map((r, i) => (
                  <g key={r}>
                    <TileShape x={i * 3.2} y={0.5} vertical={false} first={6} second={5} owner={r} ownerName={r} className="placed" />
                    <TileShape x={i * 3.2 + 2.1} y={0} vertical first={6} second={6} owner={r} className="placed" />
                  </g>
                ))}
              </svg>
            </div>
          </PreviewLook>
        ))}
      </div>
    );
  }
  if (s === 'missions') return <MissionsSheet m={fakeMissions()} onClose={noop} />;
  if (s === 'home-missions') {
    return (
      <div className="game-shell"><main className="game-body tab-home">
        <HomeTab profile={profile} guest={false} online dailyReady onResume={noop} onDaily={noop} onAvatar={noop}
          onPlayNow={noop} onFriends={noop} onMore={noop} onNight={noop} chests={null} missions={{ done: 2, total: 3, claimable: 1, onOpen: noop }} />
      </main></div>
    );
  }
  if (s.startsWith('push-prompt')) {
    // "Activa los avisos" — push-prompt (off), push-prompt-denied, push-prompt-install, push-prompt-on.
    const state = (s.slice('push-prompt-'.length) || 'off') as Push['state'];
    return <PushPromptSheet push={fakePush(s === 'push-prompt' ? 'off' : state)} onInstall={noop} onClose={noop} />;
  }
  // Settings with the switch for «Fulano abrió una mesa».
  if (s === 'settings-avisos') {
    return <SettingsSheet onClose={noop} extra={<><PushRow push={fakePush('on')} /><TableNoticesRow uid="me" /></>} />;
  }
  if (s === 'settings-push') {
    return <SettingsSheet onClose={noop} extra={<><PushRow push={fakePush('off')} /><PushRow push={fakePush('install')} /></>} />;
  }
  if (s.startsWith('share') || s.startsWith('broadcast') || s === 'shared-watch' || s === 'shared-reconnecting') {
    // Sharing a live match: the player's sheet, the link viewer's table, the TikTok screen.
    const long = s.includes('long');
    let g = newGame(() => 0.37, publicRules('2v2'));
    for (let i = 0; i < (s === 'share-ended' ? 400 : 17) && !g.handResult; i++) g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, () => 0.5));
    let view = { ...publicState(g), turn: (s === 'share-ended' ? g.turn : 3) as Seat };
    if (s === 'share-ended') view = { ...view, scores: [104, 57], winner: 0 };
    const sponsor = s.includes('nosponsor') ? null : { ...FAKE_SPONSOR, tileUrl: FAKE_TILE_LOGO };
    const board: SharedBoard = {
      view, focus: 0,
      names: long ? ['Maximiliano Rodríguez', 'Yokasta Altagracia', 'Wilfri de los Santos', 'Kirsy Mercedes'] : ['Robert', 'Yokasta', 'Wilfri', 'Kirsy'],
      levels: [7, 13, 6, 5], avatars: [null, face('#c0487a'), null, face('#2d8a5f')], away: new Set<Seat>(),
      sponsor, turnDeadline: Date.now() + 11_000, chat: {}, pot: 3000,
    };
    if (s === 'share-invalid') return <ShareProblem p="invalid" onHome={noop} />;
    if (s === 'share-gone') return <ShareProblem p="gone" onHome={noop} />;
    if (s === 'broadcast-setup') return <BroadcastSetup fullscreen wake keepAwake onKeepAwake={noop} onStart={noop} onLeave={noop} />;
    // Table voice on the broadcast: a private table (two players on air, or nobody yet) or a public one.
    if (s.startsWith('broadcast-setup-')) {
      const voice = { isPrivate: s !== 'broadcast-setup-public', names: s === 'broadcast-setup-voice' ? ['Robert', 'Yokasta'] : [], on: true, set: noop };
      return <BroadcastSetup fullscreen wake keepAwake onKeepAwake={noop} voice={voice} onStart={noop} onLeave={noop} />;
    }
    if (s === 'broadcast-voice' || s === 'broadcast-tap') {
      const voice = { isPrivate: true, names: ['Robert'], on: true, set: noop, needsTap: s === 'broadcast-tap', enableAudio: noop };
      return <BroadcastCanvas board={board} overlay={null} onLeave={noop} speaking={new Set<Seat>([0])} voice={voice} />;
    }
    if (s.startsWith('broadcast')) return <BroadcastCanvas board={board} overlay={s === 'broadcast-lost' ? 'lost' : s === 'broadcast-ended' ? 'ended' : null} onLeave={noop} />;
    if (s === 'share-match' || s === 'share-match-air' || s === 'share-match-viewer' || s === 'share-match-spectator') {
      const share: ShareLinkState = {
        link: { id: 'l1', token: 'Q2FwaWN1YS1wcmV2aWV3LXRva2VuLW5vdC1yZWFs1234', expiresAt: Date.now() + 4 * 3600_000, focusSeat: 0, gameId: 'g1' },
        busy: false, error: null, revoked: false, others: [], create: async () => {}, revoke: async () => {}, revokeOthers: async () => {}, refreshOthers: async () => {},
      };
      return (
        <>
          <TableView view={view} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Wilfri', 'Kirsy']} onPlay={noop} onNextHand={noop} onExit={noop}
            chat={{}} onChat={noop} endActions={null} watchers={[]} onWatchersTap={noop} onShare={noop} />
          <ShareMatchSheet share={share} onClose={noop}
            role={s === 'share-match-viewer' ? 'viewer' : s === 'share-match-spectator' ? 'spectator' : 'player'}
            air={s === 'share-match-air' ? { on: true, set: noop, busy: false, listeners: 3 } : undefined} />
        </>
      );
    }
    const voiced = s === 'shared-watch-voice';
    return (
      <SharedTableView board={board} status={s === 'shared-reconnecting' ? 'reconnecting' : 'live'} endsAt={Date.now() + 102_000}
        watchers={['Nadia', '3 con enlace']} watcherCount={4} unread={1} onWatchersTap={noop} onLeave={noop}
        speaking={voiced ? new Set<Seat>([2]) : undefined} listen={voiced ? <ListenButton voice={fakeVoice({ status: 'on' })} /> : undefined}
        onShare={noop} />
    );
  }
  if (s === 'watch' || s === 'watch-sponsor' || s === 'watch-sponsor-white' || s === 'watch-sponsor-light' || s === 'watched') {
    // watch: I'm watching Robert (seat 2). watched: I'm playing and two friends are watching.
    let g = newGame(() => 0.37, publicRules('2v2'));
    for (let i = 0; i < 14 && !g.handResult; i++) g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, () => 0.5));
    const view = { ...publicState(g), turn: 2 as Seat };
    return s === 'watch' || s === 'watch-sponsor' || s === 'watch-sponsor-white' || s === 'watch-sponsor-light' ? (
      <TableView view={view} myHand={[]} mySeat={2} names={['Wilfri', 'Yokasta', 'Robert', 'Kirsy']} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} endActions={null} turnDeadline={Date.now() + 9000} watchers={['Papo', 'Wilfri']} onWatchersTap={noop} watchersUnread={2} onShare={noop}
        notice="👁 Papo: ¡Esa capicúa viene!"
        sponsor={s === 'watch-sponsor' || s === 'watch-sponsor-white' ? { ...FAKE_SPONSOR, style: s === 'watch-sponsor-white' ? 'white' : 'color' }
          : s === 'watch-sponsor-light' ? { ...FAKE_SPONSOR, name: 'OsoFix', url: FAKE_LIGHT_LOGO } : undefined}
        onSponsorTap={s.startsWith('watch-sponsor') ? noop : undefined}
        watching={{ name: 'Robert', onLeave: noop, tools: <><ListenButton voice={fakeVoice({ status: 'on' })} /><button className="btn ghost watch-msg"><ChatCircleDotsIcon size={20} weight="fill" />Mensaje<i className="watchers-dot" /></button></> }} />
    ) : (
      <TableView view={view} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']} onPlay={noop} onNextHand={noop} onExit={noop}
        chat={{}} onChat={noop} endActions={null} watchers={['Papo', 'Chelo']} onWatchersTap={noop} watchersUnread={1} />
    );
  }
  if (s === 'spectators' || s === 'spectators-watcher' || s === 'spectators-air') {
    // The 👁 panel: a player's view (switches, who's listening) or a spectator's (can write).
    const watchers = [{ id: 'u1', name: 'Papo' }, { id: 'u2', name: 'Chelo' }, { id: 'me', name: 'Wilfri' }];
    const msgs = [
      { id: 1, user_id: 'u1', name: 'Papo', body: '¡Qué tranque tan bueno!', created_at: '' },
      { id: 2, user_id: 'u2', name: 'Chelo', body: 'Robert está en llamas hoy 🔥', created_at: '' },
      { id: 3, user_id: 'me', name: 'Wilfri', body: 'Dale que ya casi', created_at: '' },
    ];
    const air = s === 'spectators-air' ? { on: true, set: noop, busy: false, listeners: 0 } : undefined;
    return s === 'spectators' || s === 'spectators-air'
      ? <SpectatorsSheet watchers={watchers.slice(0, 2)} uid="me" listeners={new Set(['u1'])} messages={msgs.slice(0, 2)} onClose={noop}
          player={{ hear: true, onHear: noop, showMessages: true, onShowMessages: noop, air }} />
      : <SpectatorsSheet watchers={watchers} uid="me" messages={msgs} onSend={async () => {}} onClose={noop} />;
  }
  if (s === 'one-move') {
    // My turn with exactly one legal tile; the server never answers (onPlay only counts), so a
    // tap followed by autoplay must still send just one move.
    let g = newGame(Math.random, publicRules('1v1'));
    for (let i = 0; i < 60; i++) {
      if (g.handResult) g = newGame(Math.random, publicRules('1v1'));
      const moves = legalMoves(g, g.turn);
      if (g.turn === 0 && moves.length === 1 && g.line.length > 0) break;
      g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn));
    }
    const w = window as unknown as { __plays: number };
    w.__plays = 0;
    return (
      <TableView view={publicState(g)} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta']}
        onPlay={() => { w.__plays++; }} onNextHand={noop} onExit={noop} chat={{}} onChat={noop} endActions={null} />
    );
  }
  if (s === 'notice') {
    let g = newGame(Math.random, publicRules('2v2'));
    for (let i = 0; i < 6 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    return (
      <TableView view={{ ...publicState(g), turn: 1 }} myHand={g.hands[0]} mySeat={0} names={['', 'Yokasta', 'Robert', 'Kirsy']}
        onPlay={noop} onNextHand={noop} onExit={noop} chat={{}} onChat={noop} endActions={null} notice="No es tu turno." />
    );
  }
  if (s.startsWith('mesa')) {
    // El patio's «Tu mesa» with friends on (free chairs invite): mesa | mesa-llena (guest at a full table, voice on)
    // | mesa-1v1 | mesa-ffa | mesa-apuesta (people only) | mesa-largo (12-letter names).
    const long = s.includes('largo');
    const names = long ? ['Maximiliano9', 'Hermenegildo', 'Fiordaliza12', 'Altagracia77'] : ['Wilfri', 'Robert', 'Yokasta', 'Kirsy'];
    const who = (i: number, level: number, over: Partial<SeatRow> = {}) => seat(i, names[i], level, i === 0 ? { user_id: 'me', ...over } : over);
    const mode: Mode = s.includes('1v1') ? '1v1' : s.includes('ffa') ? 'ffa' : '2v2';
    const full = s.includes('llena') || long;
    const stake = s.includes('apuesta') ? 500 : 0;
    const r = data({
      room: room({ kind: 'custom', phase: 'lobby', phase_ends_at: null, host: full ? 'u-' + names[1] : 'me', stake, turn_seconds: 25, mode,
        rules: { mode, target: 100, capicuaBonus: 25, paseCorridoBonus: 25 } }),
      seats: full ? [who(0, 4), who(1, 6, { ready: true }), who(2, 13, { ready: true }), who(3, 2)]
        : mode === '1v1' ? [who(0, 4)]
        : mode === 'ffa' ? [who(0, 4), who(2, 13, { ready: true })]
        : [who(0, 4), who(1, 6, { ready: true })],
    });
    const voice = full ? fakeVoice({ status: 'on', micOn: true, mutedPeers: new Set(['u-' + names[2]]), speaking: new Set(['u-' + names[1]]) }) : null;
    return (
      <SocialContext.Provider value={fakeSocial({})}>
        <Pregame r={r} uid="me" profile={profile} voice={voice} voiceControl={voice ? <VoiceButton voice={voice} me="me" /> : undefined} onLeave={noop} />
      </SocialContext.Provider>
    );
  }
  if (s === 'custom') {
    const r = data({
      room: room({ kind: 'custom', phase: 'lobby', phase_ends_at: null, host: 'me', stake: 750, turn_seconds: 25,
        rules: { mode: '2v2', target: 200, capicuaBonus: 25, paseCorridoBonus: 0 } }),
      // Two invited rivals, one per team: the two empty partner seats become bots at the start.
      seats: [seat(0, 'Wilfri', 4, { ready: true }), seat(1, 'Robert', 6, { ready: true })],
    });
    return <Pregame r={r} uid="me" profile={profile} voice={null} onLeave={noop} />;
  }
  if (s === 'fx' || s === 'fx-win' || s === 'fx-lose') return <FxDemo end={s === 'fx' ? null : s === 'fx-win' ? 'win' : 'lose'} />;
  if (s === 'fx-salida') return <SalidaDemo />;
  // The winning slam: slam | slam-capicua (hold my last ficha, let go) · slam-auto | slam-auto-capicua (by itself, full).
  if (s.startsWith('slam')) return <SlamDemo capicua={s.endsWith('capicua')} auto={s.includes('auto')} />;
  if (s === 'report') {
    const who = { id: 'u-Robert', display_name: 'Robert', xp: 1_100, games: 88, wins: 41, capicuas: 12, pollonas: 1, biggest_pot: 3_000, tournaments_won: 0, avatar_url: null };
    return (
      <ProfileCard stats={who} onClose={noop} actions={(
        <>
          <button className="btn ghost wide">{strings('es').fair.mute}</button>
          <ReportButton userId={who.id} gameId="g1" name={who.display_name} />
        </>
      )} />
    );
  }
  if (s === 'fair-alerts' || s === 'fair-back') {
    let g = newGame(Math.random, publicRules('2v2'));
    for (let i = 0; i < 9 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    const alert = (user: string, seatNo: number, kind: TableAlert['kind'], seconds: number | null = null): TableAlert =>
      ({ id: seatNo + 10, user_id: user, seat: seatNo, kind, seconds, at: Date.now() });
    const left = alert('u-Yokasta', 1, 'left');
    const r = data({
      room: room({ phase: 'playing', current_game: 'g1' }),
      seats: [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 13), seat(2, 'Robert', 6), seat(3, 'Kirsy', 5)],
      online: new Set(['me', 'u-Yokasta', 'u-Robert', 'u-Kirsy']),
      game: { id: 'g1', public_state: publicState(g), version: 3, stake: 1000, pot: 4000, turn_ms: 15000, auto_delay_ms: 15000, settled: false },
      hand: g.hands[0],
      receivedAt: Date.now() - 4000,
      alerts: { 'u-Yokasta': left },
      lastAlert: s === 'fair-back' ? alert('me', 0, 'back', 12) : alert('u-Robert', 2, 'screenshot'),
    });
    return <OnlineTable r={r} uid="me" voice={null} onLeave={noop} onPlayAnother={noop} />;
  }
  if (s === 'table' || s === 'away' || s === 'table-mic' || s === 'table-muted' || s === 'table-air' || s === 'racha' || s === 'racha-ellos' || s.startsWith('chat')) {
    // chat | chat-mio | chat-rivales (+ -1v1 | -ffa): phrase bubbles that stay up, to check where each seat's bubble lands.
    const talk = s.startsWith('chat');
    const tMode = s.includes('1v1') ? '1v1' as const : s.includes('ffa') ? 'ffa' as const : '2v2' as const;
    const later = Date.now() + 3_600_000;
    const said: ChatBubbles = !talk ? {} : {
      ...(s.includes('rivales') ? {} : { 0: { id: 'dale' as const, at: later } }),
      ...(s.includes('mio') ? {} : tMode === '1v1' ? { 1: { id: 'dale' as const, at: later } }
        : { 1: { id: 'dale' as const, at: later }, 2: { id: 'tranque' as const, at: later }, 3: { id: 'dale' as const, at: later } }),
    };
    let g = newGame(talk ? () => 0.37 : Math.random, publicRules(tMode));
    for (let i = 0; i < 11 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn));
    // racha | racha-ellos: the last three fichas came from one side, so the 🔥 streak chip shows on the score bar.
    const streak: Seat[] | null = s === 'racha' ? [0, 2] : s === 'racha-ellos' ? [1, 3] : null;
    let pub = publicState(g);
    if (streak) {
      const last = pub.events.map((e, i) => (e.kind === 'play' ? i : -1)).filter((i) => i >= 0).slice(-3);
      pub = { ...pub, events: pub.events.map((e, i) => (e.kind === 'play' && last.includes(i) ? { ...e, seat: streak[last.indexOf(i) % 2] } : e)) };
    }
    const r = data({
      room: room({ phase: 'playing', current_game: 'g1', mode: tMode, rules: publicRules(tMode) }),
      seats: [seat(0, 'Wilfri', 4, { away: s === 'away' }), seat(1, 'Yokasta', 13), seat(2, 'Robert', 6, { away: s === 'away' }), seat(3, 'Kirsy', 5)].slice(0, tMode === '1v1' ? 2 : 4),
      chat: said,
      online: new Set(['me', 'u-Yokasta', 'u-Kirsy']),
      game: { id: 'g1', public_state: pub, version: 3, stake: 1000, pot: 3000, turn_ms: 15000, auto_delay_ms: 15000, settled: false },
      hand: g.hands[0],
      receivedAt: Date.now() - 7000,
    });
    const mic = s === 'table-mic' || s === 'table-muted' || s === 'table-air'
      ? <VoiceButton voice={fakeVoice({ status: 'on', micOn: s !== 'table-muted' })} me="me" air={s === 'table-air' ? 2 : null} /> : undefined;
    return <OnlineTable r={r} uid="me" voice={null} voiceControl={mic} onLeave={noop} onForfeit={noop} onPlayAnother={noop} />;
  }
  // default: countdown lobby, 2v2 public
  const r = data({
    seats: [seat(0, 'Wilfri', 4), seat(1, 'Yokasta', 6), seat(2, 'Robert', 5), seat(3, 'Chelo', 5, { is_bot: true, user_id: null })],
  });
  return <Pregame r={r} uid="me" profile={profile} voice={null} onLeave={noop} />;
}

import { ChestArt } from '../ui/Chests';
const ChestArtPreview = () => <ChestArt kind="silver" className="bounce-in" />;

/**
 * Layout check for the table screen, run from the browser console / automation:
 * nothing may cover the domino chain or step into the board area, and nothing may scroll sideways.
 */
(window as unknown as { __tableCheck: () => unknown }).__tableCheck = () => {
  const R = (e: Element) => e.getBoundingClientRect();
  const hit = (a: DOMRect, b: { left: number; right: number; top: number; bottom: number }) =>
    a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const board = R(document.querySelector('.board-wrap')!);
  const tiles = [...document.querySelectorAll('.board .placed')].map(R);
  const chain = tiles.length
    ? { left: Math.min(...tiles.map((t) => t.left)), top: Math.min(...tiles.map((t) => t.top)), right: Math.max(...tiles.map((t) => t.right)), bottom: Math.max(...tiles.map((t) => t.bottom)) }
    : null;
  const others: [string, DOMRect][] = [
    ...[...document.querySelectorAll('.seat')].map((e) => [`seat-${e.className.match(/seat-(top|left|right)/)?.[1]}`, R(e)] as [string, DOMRect]),
    ['self-seat', R(document.querySelector('.self-seat')!)],
    ...[...document.querySelectorAll('.bubble, .self-bubble, .turn-arrow, .toast')].map((e) => [e.classList[0], R(e)] as [string, DOMRect]),
  ];
  const screen = document.querySelector('.table-screen')!;
  const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
  const offX = (e: Element) => { const r = R(e); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); };
  const felt = R(document.querySelector('.felt')!);
  const hand = all('.hand-tile').map(R);
  return {
    size: `${innerWidth}x${innerHeight}`,
    focus: !!document.querySelector('.table-focus'),
    sideScroll: document.documentElement.scrollWidth > innerWidth || screen.scrollWidth > screen.clientWidth,
    vScroll: screen.scrollHeight > screen.clientHeight + 2,
    board: `${Math.round(board.width)}x${Math.round(board.height)}`,
    tilePx: tiles.length ? Math.round(Math.min(...tiles.map((t) => Math.min(t.width, t.height)))) : null,
    chainInsideBoard: !chain || (chain.left >= board.left - 1 && chain.right <= board.right + 1 && chain.top >= board.top - 1 && chain.bottom <= board.bottom + 1),
    coversChain: others.filter(([, r]) => chain && hit(r, chain)).map(([n]) => n),
    inBoardArea: others.filter(([, r]) => hit(r, board)).map(([n]) => n),
    arrowBeside: [...document.querySelectorAll('.turn-arrow')].map((a) => a.closest('.seat, .self-seat')?.className.match(/seat-(top|left|right)|self-seat/)?.[0]),
    // Board-end targets: A = playable (with its size and label), d = just the end's number.
    ends: all('.board-end').map((e) => `${e.classList.contains('available') ? 'A' : 'd'}${Math.round(R(e).width)}[${e.textContent!.trim().replace(/\s+/g, ' ')}]`),
    endsCovered: all('.board-end').filter((e) => others.some(([, r]) => hit(r, R(e)))).length,
    hand: hand.length ? `${hand.length} tiles, min ${Math.round(Math.min(...hand.map((r) => Math.min(r.width, r.height))))}px` : 'none',
    handOffscreen: all('.hand-tile').filter(offX).length,
    clipped: all('.seat-name, .score > span, .target, .table-instruction, .table-header button, .power-row, .charges')
      .filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.classList[0] ?? e.tagName}:${e.textContent!.trim().slice(0, 14)}`),
    seatsOutsideFelt: all('.seat, .self-seat').filter((e) => { const r = R(e); return r.top < felt.top - 1 || r.bottom > felt.bottom + 1 || r.left < felt.left - 1 || r.right > felt.right + 1; })
      .map((e) => e.className.match(/seat-(top|left|right)|self-seat/)?.[0]),
    offscreen: all('.table-header *, .my-area *').filter(offX).map((e) => e.classList[0] ?? e.tagName).slice(0, 4),
  };
};

function App() {
  // &lang=en shows any scenario in English.
  const [lang, setLang] = useState<Lang>(() => (new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es'));
  const s = new URLSearchParams(location.search).get('s') ?? 'countdown';
  return (
    <LangContext.Provider value={{ lang, t: strings(lang), setLang }}>
      <Screen s={s} />
    </LangContext.Provider>
  );
}

const root = createRoot(document.getElementById('root')!);
root.render(<StrictMode><App /></StrictMode>);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());

/**
 * Layout check for the bar under the hand (voice | status | ⚡ | chat): nothing overlaps or
 * is cut off, the page doesn't scroll, and how far the status sits from the screen's center.
 */
(window as unknown as { __barCheck: () => string }).__barCheck = () => {
  const area = document.querySelector('.my-area')!;
  const st = area.querySelector(':scope > .table-instruction') as HTMLElement;
  const items = [st, ...area.querySelectorAll<HTMLElement>('.table-tools > *')];
  const R = (e: Element) => e.getBoundingClientRect();
  const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const bad: string[] = [];
  const cls = (e: Element) => e.className.split(' ')[0];
  items.forEach((a, i) => items.slice(i + 1).forEach((b) => { if (hit(R(a), R(b))) bad.push(`overlap ${cls(a)}/${cls(b)}`); }));
  items.forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) bad.push(`clipped ${cls(e)}`); });
  if (document.documentElement.scrollWidth > innerWidth) bad.push('sideScroll');
  const screen = document.querySelector('.table-screen');
  if (screen && screen.scrollHeight > screen.clientHeight + 2) bad.push('vScroll');
  const s = R(st);
  return `${innerWidth}x${innerHeight} ${location.search.slice(3)}: ${bad.join(', ') || 'ok'} · off ${Math.round((s.left + s.right) / 2 - innerWidth / 2)} · '${st.innerText.replace(/\n/g, ' / ').slice(0, 28)}'`;
};

/**
 * Symmetry check for the table: the scoreboard's sides, the opponents' strip (each seat's
 * center as a share of the felt's width — 1/6, 1/2, 5/6 when even), and whether avatars,
 * names and tile rows line up across seats. Also how far the strip sits inside the felt's line.
 */
(window as unknown as { __symCheck: () => unknown }).__symCheck = () => {
  const R = (e: Element | null) => (e ? e.getBoundingClientRect() : null);
  const felt = R(document.querySelector('.felt'))!;
  const scores = R(document.querySelector('.table-header .scores'));
  const sides = [...document.querySelectorAll('.table-header .scores > .score')].map((e) => Math.round(R(e)!.width));
  const target = R(document.querySelector('.table-header .scores > .target'));
  const seats = [...document.querySelectorAll('.seat')].map((s) => {
    const r = R(s)!;
    const av = R(s.querySelector('.avatar'))!;
    const nm = R(s.querySelector('.seat-name'))!;
    const tiles = R(s.querySelector('.seat-tiles'));
    return {
      pos: s.className.match(/seat-(top|left|right)/)?.[1],
      center: +(((av.left + av.right) / 2 - felt.left) / felt.width).toFixed(3),
      boxW: Math.round(r.width), avatarTop: Math.round(av.top - felt.top), nameTop: Math.round(nm.top - felt.top),
      tilesTop: tiles ? Math.round(tiles.top - felt.top) : null, bottom: Math.round(r.bottom - felt.top),
    };
  });
  return {
    size: `${innerWidth}x${innerHeight}`,
    scoreSides: sides, targetOff: target && scores ? Math.round((target.left + target.right) / 2 - (scores.left + scores.right) / 2) : null,
    scoresOff: scores ? Math.round((scores.left + scores.right) / 2 - innerWidth / 2) : null,
    seats,
  };
};
