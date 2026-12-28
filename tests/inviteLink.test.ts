// What an address invites to, for someone who isn't signed in: a table (…/?sala=ABCD) or a
// tournament (…/?torneo=ABCDE). Anything malformed is not an invitation — the ordinary home shows.
import { describe, expect, it } from 'vitest';
import { linkInvite } from '../src/lib/inviteLink';

describe('linkInvite', () => {
  it('a table link', () => {
    expect(linkInvite('?sala=KSNP')).toEqual({ kind: 'table', code: 'KSNP' });
    expect(linkInvite('?sala=ksnp')).toEqual({ kind: 'table', code: 'KSNP' });
    expect(linkInvite('?utm=x&sala=A2B3')).toEqual({ kind: 'table', code: 'A2B3' });
  });

  it('a tournament link', () => {
    expect(linkInvite('?torneo=ABCDE')).toEqual({ kind: 'tournament', code: 'ABCDE' });
  });

  it('a table wins when both are there', () => {
    expect(linkInvite('?torneo=ABCDE&sala=KSNP')).toEqual({ kind: 'table', code: 'KSNP' });
  });

  it('no invitation in an ordinary address', () => {
    for (const plain of ['', '?', '?tab=tables', '?ver=abc', '?look=clasico&navidad=1', '?noche=', '?noche=ABCDE']) expect(linkInvite(plain)).toBeNull();
  });

  it('malformed codes are not invitations', () => {
    for (const bad of ['?sala=', '?sala=ABC', '?sala=ABCDE', '?sala=AB%20D', '?sala=<b>x', "?sala=A'B;", '?torneo=ABCD', '?torneo=ABCDEF', '?torneo=']) {
      expect(linkInvite(bad)).toBeNull();
    }
  });
});
