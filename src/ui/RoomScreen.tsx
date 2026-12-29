import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { seatsOf, sideOf, type Mode, type Move, type Ruleset, type Seat } from '../../supabase/functions/_shared/domino.ts';
import {
  botsAllowed, customBotsAllowed, customMinHumans, earnsRewards, levelFromXp, rivalBonus, SIDE_BET_KINDS, sideBetLimit, sideBetMultiplier, voiceRoomFor, type SideBetKind,
} from '../../supabase/functions/_shared/table.ts';
import { tagsHousePlayers } from '../../supabase/functions/_shared/house.ts';
import { useI18n } from '../i18n';
import { OUT_OF_APP_MS, useFairPlay, type TableAlert } from '../lib/fairPlay';
import { forgetTable, rememberTable } from '../lib/lastTable';
import { api, ApiError, supabase, type Profile } from '../lib/supabase';
import { usePlayerStats, useRoom, type PlayerStats, type RoomData, type SeatRow } from '../lib/useRoom';
import { useSocial } from '../lib/social';
import { leaveTable } from '../lib/seating';
import { allWatchers, useLinkWatchers, useSpectatorChat, useWatcherList } from '../lib/watch';
import { ShareMatchSheet, type AirControl } from './ShareMatchSheet';
import { setVoiceOnAir, type LinkWatchers } from '../lib/shareMatch';
import { useShareLink } from '../lib/useShareLink';
import { SpectatorsSheet, useShowSpectatorMessages, useSpectatorToast, useUnread } from './Spectators';
import { openSponsor, useSponsor } from '../lib/sponsor';
import { useVoice, type Voice } from '../lib/useVoice';
import { COOLDOWN_MS, type PhraseId } from '../quickchat';
import type { ChestKind } from '../../supabase/functions/_shared/table.ts';
import { ChestArt } from './Chests';
import { Avatar, ChipBalance, LevelBadge, useErrorText } from './common';
import { InvitedStrip, InviteFriendsSheet } from './Friends';
import { PushNudge } from './PushNudge';
import { ShareResultButton } from './ShareResult';
import { HouseCard, ProfileCard } from './ProfileCard';
import { ReportButton } from './Report';
import { FinalTrophy } from './Trophies';
import { useTournamentMatch } from '../lib/useTournament';
import { TableView } from './TableView';
import { VoiceButton } from './VoiceButton';
import { SpectatorChatPreview } from './SpectatorChat';
import { ArrowLeftIcon, CheckIcon, CopyIcon, ShareNetworkIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { PATIO } from '../lib/skin';
import { Chair, PatioGround, Prop, type ChairColor } from './patio';

const SIDE_COLORS = ['var(--us)', '#6fb7ff', 'var(--them)', '#c79bff'];
/** Games whose "fair play" reminder this device already showed. */
const fairReminded = new Set<string>();

export function RoomScreen({ roomId, uid, profile, onLeave, onPlaying, onBrokeUp, onRequeue, onTournament }: {
  roomId: string; uid: string; profile: Profile;
  /** Back to the main screen; `notice` is shown there (e.g. the leave didn't reach the server). */
  onLeave: (notice?: string) => void;
  /** Tells the app whether a game is being played right now (friends see "at a table" only then). */
  onPlaying?: (playing: boolean) => void;
  onBrokeUp: () => void; onRequeue: (stake: number, mode: Mode, ruleset?: Ruleset) => void; onTournament: (id: string) => void;
}) {
  const { t } = useI18n();
  const r = useRoom(roomId, uid);
  const me = r.seats.find((s) => s.user_id === uid);
  const phase = r.room?.phase;
  useEffect(() => {
    onPlaying?.(phase === 'playing' || phase === 'countdown');
    return () => onPlaying?.(false);
  }, [phase, onPlaying]);
  const myVoiceRoom = r.room && me ? voiceRoomFor(r.room.kind, r.room.mode, r.room.code, me.seat) : null;
  const voiceOk = myVoiceRoom !== null;
  // Spectators hear me unless I turn it off (saved on my profile; my own app enforces it in the call).
  const [spectatorsHear, setHearState] = useState(profile.spectators_hear ?? true);
  const setSpectatorsHear = (v: boolean) => {
    setHearState(v);
    supabase.rpc('set_spectators_hear', { p_on: v }).then(({ error }) => { if (error) setHearState(!v); });
  };
  const airRoom = r.room?.kind === 'custom';
  const voice = useVoice(voiceOk ? roomId : null, { spectatorsHear, airRoom });

  // People watching by link (a player shared the match), and "Mi voz al aire": at a private
  // table they hear me only if I turn it on — my own app lets in only those the server lists.
  const sharing = r.room?.phase === 'playing' || r.room?.phase === 'finished';
  const linkWatchers = useLinkWatchers(roomId, sharing, airRoom ? 10_000 : 20_000);
  const [airPending, setAirPending] = useState<boolean | null>(null);
  const onAir = airRoom && sharing && !!me && (airPending ?? (linkWatchers.on_air ?? []).includes(me.seat));
  const setOnAir = async (v: boolean) => {
    setAirPending(v);
    try {
      await setVoiceOnAir(roomId, v);
      await linkWatchers.reload();
    } catch { /* it stays as the server has it */ }
    setAirPending(null);
  };
  const airIds = onAir ? (linkWatchers.air ?? []).join(',') : '';
  const { setAirAccess } = voice;
  const reloadLink = linkWatchers.reload;
  useEffect(() => {
    setAirAccess({ on: onAir, listeners: airIds ? airIds.split(',') : [], refresh: () => { void reloadLink(); } });
  }, [setAirAccess, onAir, airIds, reloadLink]);
  const air: AirControl | undefined = airRoom && voiceOk && voice.status !== 'unavailable'
    ? { on: onAir, set: setOnAir, busy: airPending !== null, listeners: voice.airListeners } : undefined;

  // Let the table know I'm on voice, so their "Voz" button lights up.
  const { setVoicePresence } = r;
  useEffect(() => setVoicePresence(voice.status === 'on'), [voice.status, setVoicePresence]);
  /** Others at the table on voice that I'd actually hear (public 2v2 voice is teammates only). */
  const othersOnVoice = r.room ? r.seats.filter((s) => s.user_id && s.user_id !== uid && r.inVoice.has(s.user_id)
    && voiceRoomFor(r.room!.kind, r.room!.mode, r.room!.code, s.seat) === myVoiceRoom).length : 0;
  const voiceControl = voiceOk ? <VoiceButton voice={voice} me={uid} others={othersOnVoice} air={onAir ? voice.airListeners : null} /> : null;

  // Remember this table so a refresh or a reopened tab comes straight back here.
  useEffect(() => rememberTable(roomId), [roomId]);

  // The table broke up (someone declined) or was closed. A tournament table closes on a no-show: back to the bracket.
  const tournamentId = r.room?.tournament_id ?? null;
  useEffect(() => {
    if (!r.gone) return;
    forgetTable();
    if (tournamentId) onTournament(tournamentId);
    else onBrokeUp();
  }, [r.gone, onBrokeUp, onTournament, tournamentId]);

  // Lobby deadlines (countdown / ready check): whoever's here nudges the server when time's up.
  const endsAt = r.room?.phase_ends_at ? new Date(r.room.phase_ends_at).getTime() : null;
  const [nudge, setNudge] = useState(0);
  useEffect(() => {
    if (!endsAt || !r.room || !['ready', 'countdown'].includes(r.room.phase)) return;
    const id = setTimeout(() => {
      api<{ phase: string }>('tick_room', { roomId }).then((x) => {
        if (x.phase === r.room!.phase) setTimeout(() => setNudge((n) => n + 1), 1500); // clock skew: try again
      }).catch(() => {});
    }, Math.max(0, endsAt - Date.now() + 250));
    return () => clearTimeout(id);
  }, [endsAt, r.room, roomId, nudge]);

  // The host sent me home from the lobby: my chair is gone while the table lives on.
  // (Only when I'd been sitting in that lobby for a moment — a rematch that drops players who
  // had walked out also empties chairs, and those players may simply sit down again.)
  const leaving = useRef(false);
  const satSince = useRef(0);
  const seatedNow = !!me;
  useEffect(() => {
    if (phase !== 'lobby') { satSince.current = 0; return; }
    if (seatedNow) { if (!satSince.current) satSince.current = Date.now(); return; }
    if (!satSince.current || leaving.current || Date.now() - satSince.current < 1500) return;
    satSince.current = 0;
    forgetTable();
    onLeave(t.myTable.removed);
  }, [seatedNow, phase, onLeave, t]);

  if (!r.room) return <div className="screen center"><p>…</p></div>;

  // Leaving has to reach the server: if it doesn't, the main screen says so and keeps the
  // table's card up (with «Salir de la mesa») instead of pretending I left.
  const leave = async () => {
    if (leaving.current) return;
    leaving.current = true;
    voice.leave();
    // Mid-game this only hands the chair to the server; the game stays yours to come back to.
    const midGame = r.room?.phase === 'playing';
    const ok = await leaveTable(roomId);
    if (!midGame) forgetTable();
    onLeave(ok ? undefined : t.myTable.leaveFailed);
  };
  // Give the game up for good: a bot finishes it, and I'm free to sit at another table.
  const forfeit = async () => {
    if (leaving.current) return;
    leaving.current = true;
    voice.leave();
    const ok = await leaveTable(roomId, true);
    forgetTable();
    onLeave(ok ? undefined : t.myTable.leaveFailed);
  };

  if (r.room.phase === 'playing' || (r.room.phase === 'finished' && r.game)) {
    if (!r.game) return <div className="screen center"><p>…</p></div>;
    return (
      <OnlineTable
        r={r} uid={uid} voice={voiceOk ? voice : null} voiceControl={voiceControl} onLeave={leave} onForfeit={forfeit}
        hear={{ on: spectatorsHear, set: setSpectatorsHear }} link={linkWatchers} air={air}
        onTournament={tournamentId ? () => { voice.leave(); forgetTable(); onTournament(tournamentId); } : undefined}
        onPlayAnother={async () => {
          leaving.current = true;
          voice.leave();
          forgetTable();
          await leaveTable(roomId);
          onRequeue(r.room!.stake, r.room!.mode, r.room!.rules.ruleset === 'arcade' ? 'arcade' : 'traditional');
        }}
      />
    );
  }
  return <Pregame r={r} uid={uid} profile={profile} voice={voiceOk ? voice : null} voiceControl={voiceControl} onLeave={leave} />;
}

/** When `key` first showed up (the first `at` seen for it); later updates under the same key keep it. */
function useFirstSeenAt(key: string | null, at: number) {
  const [first, setFirst] = useState({ key, at });
  if (first.key !== key) {
    setFirst({ key, at });
    return at;
  }
  return first.at;
}

// ---------- pre-game lobby ----------

function useSecondsLeft(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000)) : null;
}

