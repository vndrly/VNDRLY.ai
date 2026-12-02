import { providerSvg } from "./provider-artwork";
import type { HTMLAttributes } from "react";
import "./provider-logo.css";

export type CommunicationProvider = "teams" | "outlook" | "gmail" | "slack";
export function ProviderLogo({ provider, className = "", size = 24, style, ...props }: HTMLAttributes<HTMLSpanElement> & { provider: CommunicationProvider | "google-calendar"; size?: number }) {
  return <span {...props} className={`hub-provider-logo ${className}`} style={{ width: size, height: size, ...style }}>
    <img src={provider === "slack" ? "/images/providers/slack.png" : `data:image/svg+xml,${encodeURIComponent(providerSvg[provider])}`} alt="" aria-hidden="true" width={size} height={size} />
  </span>;
}
export const TeamsLogo = (props: HTMLAttributes<HTMLSpanElement>) => <ProviderLogo {...props} provider="teams" />;
export const OutlookLogo = (props: HTMLAttributes<HTMLSpanElement>) => <ProviderLogo {...props} provider="outlook" />;
export const GmailLogo = (props: HTMLAttributes<HTMLSpanElement>) => <ProviderLogo {...props} provider="gmail" />;
export const SlackLogo = (props: HTMLAttributes<HTMLSpanElement>) => <ProviderLogo {...props} provider="slack" />;
