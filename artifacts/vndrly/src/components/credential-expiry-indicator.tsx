import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { credentialExpiryStatus } from '@/lib/credential-expiry';
import StatusShield from './status-shield';

export function CredentialExpiryIndicator({ expires, noExpiration = false }: { expires?: string | null; noExpiration?: boolean }) {
  const { i18n } = useTranslation();
  const es = i18n?.language?.startsWith('es');
  const status = credentialExpiryStatus(expires, noExpiration);
  const date = expires?.slice(0,10);
  const label = date ? `${es ? 'Vence' : 'Expires'} ${date}` : noExpiration ? (es ? 'Sin vencimiento' : 'No expiration') : (es ? 'Sin fecha de vencimiento' : 'No expiration recorded');
  return <span className="profile-credential-expiry" data-expiration={status}>
    <time dateTime={date} title={label}>{date || (noExpiration ? (es ? 'Sin vencimiento' : 'No expiration') : '')}</time>
    <StatusShield status={status} label={label} />
  </span>;
}

export function CredentialEmptyRow({ children }: { children: ReactNode }) {
  return <div className="profile-credential-empty"><span>{children}</span><CredentialExpiryIndicator /></div>;
}