export function Pregame({ r, uid, profile, voice, voiceControl, onLeave }: {
  r: RoomData; uid: string; profile: Profile; voice: Voice | null; voiceControl?: ReactNode; onLeave: () => void;
}) {
  const { t } = useI18n();
  const errText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [card, setCard] = useState<string | null>(null);
  const [house, setHouse] = useState<SeatRow | null>(null);
  const [inviting, setInviting] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const social = useSocial();
  const room = r.room!;
  const mode = room.mode;
  const me = r.seats.find((s) => s.user_id === uid);
  const isHost = room.host === uid;
  const humanIds = r.seats.filter((s) => s.user_id && !s.is_bot).map((s) => s.user_id!);
  /** The host can send someone home while the table is still waiting. */
  const canKick = isHost && room.kind === 'custom' && room.phase === 'lobby';
  const stats = usePlayerStats(humanIds);
  const secs = useSecondsLeft(room.phase_ends_at);

  const run = (fn: () => Promise<unknown>) => {
    setError(null);
    fn().catch((e) => setError(errText(e)));
  };
  const inviteUrl = `${location.origin}${location.pathname}?sala=${room.code}`;
  const wa = `https://wa.me/?text=${encodeURIComponent(`${t.inviteText} ${room.code} 👉 ${inviteUrl}`)}`;

  const humansSeated = r.seats.filter((s) => s.user_id && !s.is_bot);
  const everyoneReady = humansSeated.every((s) => s.ready || s.user_id === room.host);
  const requiredHumans = room.kind === 'custom' ? customMinHumans(mode, room.stake) : 1;
  const opposingHumans = new Set(humansSeated.map((s) => sideOf(mode, s.seat))).size >= 2;
  const enoughPeople = humansSeated.length >= requiredHumans
    && (room.kind !== 'custom' || room.stake === 0 || mode !== '2v2' || opposingHumans);
  const withBots = room.kind === 'custom' ? customBotsAllowed(mode, room.stake) : botsAllowed(mode, room.stake);
  const tagged = tagsHousePlayers(room.stake);
  const seatNote = room.kind === 'custom' && mode === '2v2' && room.stake > 0
    ? t.botPartners
    : !withBots ? t.peopleOnly : room.stake > 0 ? t.ffaMinTwo : t.houseFill;

  // Teams (2v2 private tables, before the game): anyone hops to a free chair on the
  // other team; the host can swap any two chairs or shuffle.
  const teamTools = room.kind === 'custom' && room.phase === 'lobby' && mode === '2v2';
  const layout = () => seatsOf(mode).map((s) => r.seats.find((x) => x.seat === s)?.user_id ?? null);
  const freeOnOtherTeam = me ? seatsOf(mode).find((s) => s % 2 !== me.seat % 2 && !r.seats.some((x) => x.seat === s)) : undefined;
  const saveLayout = (next: (string | null)[]) => run(async () => {
    const { error: e } = await supabase.rpc('set_seats', { p_room: room.id, p_users: next });
    if (e) throw new ApiError(['host_only', 'game_in_progress', 'bad_seat', 'room_not_found'].includes(e.message) ? e.message : 'server_error');
  });
  const pickSeat = (seat: number) => {
    if (picked === null) return setPicked(seat);
    setPicked(null);
    if (picked === seat) return;
    const next = layout();
    [next[picked], next[seat]] = [next[seat], next[picked]];
    if (next.some((id, i) => id !== layout()[i])) saveLayout(next);
  };
  const shuffleTeams = () => {
    const now = layout();
    let next = now;
    for (let i = 0; i < 20 && teamsKey(next) === teamsKey(now); i++) next = shuffled(now);
    saveLayout(next);
  };
  const leave = () => { if (room.phase === 'lobby' || confirm(t.exitConfirm)) onLeave(); };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ }
  };
  const Seats = PATIO ? PatioSeats : PlayerList;
  const customLobby = room.kind === 'custom' && room.phase === 'lobby';
  /** The private table's main button: the host starts, everyone else marks ready. */
  const startBar = (
    <div className="lobby-actions">
      {voiceControl}
      {isHost ? (
        <button className="btn primary wide" disabled={!everyoneReady || !enoughPeople} onClick={() => run(() => api('start', { roomId: room.id }))}>{t.start}</button>
      ) : (
        <button className={`btn wide ${me?.ready ? 'ghost' : 'primary'}`} onClick={() => run(() => api('ready', { roomId: room.id, ready: !me?.ready }))}>
          {me?.ready ? `✓ ${t.readyTag}` : t.notReady}
        </button>
      )}
    </div>
  );

  return (
    <div className={`screen lobby2 ${PATIO ? `p-lobby kind-${room.kind}` : ''}`}>
      {PATIO && <i className="p-deco" aria-hidden><PatioGround /><Prop kind="plant" className="p-lobby-plant" /></i>}
      <div className="hub-top">
        {PATIO
          ? <button className="icon-btn p-back" aria-label={t.leave} title={t.leave} onClick={leave}><ArrowLeftIcon weight="bold" /></button>
          : <button className="link-btn back" onClick={leave}>← {t.leave}</button>}
        <ChipBalance profile={profile} />
      </div>

      <header className={`lobby-title ${PATIO ? 'p-slate' : ''}`}>
        {PATIO && room.kind === 'custom' ? (
          // El patio: the slate says whose table it is and keeps the code where it can be read out loud.
          <div className="p-lobby-head">
            <h2>{isHost ? t.patio.yourTable : t.quick.private}</h2>
            <span className="p-lobby-code"><small>{t.tableCode}</small><b>{room.code}</b></span>
          </div>
        ) : (
          <h2>{room.kind === 'tournament' ? `🏆 ${t.tour.matchTitle}` : room.kind === 'custom' ? `${t.tableCode}: ${room.code}` : room.stake === 0 ? `🤝 ${t.friendly}` : `${t.sala} ${room.stake.toLocaleString()}`}</h2>
        )}
        <div className="rule-chips">
          {room.rules.ruleset === 'arcade' ? <>
            <span className="arcade-chip">⚡ {t.arcade.name}</span>
            <span>{t.arcade.goal}</span>
          </> : <>
            <span>{t.modes[mode].name}</span>
            <span>{t.targetLbl} {room.rules.target}</span>
            {mode === '2v2' && room.rules.tranque && room.rules.tranque !== 'lowest' && (
              <span>{t.reglasChip[room.rules.tranque === 'team' ? 'general' : 'patio']}</span>
            )}
            {room.rules.redeal5 && <span>{t.redeal5Lbl}</span>}
            {(room.rules.capicuaBonus === 30 || room.rules.paseCorridoBonus === 30) && <span>{t.bonusesLbl} +30</span>}
          </>}
          <span>{room.stake ? `🪙 ${room.stake.toLocaleString()}` : t.free}</span>
          <span>⏱ {room.turn_seconds}s</span>
          {room.rules.ruleset !== 'arcade' && room.rules.capicuaBonus === 0 && <span className="off">{t.capicuaBonusLbl}</span>}
          {room.rules.ruleset !== 'arcade' && room.rules.paseCorridoBonus === 0 && <span className="off">{t.paseBonusLbl}</span>}
          {room.rules.ruleset !== 'arcade' && mode === '2v2' && !room.rules.paseSalidaBonus && <span className="off">{t.paseSalidaLbl}</span>}
        </div>
      </header>

      {/* What happens next */}
      {room.phase === 'countdown' && (
        <div className="phase-banner countdown">
          <span>{t.startsIn}</span>
          <b>{secs ?? ''}</b>
        </div>
      )}
      {room.phase === 'ready' && (
        <div className="phase-banner ready">
          <strong>{room.kind === 'tournament' ? t.tour.yourMatchReady : t.readyCheckTitle}</strong>
          <span>{room.kind === 'tournament' ? (mode === '2v2' ? t.tour.readyRule2v2 : t.tour.readyRule) : t.readyCheckSub}</span>
          <b className="ready-secs">{secs}s</b>
          {me && !me.ready ? (
            <div className="ready-actions">
              <button className="btn primary" onClick={() => run(() => api('ready', { roomId: room.id }))}>{t.imReady}</button>
              {room.kind === 'public' && <button className="btn ghost" onClick={() => run(() => api('decline', { roomId: room.id }))}>{t.noThanks}</button>}
            </div>
          ) : (
            <span className="fine">{t.waitingOthers}</span>
          )}
        </div>
      )}

      <Seats
        mode={mode} seats={r.seats} stats={stats} hostId={room.host} uid={uid}
        showReady={room.phase !== 'countdown'} speaking={voice?.speaking} muted={voice?.status === 'on' ? voice.mutedPeers : undefined}
        canSit={room.kind === 'custom' && room.phase === 'lobby'}
        emptyHint={!withBots ? t.waitingPerson : tagged ? t.botsFill : t.houseFill}
        onSit={(seat) => run(() => api('take_seat', { roomId: room.id, seat }))}
        onInvite={social && room.kind === 'custom' && room.phase === 'lobby' ? () => setInviting(true) : undefined}
        onCard={setCard}
        tagged={tagged}
        onHouse={setHouse}
        arrange={arranging ? { picked, onPick: pickSeat } : undefined}
      />

      {teamTools && (
        <div className="team-tools">
          {isHost ? (
            arranging ? (
              <>
                <p className="fine team-hint">{t.teams.arrangeHint}</p>
                <button className="btn ghost" onClick={shuffleTeams}>🔀 {t.teams.shuffle}</button>
                <button className="btn primary" onClick={() => { setArranging(false); setPicked(null); }}>✓ {t.teams.done}</button>
              </>
            ) : (
              <>
                <button className="btn ghost" onClick={() => setArranging(true)}>⇄ {t.teams.arrange}</button>
                <button className="btn ghost" onClick={shuffleTeams}>🔀 {t.teams.shuffle}</button>
              </>
            )
          ) : (
            <>
              <button className="btn ghost" disabled={freeOnOtherTeam === undefined}
                onClick={() => freeOnOtherTeam !== undefined && run(() => api('take_seat', { roomId: room.id, seat: freeOnOtherTeam }))}>
                ⇄ {t.teams.switch}
              </button>
              {freeOnOtherTeam === undefined && <p className="fine team-hint">{t.teams.full}</p>}
            </>
          )}
        </div>
      )}

      {room.kind === 'custom' && room.phase === 'lobby' && (
        <>
          {PATIO ? (
            // El patio: the same three ways to bring people, side by side.
            <div className="p-trio p-lobby-invite">
              {social && <button className="btn p-chip" onClick={() => setInviting(true)}><UsersThreeIcon weight="fill" />{t.social.inviteFriends}</button>}
              <a className="btn p-chip wa" href={wa} target="_blank" rel="noreferrer"><ShareNetworkIcon weight="bold" />{t.invite}</a>
              <button className="btn p-chip" onClick={copyLink}>{copied ? <CheckIcon weight="bold" /> : <CopyIcon weight="bold" />}{copied ? t.copied : t.copyLink}</button>
            </div>
          ) : (
            <>
              <div className="share-row">
                <a className="btn wa" href={wa} target="_blank" rel="noreferrer">{t.invite}</a>
                <button className="btn ghost" onClick={copyLink}>{copied ? t.copied : t.copyLink}</button>
              </div>
              {social && <button className="btn primary wide invite-friends-btn" onClick={() => setInviting(true)}>👥 {t.social.inviteFriends}</button>}
            </>
          )}
          {/* Who I invited and what each of them answered (nothing while I haven't invited anyone). */}
          {social && <InvitedStrip roomId={room.id} seated={humanIds} linkHref={wa} />}
          {/* Their answer comes by notification: the moment to offer turning them on. */}
          {social && room.kind === 'custom' && <PushNudge uid={uid} where="lobby" why={t.push.nudgeInvite} />}
          {!PATIO && startBar}
          {/* El patio already says on the felt that bots take the empty chairs. */}
          {!(PATIO && seatNote === t.houseFill) && <p className={`fine ${withBots ? '' : 'people-only'}`}>{seatNote}</p>}
        </>
      )}
      {room.kind === 'public' && voice && (
        <div className="lobby-actions">{voiceControl}<span className="fine grow">{t.teamVoice}</span></div>
      )}
      {room.kind === 'tournament' && voice && <div className="lobby-actions">{voiceControl}</div>}

      {room.kind === 'tournament' ? null
        : room.kind === 'public' && room.stake === 0 ? <p className="fine">{t.friendlyNote}</p>
        : <SideBets r={r} mode={mode} profile={profile} onError={setError} />}
      {PATIO && customLobby ? (
        // El patio: the main button stays at the foot of the screen, with any error right above it.
        <div className="p-lobby-foot">
          {error && <p className="error">{error}</p>}
          {startBar}
        </div>
      ) : error && <p className="error">{error}</p>}
      {card && stats[card] && (
        <ProfileCard
          stats={stats[card]}
          onClose={() => setCard(null)}
          actions={card !== uid && (voice?.status === 'on' || canKick) ? (
            <>
              {voice?.status === 'on' && (
                <button className="btn ghost wide" onClick={() => voice.togglePeer(card)}>
                  {voice.mutedPeers.has(card) ? t.fair.unmute : t.fair.mute}
                </button>
              )}
              {canKick && (
                <button className="btn danger wide" onClick={() => {
                  const who = stats[card]?.display_name ?? '';
                  if (!confirm(`${t.kick.confirm} ${who}?`)) return;
                  setCard(null);
                  run(() => api('kick', { roomId: room.id, userId: card }));
                }}>{t.kick.button}</button>
              )}
            </>
          ) : undefined}
        />
      )}
      {house && <HouseCard player={house} onClose={() => setHouse(null)} />}
      {inviting && <InviteFriendsSheet target={{ roomId: room.id }} seated={humanIds} onClose={() => setInviting(false)} />}
    </div>
  );
}

