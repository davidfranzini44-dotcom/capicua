import { describe, expect, it } from 'vitest';
import { CODE_LENGTH, cleanCode, cleanEmail, emailProblem, emailTypo, shortEmail, validEmail } from '../src/lib/emailSignIn';

describe('the address a code is sent to', () => {
  it('is tidied the way people type it on a phone', () => {
    expect(cleanEmail('  Ana.Perez@Gmail.com ')).toBe('ana.perez@gmail.com');
  });

  it('accepts ordinary addresses', () => {
    for (const ok of ['ana@gmail.com', 'a.b-c_d+juego@hotmail.es', 'x@claro.com.do', 'jose@mi-tienda.net', '1@a.io']) {
      expect(validEmail(ok), ok).toBe(true);
    }
  });

  it('refuses what cannot receive mail', () => {
    for (const bad of ['', 'ana', 'ana@', '@gmail.com', 'ana@gmail', 'ana@gmail.', 'ana@.com', 'ana@gmail..com', 'ana perez@gmail.com',
      'ana@gmail.c', 'ana@@gmail.com', 'ana@gmail.com ', `${'a'.repeat(250)}@gmail.com`]) {
      expect(validEmail(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('a slip in the address', () => {
  it('is caught for the addresses most players have', () => {
    expect(emailTypo('ana@gmial.com')).toBe('ana@gmail.com');
    expect(emailTypo('ana@gmail.con')).toBe('ana@gmail.com');
    expect(emailTypo('ana@gmail.co')).toBe('ana@gmail.com');
    expect(emailTypo('ana@hotmial.com')).toBe('ana@hotmail.com');
    expect(emailTypo('ana@hotmai.con')).toBe('ana@hotmail.com');
    expect(emailTypo('ana@outlok.com')).toBe('ana@outlook.com');
    expect(emailTypo('ana@yaho.com')).toBe('ana@yahoo.com');
    expect(emailTypo('ana@iclou.com')).toBe('ana@icloud.com');
    expect(emailTypo('ana@mitienda.cmo')).toBe('ana@mitienda.com');
  });

  it('leaves good addresses alone, the country ones too', () => {
    for (const fine of ['ana@gmail.com', 'ana@hotmail.es', 'ana@yahoo.es', 'ana@outlook.es', 'ana@claro.com.do', 'ana@empresa.co',
      'ana@icloud.com', 'ana@live.com', 'ana@contacto.do', 'ana']) {
      expect(emailTypo(fine), fine).toBeNull();
    }
  });

  it('only touches what comes after the @', () => {
    expect(emailTypo('gmial.con@gmail.com')).toBeNull();
    expect(emailTypo('a@b@gmial.com')).toBe('a@b@gmail.com');
  });
});

describe('the code as typed or pasted', () => {
  it('keeps the digits only', () => {
    expect(cleanCode('123 456')).toBe('123456');
    expect(cleanCode('Tu código: 123456')).toBe('123456');
    expect(cleanCode('12-34')).toBe('1234');
    expect(cleanCode('abc')).toBe('');
  });

  it('never runs past the length of a code', () => {
    expect(cleanCode('1234567890')).toHaveLength(CODE_LENGTH);
    expect(cleanCode('1234567890')).toBe('123456');
  });
});

describe("Supabase's answer, in the player's terms", () => {
  it('names what the player can fix', () => {
    expect(emailProblem({ code: 'otp_expired', status: 403 })).toBe('bad_code');
    expect(emailProblem({ code: 'email_exists', status: 422 })).toBe('taken');
    expect(emailProblem({ code: 'validation_failed', status: 400 })).toBe('bad_email');
    expect(emailProblem({ code: 'email_address_invalid', status: 400 })).toBe('bad_email');
  });

  it('says to wait when codes were asked for too fast', () => {
    expect(emailProblem({ code: 'over_email_send_rate_limit', status: 429 })).toBe('wait');
    expect(emailProblem({ code: 'over_request_rate_limit', status: 429 })).toBe('wait');
    expect(emailProblem({ status: 429 })).toBe('wait');
  });

  it('tells no signal apart from a server that said no', () => {
    expect(emailProblem({ name: 'AuthRetryableFetchError', status: 0 })).toBe('offline');
    expect(emailProblem({ status: 0 })).toBe('offline');
    expect(emailProblem({ code: 'unexpected_failure', status: 500 })).toBe('failed');
    // The mail service isn't connected yet: Supabase's own sender refuses addresses outside the team.
    expect(emailProblem({ code: 'email_address_not_authorized', status: 400 })).toBe('failed');
    expect(emailProblem({ code: 'otp_disabled', status: 422 })).toBe('failed');
    expect(emailProblem({})).toBe('failed');
  });
});

describe('a long address on a narrow phone', () => {
  it('is shown whole when it fits', () => {
    expect(shortEmail('ana@gmail.com')).toBe('ana@gmail.com');
  });

  it('loses part of the name, never the domain', () => {
    const s = shortEmail('maximiliano.delossantos.rodriguez@hotmail.com');
    expect(s.endsWith('@hotmail.com')).toBe(true);
    expect(s.length).toBeLessThanOrEqual(26);
    expect(s).toContain('…');
  });

  it('keeps a few letters of the name even when the domain is long', () => {
    const s = shortEmail('ana.perez@correo.universidad-ejemplo.edu.do');
    expect(s.startsWith('ana…@')).toBe(true);
  });
});
