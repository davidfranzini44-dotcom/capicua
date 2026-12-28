// "Turn on notifications", asked at the moment it means something: right after inviting a friend
// (their answer comes by notification), after a game (a friend opening a table), on a noche de
// dominó (the reminder 15 minutes before). One line and one button, never a pop-up; ✕ puts it
// away until the app is opened again. Nothing shows once this device has them on.
import { useEffect, useState } from 'react';
import { BellRingingIcon } from '@phosphor-icons/react';
import { useI18n } from '../i18n';
import { pushNeedsPrompt, usePush, type Push } from '../lib/push';

/** Put away with ✕ (by place), until the app is opened again. */
const dismissed = new Set<string>();

export function PushNudge({ uid, why, where, push: given }: {
  uid: string | undefined;
  /** What they get for it, in one line. */
  why: string;
  /** Which place is asking (its ✕ doesn't silence the others). */
  where: string;
  /** The preview gallery: the device's answer, already in hand. */
  push?: Push;
}) {
  const { t, lang } = useI18n();
  const own = usePush(given ? undefined : uid, lang);
  const push = given ?? own;
  const [gone, setGone] = useState(dismissed.has(where));
  /** They turned them on right here: say so for a moment. */
  const [thanks, setThanks] = useState(false);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked || push.state !== 'on') return;
    setThanks(true);
    const id = setTimeout(() => setThanks(false), 2600);
    return () => clearTimeout(id);
  }, [asked, push.state]);

  if (thanks) return <p className="ask-push done" role="status">✅ {t.push.thanks}</p>;
  if (gone || !pushNeedsPrompt(push)) return null;
  return (
    <div className="ask-push" role="note">
      <span className="ask-push-icon" aria-hidden><BellRingingIcon weight="fill" /></span>
      <span className="ask-push-text">
        {why}
        {push.state !== 'off' && <small>{push.state === 'denied' ? t.push.denied : t.push.install}</small>}
        {push.issue && <small>{push.issue === 'dismissed' ? t.push.dismissed : t.push.failed}</small>}
      </span>
      {push.state === 'off' && (
        <button className="btn primary ask-push-on" disabled={push.busy} onClick={() => { setAsked(true); push.toggle(); }}>
          {push.busy ? t.push.turningOn : t.push.nudgeOn}
        </button>
      )}
      <button className="ask-push-x" aria-label={t.close} onClick={() => { dismissed.add(where); setGone(true); }}>✕</button>
    </div>
  );
}