/** Who partners with whom, ignoring which team is called 1 or 2. */
const teamsKey = (l: (string | null)[]) =>
  [[l[0], l[2]], [l[1], l[3]]].map((team) => team.filter(Boolean).sort().join('+')).sort().join('|');
const shuffled = <T,>(xs: T[]) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

type SeatsProps = {
  mode: Mode; seats: SeatRow[]; stats: Record<string, PlayerStats>; hostId: string | null; uid: string;
  showReady: boolean; speaking?: Set<string>; canSit: boolean; emptyHint: string; onSit: (seat: number) => void; onCard: (id: string) => void;
  /** Fichas are on the line: the house's players wear the "bot" tag. At a free table they sit like anyone else. */
  tagged: boolean;
  /** Tap a house player: their card, with the mark that says who seats them. */
  onHouse: (s: SeatRow) => void;
  /** El patio: a free chair opens the invite list (when the table can invite). */
  onInvite?: () => void;
  /** People I've muted on voice (tap their card to mute or unmute). */
  muted?: Set<string>;
  /** Host is arranging teams: every chair is tappable, two taps swap them. */
  arrange?: { picked: number | null; onPick: (seat: number) => void };
};

const SEAT_POS = ['bottom', 'right', 'top', 'left'] as const;
/** Chairs face the table: the backrest points away from it. */
const SEAT_ROT = { bottom: 180, right: 90, top: 0, left: 270 } as const;
const FFA_CHAIRS: ChairColor[] = ['blue', 'red', 'grn', 'amb'];

