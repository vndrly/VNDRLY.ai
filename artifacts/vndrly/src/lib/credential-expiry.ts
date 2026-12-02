import { expirationShield } from '@workspace/api-zod/profile-status';

/** Profile display policy: a date-only credential turns red on its expiry date. */
export function credentialExpiryStatus(expires?: string | null, noExpiration = false, now = new Date()) {
  const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  if (expires && /^\d{4}-\d{2}-\d{2}$/.test(expires) && expires <= today) return 'red' as const;
  return expirationShield(expires, noExpiration, now);
}
