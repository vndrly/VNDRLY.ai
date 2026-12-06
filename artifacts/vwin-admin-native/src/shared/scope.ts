import type {AdminBootstrap,AdminBrand} from './native';
/** Stable recovery identity. The independent host nonce still guards live RPC. */
export function adminRecoveryKey(bootstrap:AdminBootstrap):string{
 const origin=(bootstrap.apiBaseUrl?.trim()||'https://vndrly.ai').replace(/\/+$/,'');
 const actor=bootstrap.identity;
 return `vwin-admin:${encodeURIComponent(origin)}:user:${actor.userId}:vendor:${actor.vendorId??0}:partner:${actor.partnerId??0}:membership:${actor.activeMembershipId??0}`;
}
export function normalizeAdminBrand(brand:AdminBrand):AdminBrand{
 const primary=brand.primary?.trim()||'#e6ac00';
 return {primary,accent:brand.accent?.trim()||primary,companyLogoUrl:brand.companyLogoUrl?.trim()||undefined,squareLogoUrl:brand.squareLogoUrl?.trim()||undefined};
}