/**
 * El patio: the table from above. I sit at the bottom, the others where they will sit in the game
 * (my partner across, in 2 vs 2). Same taps as the list: a person opens their card, a free chair
 * invites (or seats me, from its little link), and while the host arranges, two taps swap chairs.
 */
function PatioSeats({ mode, seats, stats, hostId, uid, showReady, speaking, muted, canSit, emptyHint, onSit, onInvite, onCard, arrange, tagged, onHouse }: SeatsProps) {
  const { t } = useI18n();
  const order = seatsOf(mode);
  const n = order.length;
  const mySeat = seats.find((s) => s.user_id === uid)?.seat ?? 0;
  const mySide = sideOf(mode, mySeat as Seat);
  const anyEmpty = order.some((seat) => !seats.some((x) => x.seat === seat));
  const posOf = (seat: number) => { const k = (seat - mySeat + n) % n; return n === 2 ? (k === 0 ? 'bottom' : 'top') : SEAT_POS[k]; };
  /** The free chair across from me carries a second line («Sentarme aquí») above it: leave it room. */
  const topSits = canSit && !!onInvite && !arrange && order.some((seat) => posOf(seat) === 'top' && !seats.some((x) => x.seat === seat));
  return (
    <div className={`p-mesa mode-${mode} ${arrange ? 'arranging' : ''} ${topSits ? 'sits' : ''}`}>
      <span className="p-mesa-table p-wood"><span className="p-felt">{anyEmpty && !arrange && <small>{emptyHint}</small>}</span></span>
      {order.map((seat) => {
        const k = (seat - mySeat + n) % n;
        const pos = posOf(seat);
        const color: ChairColor = mode === 'ffa' ? FFA_CHAIRS[k] : sideOf(mode, seat) === mySide ? 'blue' : 'red';
        const pick = arrange ? `pickable ${arrange.picked === seat ? 'picked' : ''}` : '';
        const s = seats.find((x) => x.seat === seat);
        if (!s) {
          const open = canSit || !!arrange;
          const invites = !arrange && canSit && !!onInvite;
          return (
            <div key={seat} className={`p-mesa-seat ${pos} empty ${pick}`}>
              <button className="p-mesa-who" disabled={!open} aria-label={invites ? t.social.inviteFriends : t.emptySeat}
                onClick={() => (arrange ? arrange.onPick(seat) : invites ? onInvite!() : onSit(seat))}>
                <Chair color={color} rot={SEAT_ROT[pos]} empty={open}>{open && <span className="p-plus">+</span>}</Chair>
                <span className={`p-plate ${invites ? 'invite' : ''}`}>
                  <b>{invites ? `+ ${t.patio.freeChair}` : t.emptySeat}</b>
                  {canSit && !arrange && !invites && <small>{t.sitHere}</small>}
                </span>
              </button>
              {invites && <button className="p-mesa-sit" onClick={() => onSit(seat)}>{t.patio.sitHere}</button>}
            </div>
          );
        }
        const st = s.user_id ? stats[s.user_id] : undefined;
        const winRate = st && st.games ? Math.round((100 * st.wins) / st.games) : null;
        const talking = !!s.user_id && !!speaking?.has(s.user_id);
        const isReady = s.ready || (!!hostId && s.user_id === hostId);
        return (
          <div key={seat} className={`p-mesa-seat ${pos} ${s.user_id === uid ? 'me' : ''} ${talking ? 'speaking' : ''} ${pick}`}>
            <button className="p-mesa-who" disabled={!st && !arrange && !s.is_bot} onClick={() => (arrange ? arrange.onPick(seat) : st ? onCard(st.id) : s.is_bot && onHouse(s))}>
              <Chair color={color} rot={SEAT_ROT[pos]}>
                <span className="p-pers">
                  {talking && <span className="talk-ring" aria-hidden />}
                  <span className="p-av"><Avatar name={s.name} url={st ? st.avatar_url : s.avatar} /></span>
                </span>
                {showReady && (!s.is_bot || !tagged) && <span className={`ready-dot ${isReady ? 'on' : ''}`}>{isReady ? '✓' : '…'}</span>}
              </Chair>
              <span className="p-plate">
                <b>{s.name}</b>
                <small>
                  {s.user_id === uid && <i className="p-you">{t.patio.you}</i>}
                  {hostId && s.user_id === hostId && <span className="p-crown" title={t.host}>👑</span>}
                  {s.is_bot && tagged && <span className="bot-tag">{t.bot}</span>}
                  <span className="p-lvl">★ {st ? levelFromXp(st.xp) : s.level}</span>
                  {winRate !== null && <span>{winRate}%</span>}
                  {s.user_id && muted?.has(s.user_id) && <span className="muted-tag" aria-label={t.fair.unmute}>🔇</span>}
                </small>
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function PlayerList({ mode, seats, stats, hostId, uid, showReady, speaking, muted, canSit, emptyHint, onSit, onCard, arrange, tagged, onHouse }: SeatsProps) {
  const { t } = useI18n();
  // Group by side: teams in 2v2, one per player otherwise.
  const groups = mode === '2v2' ? [[0, 2], [1, 3]] : seatsOf(mode).map((s) => [s]);
  return (
    <div className={`player-list mode-${mode}`}>
      {groups.map((g, gi) => (
        <div key={gi} className="side-group" style={{ '--side-color': SIDE_COLORS[gi] } as CSSProperties}>
          {mode === '2v2' && <span className="side-label">{gi === 0 ? t.team1 : t.team2}</span>}
          {g.map((seat) => {
            const s = seats.find((x) => x.seat === seat);
            if (!s) {
              return (
                <button key={seat} className={`player-card empty ${arrange ? 'pickable' : ''} ${arrange?.picked === seat ? 'picked' : ''}`}
                  disabled={!canSit && !arrange} onClick={() => (arrange ? arrange.onPick(seat) : onSit(seat))}>
                  <span className="avatar">+</span>
                  <span className="pc-main"><b>{t.emptySeat}</b><small>{canSit ? t.sitHere : emptyHint}</small></span>
                </button>
              );
            }
            const st = s.user_id ? stats[s.user_id] : undefined;
            const winRate = st && st.games ? Math.round((100 * st.wins) / st.games) : null;
            const talking = !!s.user_id && !!speaking?.has(s.user_id);
            return (
              <button key={seat}
                className={`player-card ${s.user_id === uid ? 'me' : ''} ${talking ? 'speaking' : ''} ${arrange ? 'pickable' : ''} ${arrange?.picked === seat ? 'picked' : ''}`}
                disabled={!st && !arrange && !s.is_bot} onClick={() => (arrange ? arrange.onPick(seat) : st ? onCard(st.id) : s.is_bot && onHouse(s))}>
                <span className="avatar">
                  {talking && <span className="talk-ring" aria-hidden />}
                  <Avatar name={s.name} url={st ? st.avatar_url : s.avatar} />
                </span>
                <span className="pc-main">
                  <b>{s.name}{hostId && s.user_id === hostId && ' 👑'}{s.is_bot && tagged && <small className="bot-tag"> {t.bot}</small>}{s.user_id && muted?.has(s.user_id) && <small className="muted-tag" aria-label={t.fair.unmute}> 🔇</small>}</b>
                  {st ? <LevelBadge xp={st.xp} /> : <span className="level-badge"><b>{s.level}</b></span>}
                </span>
                <span className="pc-stats">
                  {winRate !== null && <small>{winRate}% {t.stats.winRate.toLowerCase()}</small>}
                  {st && st.capicuas > 0 && <small>{st.capicuas} cap.</small>}
                </span>
                {showReady && (!s.is_bot || !tagged) && <span className={`ready-dot ${s.ready || (hostId && s.user_id === hostId) ? 'on' : ''}`}>{s.ready || (hostId && s.user_id === hostId) ? '✓' : '…'}</span>}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function SideBets({ r, mode, profile, onError }: { r: RoomData; mode: Mode; profile: Profile; onError: (e: string | null) => void }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const room = r.room!;
  const open = r.bets.filter((b) => b.status === 'open');
  const used = open.reduce((a, b) => a + b.amount, 0);
  const limit = sideBetLimit(room.stake);
  if (!room.stake) return <p className="fine">{t.noSideBets}</p>;
  if (SIDE_BET_KINDS.every((k) => !sideBetMultiplier(room.rules, k))) return <p className="fine">{t.noSideBetsGeneral}</p>;
  const amounts = [0.1, 0.25, 0.5, 1].map((f) => Math.max(10, Math.round((room.stake * f) / 10) * 10));
  const solo = mode !== '2v2';

  const place = (kind: SideBetKind, amount: number) =>
    api('side_bet', { roomId: room.id, kind, amount }).then(() => r.reload()).catch((e) => onError(errText(e)));
  const cancel = (kind: SideBetKind) =>
    api('cancel_side_bet', { roomId: room.id, kind }).then(() => r.reload()).catch((e) => onError(errText(e)));

  return (
    <section className="card side-bets">
      <div className="card-head">
        <h3>🎲 {t.sideBets}</h3>
        <small className="fine">{t.sideBetsSub} {limit.toLocaleString()} ({used.toLocaleString()})</small>
      </div>
      {SIDE_BET_KINDS.map((kind) => {
        const mult = sideBetMultiplier(room.rules, kind);
        if (!mult) return null;
        const placed = open.find((b) => b.kind === kind);
        return (
          <div key={kind} className={`bet-row ${placed ? 'placed' : ''}`}>
            <div className="bet-label">
              <b>{solo ? t.bets[kind].solo : t.bets[kind].team}</b>
              <small>{t.pays} <strong>{mult}x</strong></small>
            </div>
            {placed ? (
              <div className="bet-placed">
                <span>{placed.amount.toLocaleString()} → <b>{Math.floor(placed.amount * placed.multiplier).toLocaleString()}</b></span>
                <button className="link-btn" onClick={() => cancel(kind)}>{t.remove}</button>
              </div>
            ) : (
              <div className="bet-amounts">
                {amounts.map((a) => (
                  <button key={a} className="stake" disabled={a + used > limit || a > profile.chips} onClick={() => place(kind, a)}>{a.toLocaleString()}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

export { ProfileCard };

// ---------- the table ----------

export function OnlineTable({ r, uid, voice, voiceControl, onLeave, onForfeit, onPlayAnother, onTournament, hear, link, air }: {
  r: RoomData; uid: string; voice: Voice | null; voiceControl?: ReactNode;
  /** May spectators hear my voice (and the switch for it). */
  hear?: { on: boolean; set: (v: boolean) => void };
  /** People watching by link (the table screen keeps it; loaded here when not given). */
  link?: LinkWatchers;
  /** Private tables: "Mi voz al aire" for people watching by link. */
  air?: AirControl;
  onLeave: () => void; onPlayAnother: () => void; onTournament?: () => void;
  /** Give the game up for good and be free to play another. */
  onForfeit?: () => void;
}) {
  const { t } = useI18n();
  const errText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  const [lastSaid, setLastSaid] = useState(0);
  const [retry, setRetry] = useState(0);
  const [net, setNet] = useState<number | null>(null);
  const [chest, setChest] = useState<ChestKind | null>(null);
  const room = r.room!;
  const game = r.game!;
  // Spectators: who's watching, what they say, and whether they may hear me (on unless I turn it off).
  const friendWatchers = useWatcherList(room.id);
  // …and people watching by link, when a player shared the match.
  const ownLinkWatchers = useLinkWatchers(room.id, !link && room.phase === 'playing');
  const linkWatchers = link ?? ownLinkWatchers;
  const { list: watcherList, count: watcherCount } = allWatchers(friendWatchers, linkWatchers, (n) => t.share.byLink.replace('{n}', String(n)));
  const watchers = watcherList.map((w) => w.name);
  const specChat = useSpectatorChat(room.id);
  const [specOpen, setSpecOpen] = useState(false);
  // "Compartir partida": one link per game, kept while the table is open.
  const share = useShareLink(room.id, game.id);
  const [shareOpen, setShareOpen] = useState(false);
  const [showSpecMessages, setShowSpecMessages] = useShowSpectatorMessages();
  const [specCollapsed, setSpecCollapsed] = useState(false);
  const specToast = useSpectatorToast(specChat.messages, uid, showSpecMessages && specCollapsed);
  const specUnread = useUnread(specChat.messages, uid, specOpen || (showSpecMessages && !specCollapsed));
  const sponsor = useSponsor(game.sponsor_id);
  // Messages at the table fade on their own (they show under the hand, not over the board).
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(id);
  }, [error]);
  const view = game.public_state;
  const me = r.seats.find((s) => s.user_id === uid);
  const mySeat = (me?.seat ?? 0) as Seat;
  /** Sharing is for someone still playing a game that isn't over. */
  const canShare = !!me && !me.left_game && room.phase === 'playing' && !game.settled && view.winner === null;

  const seatOf = useMemo(() => {
    const m = new Map<string, Seat>();
    r.seats.forEach((s) => s.user_id && m.set(s.user_id, s.seat));
    return m;
  }, [r.seats]);
  const names = [0, 1, 2, 3].map((s) => r.seats.find((x) => x.seat === s)?.name ?? '');
  const levels = [0, 1, 2, 3].map((s) => r.seats.find((x) => x.seat === s)?.level ?? null);
  const rivalXp = room.kind !== 'custom' && view.winner !== null
    && r.seats.length === seatsOf(room.mode).length
    && r.seats.every((s) => !s.is_bot && !!s.user_id && !s.left_game)
    ? rivalBonus(room.mode, view.winner, r.seats.map((s) => ({ seat: s.seat, level: s.level })))
    : 0;
  const stats = usePlayerStats(r.seats.filter((s) => s.user_id && !s.is_bot).map((s) => s.user_id!));
  const avatars = [0, 1, 2, 3].map((s) => {
    const seat = r.seats.find((x) => x.seat === s);
    // A person's picture is their profile's; a house player's comes with the chair.
    return (seat?.user_id && stats[seat.user_id]?.avatar_url) || (seat?.is_bot && seat.avatar) || null;
  });
  const toSeats = (ids: Set<string>) => new Set([...ids].map((id) => seatOf.get(id)).filter((s): s is Seat => s !== undefined));

  // Fair play: my app tells the table when I leave it mid-game; theirs tell me.
  useFairPlay(room.id, !!me && room.phase === 'playing' && !game.settled && view.winner === null);
  const outOfApp = new Set(Object.values(r.alerts)
    .filter((a) => a.kind === 'left' && a.user_id !== uid && Date.now() - a.at < OUT_OF_APP_MS)
    .map((a) => a.seat as Seat));
  const [shownAlert, setShownAlert] = useState<TableAlert | null>(null);
  useEffect(() => {
    if (!r.lastAlert) return;
    setShownAlert(r.lastAlert);
    const id = setTimeout(() => setShownAlert(null), 4000);
    return () => clearTimeout(id);
  }, [r.lastAlert]);
  // My voice goes on air by default at a private table: once people watch by link while I'm
  // on voice, say so (once per game) and where to turn it off.
  const airTold = useRef<string | null>(null);
  const [airNotice, setAirNotice] = useState(false);
  const tellAir = !!air?.on && voice?.status === 'on' && linkWatchers.count > 0;
  useEffect(() => {
    if (!tellAir || airTold.current === game.id) return;
    airTold.current = game.id;
    setAirNotice(true);
    const id = setTimeout(() => setAirNotice(false), 7000);
    return () => clearTimeout(id);
  }, [tellAir, game.id]);
  const [reminder, setReminder] = useState(false);
  useEffect(() => {
    if (game.settled || fairReminded.has(game.id)) return;
    fairReminded.add(game.id);
    setReminder(true);
    setTimeout(() => setReminder(false), 5000);
  }, [game.id, game.settled]);
  const fairNotice = (() => {
    const a = shownAlert;
    if (!a) return reminder ? t.fair.start : null;
    const mine = a.user_id === uid;
    const who = names[a.seat] || '?';
    const secs = String(a.seconds ?? 0);
    if (a.kind === 'left') return mine ? null : t.fair.left.replace('{name}', who);
    if (a.kind === 'back') return (mine ? t.fair.youLeft : t.fair.back.replace('{name}', who)).replace('{s}', secs);
    return mine ? t.fair.youShot : t.fair.screenshot.replace('{name}', who);
  })();
  // Tapping a player opens their card: mute them on voice, add them, report them.
  const [card, setCard] = useState<string | null>(null);
  const [house, setHouse] = useState<SeatRow | null>(null);
  const cardStats = card ? stats[card] : undefined;
  const speaking = voice ? toSeats(voice.speaking) : undefined;
  const mutedSeats = voice ? toSeats(voice.mutedPeers) : undefined;
  const away = new Set(r.seats.filter((s) => s.away).map((s) => s.seat));
  // Presence: whose phone has this table open. Only trusted once our own presence has synced.
  const presenceReady = r.online.has(uid);
  const isOnline = (s: SeatRow) => !presenceReady || (!!s.user_id && r.online.has(s.user_id));
  const offline = new Set(r.seats.filter((s) => !s.is_bot && s.user_id !== uid && !isOnline(s)).map((s) => s.seat));

  // Between hands the clock runs from the moment the hand ended: people tapping "Listo" update
  // the game, but don't restart the 25 s.
  const betweenHands = !!view.handResult && view.winner === null;
  const handEndAt = useFirstSeenAt(betweenHands ? `${game.id}:${view.handNo}` : null, r.receivedAt);
  const clockFrom = betweenHands ? handEndAt : r.receivedAt;

  // The server acts on its own (bots, draws/passes, timeouts, next hand) but only when someone
  // calls `tick`. The lowest-seated player who's connected does it on time; others back them up.
  const tickerId = r.seats.filter((s) => s.user_id && !s.is_bot && isOnline(s)).sort((a, b) => a.seat - b.seat)[0]?.user_id;
  useEffect(() => {
    if (game.auto_delay_ms == null) return;
    const ticker = { user_id: tickerId };
    const slack = ticker?.user_id === uid ? 120 : 4000;
    const wait = Math.max(0, clockFrom + game.auto_delay_ms + slack - Date.now());
    const id = setTimeout(() => {
      api<{ acted: boolean }>('tick', { gameId: game.id })
        .then((res) => { if (!res.acted) setTimeout(() => setRetry((n) => n + 1), 1500); })
        .catch(() => setTimeout(() => setRetry((n) => n + 1), 3000));
    }, wait);
    return () => clearTimeout(id);
  }, [game.id, game.version, game.auto_delay_ms, clockFrom, tickerId, uid, retry]);

  // "Listo" between hands: who's ready, who we're waiting for (people at the table), and when it deals anyway.
  const readyUp = betweenHands ? {
    ready: new Set((view.nextReady ?? []) as Seat[]),
    waiting: r.seats.filter((s) => !s.is_bot && s.user_id && !s.away && !(view.nextReady ?? []).includes(s.seat as Seat)).map((s) => s.seat as Seat),
    deadline: game.auto_delay_ms != null ? handEndAt + game.auto_delay_ms : null,
  } : undefined;

  // Server playing for me? Any touch on the table means I'm back.
  const reclaiming = useRef(false);
  const imBack = () => {
    if (!me?.away || reclaiming.current || room.phase !== 'playing') return;
    reclaiming.current = true;
    api('im_back', { roomId: room.id }).catch(() => {}).finally(() => { reclaiming.current = false; });
  };

  // Turn timer: only while a present human has a real choice to make (the server's
  // own delay equals the turn length exactly then — draws/passes/bots are shorter).
  const turnSeat = r.seats.find((s) => s.seat === view.turn);
  const turnDeadline = turnSeat && !turnSeat.is_bot && !turnSeat.away && game.auto_delay_ms === game.turn_ms
    ? r.receivedAt + game.turn_ms
    : null;

  // Game over: how did my chips do? (stake, pot share, side bets for this game)
  useEffect(() => {
    if (!game.settled) return;
    supabase.from('chip_ledger').select('delta').eq('game_id', game.id).eq('user_id', uid).then(({ data }) => {
      const ledger = (data ?? []).reduce((a, x) => a + Number(x.delta), 0);
      const betsIn = r.bets.filter((b) => b.game_id === game.id).reduce((a, b) => a + b.amount, 0);
      setNet(ledger - betsIn);
    });
    supabase.from('chests').select('kind').eq('game_id', game.id).eq('user_id', uid).maybeSingle()
      .then(({ data }) => setChest((data?.kind as ChestKind) ?? null));
  }, [game.settled, game.id, uid, r.bets]);

  const onPlay = (move: Move) => {
    setError(null);
    // Arcade: an id per action (a retry never repeats it) and the state I saw (an older one is refused).
    const arcade = game.public_state.arcade ? { actionId: crypto.randomUUID(), version: game.version } : {};
    api('move', { gameId: game.id, move, ...arcade }).catch((e) => {
      setError(errText(e));
      r.reload();
    });
  };

  const onChat = (id: PhraseId) => {
    if (Date.now() - lastSaid < COOLDOWN_MS) return;
    setLastSaid(Date.now());
    r.sendChat(mySeat, id);
  };

  const isHost = room.host === uid;
  const wonBets = r.bets.filter((b) => b.game_id === game.id && b.status === 'won');
  // A tournament's final: the cup for the winners, silver for the others.
  const tourMatch = useTournamentMatch(room.id, room.kind === 'tournament' ? room.tournament_id : null);
  const finalTrophy = tourMatch?.final && view.winner !== null
    ? <FinalTrophy won={view.winner === sideOf(view.rules.mode, mySeat)} tournament={tourMatch.name} pair={view.rules.mode === '2v2'} trophy={tourMatch.trophy} /> : null;
  // A public table where I am the only person: a game to pass the time, the server gives nothing for it.
  const rewarded = earnsRewards(room.kind, r.seats.filter((s) => !s.is_bot && s.user_id).length);
  const iWon = view.winner !== null && view.winner === sideOf(view.rules.mode, mySeat);
  const shareResult = me && iWon ? <ShareResultButton view={view} mySeat={mySeat} name={(s) => names[s]} /> : null;
  const resultNote = view.winner !== null ? (
    <>
      {finalTrophy}
      {!rewarded && !finalTrophy && <small className="bot-table-note">{t.botTable}</small>}
      {net !== null && (game.stake > 0 || net !== 0) && (
        <div className={`reward chips ${net >= 0 ? 'up' : 'down'}`}>
          <span>🪙</span><b>{net >= 0 ? '+' : '−'}{Math.abs(net).toLocaleString()}</b>
        </div>
      )}
      {chest && (
        <div className="reward chest">
          <ChestArt kind={chest} className="bounce-in" /><b>{t.chest.names[chest]}</b>
        </div>
      )}
      {wonBets.map((b) => <small key={b.kind} className="bet-won">✓ {t.betWon}: {t.bets[b.kind][room.mode === '2v2' ? 'team' : 'solo']} +{b.payout.toLocaleString()}</small>)}
    </>
  ) : null;
  // A game just ended: the moment «un amigo abrió una mesa» means something. Under the buttons,
  // so it never pushes «Jugar otra» further down the screen.
  const askPush = me && view.winner !== null ? <PushNudge uid={uid} where="result" why={t.push.nudgeGame} /> : null;

  const endActions = room.kind === 'tournament' ? (
    <>
      {onTournament && <button className="btn primary" onClick={onTournament}>{finalTrophy ? t.tour.seeTrophy : `🏆 ${t.tour.back}`}</button>}
      <button className="btn ghost" onClick={onLeave}>{t.exit}</button>
      {askPush}
    </>
  ) : room.kind === 'public' ? (
    <>
      <button className="btn primary" onClick={onPlayAnother}>{t.playAnother}</button>
      {shareResult}
      <button className="btn ghost" onClick={onLeave}>{t.exit}</button>
      {askPush}
    </>
  ) : isHost ? (
    <>
      <button className="btn primary" onClick={() => api('rematch', { roomId: room.id }).catch((e) => setError(errText(e)))}>{t.rematch}</button>
      {shareResult}
      <button className="btn ghost" onClick={onLeave}>{t.leave}</button>
      {askPush}
    </>
  ) : (
    <>
      <p className="fine">{t.waitingRematch}</p>
      {shareResult}
      <button className="btn ghost" onClick={onLeave}>{t.leave}</button>
      {askPush}
    </>
  );

  return (
    <div className="online-table" onPointerDown={imBack}>
      <TableView
        view={view}
        myHand={r.hand}
        mySeat={mySeat}
        names={names}
        levels={levels}
        avatars={avatars}
        onPlay={onPlay}
        onNextHand={() => api('next_hand', { gameId: game.id }).catch(() => {})}
        onExit={onLeave}
        onForfeit={me && !game.settled && view.winner === null && room.phase === 'playing' ? onForfeit : undefined}
        chat={r.chat}
        onChat={onChat}
        speaking={speaking}
        mutedSeats={mutedSeats}
        onSeatTap={(s) => {
          const peer = r.seats.find((x) => x.seat === s);
          if (peer?.is_bot) setHouse(peer);
          else if (peer?.user_id) setCard(peer.user_id);
        }}
        away={away}
        pot={game.pot || undefined}
        voice={voiceControl ?? undefined}
        turnDeadline={turnDeadline}
        readyUp={readyUp}
        sponsor={sponsor}
        onSponsorTap={sponsor ? () => openSponsor(sponsor, game.id) : undefined}
        resultNote={resultNote}
        rivalBonus={rivalXp}
        endActions={endActions}
        offline={offline}
        outOfApp={outOfApp}
        exitConfirm={t.exitConfirmOnline}
        notice={error ?? fairNotice ?? (airNotice && air?.on ? t.share.airOnNotice : null) ?? specToast}
        onWatchersTap={() => setSpecOpen(true)}
        watchersUnread={showSpecMessages ? specUnread : 0}
        watchers={watchers}
        watcherCount={watcherCount}
        onShare={canShare ? () => setShareOpen(true) : undefined}
        spectatorChat={showSpecMessages && (watcherCount > 0 || specChat.messages.length > 0) ? <SpectatorChatPreview count={watcherCount} uid={uid} messages={specChat.messages}
          collapsed={specCollapsed} unread={specUnread} onCollapsedChange={setSpecCollapsed} onOpen={() => setSpecOpen(true)}
          onShare={canShare ? () => setShareOpen(true) : undefined} /> : undefined}
        showXp={rewarded}
      />
      {card && cardStats && (
        <ProfileCard
          stats={cardStats}
          onClose={() => setCard(null)}
          actions={(
            <>
              {voice?.status === 'on' && (
                <button className="btn ghost wide" onClick={() => voice.togglePeer(card)}>
                  {voice.mutedPeers.has(card) ? t.fair.unmute : t.fair.mute}
                </button>
              )}
              <ReportButton key={card} userId={card} gameId={game.id} name={cardStats.display_name} />
            </>
          )}
        />
      )}
      {house && <HouseCard player={house} onClose={() => setHouse(null)} />}
      {specOpen && (
        <SpectatorsSheet watchers={watcherList} count={watcherCount} uid={uid} listeners={voice?.listeners} messages={specChat.messages}
          onShare={canShare ? () => { setSpecOpen(false); setShareOpen(true); } : undefined}
          player={{ hear: hear?.on, onHear: hear?.set, showMessages: showSpecMessages, onShowMessages: (on) => { setShowSpecMessages(on); if (on) setSpecCollapsed(false); }, air }}
          onClose={() => setSpecOpen(false)} />
      )}
      {shareOpen && <ShareMatchSheet share={share} air={air} onClose={() => setShareOpen(false)} />}
      {me?.away && room.phase === 'playing' && (
        <div className="away-banner">
          <span>{t.awayBanner}<small>{t.tapToReturn}</small></span>
          <button className="btn primary" onClick={imBack}>{t.imBack}</button>
        </div>
      )}
    </div>
  );
}
