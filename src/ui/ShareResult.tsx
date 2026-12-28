// «Compartir resultado»: after a win, the score as a picture for the group chat (see resultCard.ts).
import { useState } from 'react';
import { ShareNetworkIcon } from '@phosphor-icons/react';
import { isPollona, seatsOf, sideOf, standings, type Seat } from '../../supabase/functions/_shared/domino.ts';
import type { PublicState } from '../../supabase/functions/_shared/table.ts';
import { useI18n, type Strings } from '../i18n';
import { shareResultCard, type ResultCard } from '../lib/resultCard';

/** What goes on the slate for this game, from my chair. */
export function resultCardOf(t: Strings, view: PublicState, mySeat: Seat, name: (s: Seat) => string): { card: ResultCard; text: string } {
  const mode = view.rules.mode;
  const mySide = sideOf(mode, mySeat);
  const who = (side: number) => seatsOf(mode).filter((s) => sideOf(mode, s) === side).map(name).join(` ${t.result.and} `);
  const order = standings(view.scores);
  const title = mode === '2v2' ? t.result.won2 : t.result.won1;
  const capicuas = view.tally.capicuas[mySide];
  const facts = [
    view.arcade ? t.result.arcade : t.result.facts.replace('{target}', String(view.rules.target)).replace('{hands}', String(view.handNo)),
    ...(view.arcade ? [] : capicuas === 1 ? [t.result.capicua] : capicuas > 1 ? [t.result.capicuas.replace('{n}', String(capicuas))] : []),
    ...(isPollona(view) ? [t.result.pollona] : []),
  ].join(' · ');
  const card: ResultCard = {
    title,
    sides: order.map((x) => ({ names: who(x.side), score: x.score, mine: x.side === mySide })),
    facts, footer: t.result.footer, stars: !!view.arcade,
  };
  const text = t.result.text.replace('{title}', title).replace('{a}', String(order[0]?.score ?? 0)).replace('{b}', String(order[1]?.score ?? 0));
  return { card, text };
}

export function ShareResultButton({ view, mySeat, name }: { view: PublicState; mySeat: Seat; name: (s: Seat) => string }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      const { card, text } = resultCardOf(t, view, mySeat, name);
      if ((await shareResultCard(card, text)) === 'saved') {
        setSaved(true);
        setTimeout(() => setSaved(false), 3500);
      }
    } catch { /* no picture this time */ }
    setBusy(false);
  };
  return (
    <button className="btn ghost share-result" disabled={busy} onClick={share} aria-live="polite">
      <ShareNetworkIcon weight="bold" aria-hidden /> {saved ? t.result.saved : busy ? t.result.making : t.result.share}
    </button>
  );
}
