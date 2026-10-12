// Real prizes a player won in official tournaments (migration 20261020000000): what they won,
// where the claim stands, and the deadline. Players read only their own claims.
import { useCallback, useEffect, useState } from 'react';
import { onlineEnabled, supabase } from './supabase';

export type ClaimStatus = 'pending' | 'verifying' | 'verified' | 'rejected' | 'paid' | 'expired';

export interface PrizeClaim {
  id: string;
  tournament_id: string;
  tournament: string;
  place: 1 | 2;
  prize: string;
  status: ClaimStatus;
  reject_reason: 'declined' | 'under_18' | 'same_person' | 'no_birth_date' | null;
  phone: string | null;
  didit_status: string | null;
  verified_name: string | null;
  claim_by: string;
  paid_at: string | null;
}

/** Still something for the winner to do or to know: everything but paid and expired. */
export const claimOpen = (c: PrizeClaim) => c.status !== 'paid' && c.status !== 'expired';

export function useMyPrizeClaims(uid: string | undefined) {
  const [list, setList] = useState<PrizeClaim[]>([]);
  const load = useCallback(async () => {
    if (!uid || !onlineEnabled) return;
    const { data, error } = await supabase.from('prize_claims')
      .select('id, tournament_id, place, prize, status, reject_reason, phone, didit_status, verified_name, claim_by, paid_at, tournaments(name)')
      .eq('user_id', uid).order('created_at', { ascending: false }).limit(20);
    // An older database without the table: nothing to show.
    if (error) return setList([]);
    setList((data ?? []).map((r) => {
      const t = r.tournaments as unknown as { name: string } | { name: string }[] | null;
      return { ...r, tournament: (Array.isArray(t) ? t[0]?.name : t?.name) ?? '' } as PrizeClaim;
    }));
  }, [uid]);
  useEffect(() => { void load(); }, [load]);
  return { list, reload: load };
}
