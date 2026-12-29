// A player's card: photo, level and record, chips, when they were last online, the
// tournaments they won, and adding them as a friend. At the table it also carries
// actions for that player (mute, report).
import type { ReactNode } from 'react';
import { levelFromXp, levelTitle, xpForLevel } from '../../supabase/functions/_shared/table.ts';
import { useI18n } from '../i18n';
import { timeAgo, useLastSeen } from '../lib/presence';
import type { PlayerStats } from '../lib/useRoom';
import { useTournamentHistory } from '../lib/useTournament';
import { Avatar, LevelBadge } from './common';
import { AddFriendButton } from './Friends';
import './trophies.css';

/**
 * `loading`: the record is still on its way — its numbers show "…" instead of zeros.
 * `online`: already known to be in the app right now (a friend's live status).
 */
export function ProfileCard({ stats, onClose, actions, loading = false, online }: {
  stats: PlayerStats; onClose: () => void; actions?: ReactNode; loading?: boolean; online?: boolean;
}) {
  const { t, lang } = useI18n();
  const seen = useLastSeen(stats.id);
  const presence = online || seen?.online
    ? <p className="last-seen on">● {t.presence.online}</p>
    : seen?.at != null ? <p className="last-seen">{t.presence.lastSeen.replace('{t}', timeAgo(seen.at, lang, t.presence.justNow))}</p>
    : null;
  const level = levelFromXp(stats.xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  const winRate = stats.games ? Math.round((100 * stats.wins) / stats.games) : 0;
  const n = (v: ReactNode) => (loading ? '…' : v);
  // Their titles: the tournaments they won (the latest three).
  const titles = (useTournamentHistory(stats.id) ?? []).filter((r) => r.placement === 1).slice(0, 3);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet profile-card" onClick={(e) => e.stopPropagation()}>
        <div className="avatar big"><Avatar name={stats.display_name} url={stats.avatar_url} /></div>
        <h2>{stats.display_name}</h2>
        {stats.friend_code && <small className="player-code" title={t.names.codeTitle}>#{stats.friend_code}</small>}
        {presence}
        <LevelBadge xp={stats.xp} big />
        {titles.length > 0 && (
          <div className="profile-titles" aria-label={t.tour.titles}>
            {titles.map((r) => <span key={r.id}>🏆 {r.name}</span>)}
          </div>
        )}
        <AddFriendButton userId={stats.id} />
        {actions && <div className="card-actions">{actions}</div>}
        <div className="xp-bar wide"><span style={{ width: `${(100 * (stats.xp - from)) / (to - from)}%` }} /></div>
        <div className="stat-grid">
          <div><b>{n(stats.games)}</b><small>{t.stats.games}</small></div>
          <div><b>{n(`${winRate}%`)}</b><small>{t.stats.winRate}</small></div>
          <div><b>{n(stats.capicuas)}</b><small>{t.stats.capicuas}</small></div>
          <div><b>{n(stats.pollonas)}</b><small>{t.stats.pollonas}</small></div>
          <div className="half"><b>{n(stats.chips == null ? '…' : `🪙 ${stats.chips.toLocaleString()}`)}</b><small>{t.stats.chips}</small></div>
          <div className="half"><b>{n(`🪙 ${stats.biggest_pot.toLocaleString()}`)}</b><small>{t.stats.biggestPot}</small></div>
          <div className="span2"><b>{n(`🏆 ${stats.tournaments_won ?? 0}`)}</b><small>{t.tour.trophies}</small></div>
        </div>
        <button className="btn ghost wide" onClick={onClose}>{t.close}</button>
      </div>
    </div>
  );
}

/** The small mark on a house player's card. */
export function HouseMark({ size = 15 }: { size?: number }) {
  return (
    <svg className="house-icon" width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M8 1.6 1.4 7.3h1.9v6.3h3.5V9.9h2.4v3.7h3.5V7.3h1.9z" fill="currentColor" />
    </svg>
  );
}

/**
 * A house player's card: who sits there, and the small mark that says Capicúa seats them.
 * No record to show, nobody to add as a friend, mute or report.
 */
export function HouseCard({ player, onClose }: { player: { name: string; level: number; avatar?: string | null }; onClose: () => void }) {
  const { t, lang } = useI18n();
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet profile-card house-card" onClick={(e) => e.stopPropagation()}>
        <div className="avatar big"><Avatar name={player.name} url={player.avatar} /></div>
        <h2>{player.name}</h2>
        <span className="level-badge big"><b>{player.level}</b> {levelTitle(player.level)[lang]}</span>
        <p className="house-mark"><HouseMark /> {t.house.tag}</p>
        <p className="fine house-about">{t.house.about}</p>
        <button className="btn ghost wide" onClick={onClose}>{t.close}</button>
      </div>
    </div>
  );
}
