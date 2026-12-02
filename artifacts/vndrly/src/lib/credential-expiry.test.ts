import { expect, it } from 'vitest';
import { credentialExpiryStatus } from './credential-expiry';
it('uses the requested 60-day warning and zero-day expiration boundaries', () => {
  const now = new Date(2026,11,1,12);
  expect(credentialExpiryStatus('2027-01-31', false, now)).toBe('green');
  expect(credentialExpiryStatus('2027-01-30', false, now)).toBe('yellow');
  expect(credentialExpiryStatus('2026-12-02', false, now)).toBe('yellow');
  expect(credentialExpiryStatus('2026-12-01', false, now)).toBe('red');
  expect(credentialExpiryStatus('2026-11-30', false, now)).toBe('red');
  expect(credentialExpiryStatus(null, false, now)).toBe('grey');
  expect(credentialExpiryStatus(null, true, now)).toBe('green');
});
