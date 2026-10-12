import { describe, expect, it } from 'vitest';
import { ageOn, cleanPhone, dateOf, docLast4, EXPIRED_GRACE_UNTIL, readDecision } from '../supabase/functions/_shared/kyc.ts';

const now = Date.UTC(2026, 9, 12);
const cedula = (extra: Record<string, unknown> = {}) => ({
  first_name: 'Juan', last_name: 'Pérez', document_number: '001-1234567-8', date_of_birth: '1990-05-20',
  issuing_state: 'DOM', warnings: [], ...extra,
});

describe('reading a Didit decision for a real prize', () => {
  it('approved: the legal name, the document and the date of birth', () => {
    const r = readDecision({ status: 'Approved', id_verification: cedula() }, now);
    expect(r).toMatchObject({ state: 'approved', name: 'Juan Pérez', documentNumber: '001-1234567-8', birthDate: '1990-05-20', expiredOverride: false });
  });

  it('still running, under review, or declined: nothing about the person', () => {
    expect(readDecision({ status: 'Not Started' }, now).state).toBe('running');
    expect(readDecision({ status: 'In Progress' }, now).state).toBe('running');
    expect(readDecision({ status: 'In Review', id_verification: cedula() }, now)).toMatchObject({ state: 'review', name: null });
    expect(readDecision({ status: 'Declined', id_verification: cedula({ warnings: [{ risk: 'DOCUMENT_TAMPERED', log_type: 'error' }] }) }, now))
      .toMatchObject({ state: 'declined', name: null, documentNumber: null });
  });

  it('a Dominican cédula declined only for being expired counts until 2027 (liveness passed)', () => {
    const expired = {
      status: 'Declined',
      id_verifications: [cedula({ warnings: [{ risk: 'DOCUMENT_EXPIRED', log_type: 'error' }] })],
      liveness_checks: [{ status: 'Approved' }], face_matches: [{ status: 'Approved' }],
    };
    expect(readDecision(expired, now)).toMatchObject({ state: 'approved', expiredOverride: true, name: 'Juan Pérez' });
    expect(readDecision(expired, EXPIRED_GRACE_UNTIL).state).toBe('declined');
    expect(readDecision({ ...expired, liveness_checks: [{ status: 'Declined' }] }, now).state).toBe('declined');
    const foreign = { ...expired, id_verifications: [cedula({ issuing_state: 'USA', warnings: [{ risk: 'DOCUMENT_EXPIRED', log_type: 'error' }] })] };
    expect(readDecision(foreign, now).state).toBe('declined');
  });

  it('ages, dates, document digits and WhatsApp numbers', () => {
    expect(ageOn('2008-10-12', now)).toBe(18);
    expect(ageOn('2008-10-13', now)).toBe(17);
    expect(ageOn('1990-05-20', now)).toBe(36);
    expect(dateOf('20/05/1990')).toBe('1990-05-20');
    expect(dateOf('1990-05-20T00:00:00Z')).toBe('1990-05-20');
    expect(dateOf('ayer')).toBeNull();
    expect(docLast4('001-1234567-8')).toBe('5678');
    expect(cleanPhone('(809) 555-1234')).toBe('8095551234');
    expect(cleanPhone('+1 809 555 1234')).toBe('18095551234');
    expect(cleanPhone('555-1234')).toBeNull();
  });
});
