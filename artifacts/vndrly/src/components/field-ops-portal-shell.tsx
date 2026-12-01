import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { LogOut, Menu, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useBrand, brandStyleVars } from "@/hooks/use-brand";
import NotificationsBell from "@/components/notifications-bell";
import SidebarButton from "@/components/sidebar-button";
import GateVoiceCircleButton from "@/components/gate-voice-circle-button";
import ReferToVndrlyDialog from "@/components/refer-to-vndrly-dialog";
import { PoweredByVndrly } from "@/components/powered-by-vndrly";
import ContextSwitcher from "@/components/context-switcher";
import StarRating from "@/components/star-rating";
import { PngPillButton as PillButton } from "@/components/png-pill-rollover";
import {
  portalDisplayLogo,
  shouldUseLayeredPortalLogo,
} from "@/lib/portal-branding";
import { VNDRLY_LOGO_SQUARE as vndrlyLogo } from "@/lib/vndrly-brand-assets";
import {
  useGetVendor,
  useGetVendorRatings,
  getGetVendorQueryKey,
  getGetVendorRatingsQueryKey,
} from "@workspace/api-client-react";
import { NAV_PANE_DARK_BG } from "@/components/nav-pane-tokens";
import { NavPaneHalftoneBackground } from "@/components/nav-pane-halftone-background";
import { NavPaneHeaderBlur } from "@/components/nav-pane-header-blur";
import { MobilePageHeader } from "./mobile-page-header";

import logoUnderlay from "@assets/logo-underrlay_1778217900673.png";
import logoOverlay from "@assets/logo-overlay_1778217860263.png";

import AskVTopPane from './askv-top-pane';
import AskVWaveform from "@/components/askv-waveform";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

/** Matches main Layout — fixed sidebar + AskV pane; only main scrolls. */
const FIXED_APP_CHROME = true;

export interface FieldOpsTabDef {
  href: string;
  icon: LucideIcon;
  labelKey: string;
  testId: string;
  match: (path: string) => boolean;
  voiceEntry?: boolean;
  onSelect?: () => void;
}

interface FieldOpsPortalShellProps {
  children: ReactNode;
  tabs: FieldOpsTabDef[];
  portalLabelKey: string;
  navAriaKey: string;
}

export function FieldOpsPortalShell({
  children,
  tabs,
  portalLabelKey,
  navAriaKey,
}: FieldOpsPortalShellProps) {
  const { t } = useTranslation();
  const [location, setLocation] = useLocation();
  const { user, logout } = useAuth();
  const brand = useBrand();
  const branded = brand.isOrgBranded;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const contentRef=useRef<HTMLElement>(null);
  const [vendorName, setVendorName] = useState<string | null>(null);
  const [employeeName, setEmployeeName] = useState<string | null>(null);


  const vendorId = user?.vendorId ?? null;
  const { data: vendor } = useGetVendor(vendorId ?? 0, {
    query: {
      enabled: !!vendorId,
      queryKey: getGetVendorQueryKey(vendorId ?? 0),
    },
  });
  const { data: vendorRatings } = useGetVendorRatings(vendorId ?? 0, {
    query: {
      enabled: !!vendorId,
      queryKey: getGetVendorRatingsQueryKey(vendorId ?? 0),
    },
  });
  const recentRatings = (vendorRatings?.items ?? []).slice(0, 20);
  const recentAvg =
    recentRatings.length > 0
      ? recentRatings.reduce((s, r) => s + r.rating, 0) / recentRatings.length
      : null;

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE}/api/field/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => {
        if (cancelled || !me) return;
        if (typeof me.vendorName === "string" && me.vendorName.trim()) {
          setVendorName(me.vendorName.trim());
        }
        const first = typeof me.firstName === "string" ? me.firstName.trim() : "";
        const last = typeof me.lastName === "string" ? me.lastName.trim() : "";
        const full = `${first} ${last}`.trim();
        if (full) setEmployeeName(full);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const displayLogo = portalDisplayLogo(brand, vndrlyLogo);
  const useLayeredLogo = shouldUseLayeredPortalLogo(brand);
  const orgName = brand.name || vendor?.name || vendorName;
  const displayUserName = user?.displayName?.trim() || employeeName;
  const navPaneStyle = { backgroundColor: NAV_PANE_DARK_BG } as const;

  const logoNode = useLayeredLogo ? (
    <div className="relative w-16 h-16 shrink-0 mt-[2px] rounded-lg overflow-hidden">
      <img
        src={logoUnderlay}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        style={{ opacity: 0.5 }}
        draggable={false}
      />
      <img
        src={logoOverlay}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        style={{ opacity: 0.7 }}
        draggable={false}
      />
      <img
        src={displayLogo}
        alt={brand.name ? `${brand.name} Logo` : "Partner Logo"}
        className="absolute inset-0 w-full h-full object-contain p-2"
        draggable={false}
        data-testid="img-sidebar-logo"
      />
    </div>
  ) : (
    <img
      src={displayLogo}
      alt={branded && brand.name ? `${brand.name} Logo` : "VNDRLY Logo"}
      className={cn(
        "rounded-lg shrink-0 mt-[2px]",
        branded && (brand.logoSquareUrl || brand.logoUrl)
          ? "h-10 w-auto max-w-[80px] object-contain bg-white/10 p-1"
          : "w-10 h-10",
      )}
      draggable={false}
      data-testid="img-sidebar-logo"
    />
  );

  return (
    <>
    <div
      className="portal-layout"
      data-fixed-chrome={FIXED_APP_CHROME}
      style={brandStyleVars(brand)}
    >
      <aside
        style={navPaneStyle}
        className="portal-phone-sidebar"
        data-open={sidebarOpen}
      >
        <NavPaneHalftoneBackground variant="sidebar" />
        <NavPaneHeaderBlur />
        <div className="portal-sidebar-heading">
          <div className="portal-sidebar-identity">
            {logoNode}
            <div className="flex-1 min-w-0 self-end">

              {recentAvg !== null && (
                <div className="flex items-center gap-1 mt-0.5" data-testid="sidebar-vendor-rating">
                  <StarRating value={Math.round(recentAvg)} size={12} readOnly />
                  <span className="text-xs text-sidebar-foreground/80">
                    {recentAvg.toFixed(1)}{" "}
                    <span className="text-sidebar-foreground/60">({recentRatings.length})</span>
                  </span>
                </div>
              )}
            </div>
            <NotificationsBell />
          </div>
          {user && user.availableMemberships.length >= 2 ? (
            <div className="mt-1">
              <ContextSwitcher fallbackOrgName={orgName ?? null} />
            </div>
          ) : (
            orgName && (
              <p className="mt-1 text-base font-semibold text-sidebar-foreground/90 leading-tight truncate text-left">
                {orgName}
              </p>
            )
          )}
          {displayUserName && (
            <p
              className="text-sm leading-none text-white truncate text-left"
              data-testid="text-user-name"
            >
              {displayUserName}
            </p>
          )}
          <p className="text-xs text-sidebar-foreground/60 leading-none text-left">
                {t(portalLabelKey)}
              </p>
        </div>
        <nav
          className="portal-sidebar-navigation"
        >
          {tabs.map((tab) => {
            const isActive = tab.match(location);
            const Icon = tab.icon;
            if (tab.voiceEntry) {
              return <GateVoiceEntryCircle key={tab.testId} testId={tab.testId} />;
            }
            return (
              <Link key={tab.testId} href={tab.href} onClick={(event) => {
                if (tab.onSelect) {
                  event.preventDefault();
                  tab.onSelect();
                  return;
                }
                setSidebarOpen(false);
              }}>
                <SidebarButton
                  isActive={isActive}
                  testId={tab.testId}
                  branded={branded}
                  brandPrimary={brand.primary}
                  brandAccent={brand.accent}
                >
                  <Icon className="w-4 h-4" />
                  {t(tab.labelKey)}
                </SidebarButton>
              </Link>
            );
          })}

          {user && (
            <div>
              <SidebarButton
                isActive={false}
                activeOnHover
                onClick={() => {
                  void logout();
                }}
                testId="nav-sign-out-sidebar"
                branded={branded}
                brandPrimary={brand.primary}
                brandAccent={brand.accent}
              >
                <LogOut className="w-4 h-4" />
                {t("nav.signOut")}
              </SidebarButton>
            </div>
          )}
        </nav>
      </aside>

      {!FIXED_APP_CHROME && (
        <div
          className="portal-sidebar-divider"
          style={{ backgroundColor: "var(--brand-primary)" }}
        />
      )}

      {sidebarOpen && (
        <div
          className="portal-sidebar-scrim"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <div
        className="portal-layout-content"
      >
        <AskVTopPane>
          <ReferToVndrlyDialog
            trigger={
              <button
                type="button"
                className="flex items-center gap-2 text-sm text-sidebar-foreground/80 leading-relaxed cursor-pointer transition-colors hover:[color:var(--brand-primary)] focus-visible:[color:var(--brand-primary)] focus:outline-none bg-transparent border-0 p-0"
                data-testid="button-askv-pane-refer-to-vndrly"
              >
                <PoweredByVndrly textClassName="text-sidebar-foreground/80" />
              </button>
            }
          />
        </AskVTopPane>


        <main
          ref={contentRef}
          className="portal-phone-main"
        >
          <MobilePageHeader contentRef={contentRef} fallbackTitle={t(tabs.find(tab=>tab.match(location))?.labelKey??portalLabelKey)} sidebarOpen={sidebarOpen} onToggleMenu={()=>setSidebarOpen(open=>!open)}/>
          {children}
        </main>

        <nav
          className="portal-mobile-footer"
          aria-label={t(navAriaKey)}
        >
          <ul>
            {tabs.map((tab) => {
              const active = tab.match(location);
              const Icon = tab.icon;
              if (tab.voiceEntry) return null;
              return (
                <li key={tab.href}>
                  <Link
                    href={tab.href}
                    onClick={event=>{if(tab.onSelect){event.preventDefault();tab.onSelect();}else setSidebarOpen(false);}}
                    data-testid={`${tab.testId}-mobile`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon strokeWidth={active ? 2.4 : undefined} />
                    <span>{t(tab.labelKey)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
    </>
  );
}

function GateVoiceEntryCircle({ testId }: { testId: string }) {
  const voice = useAskVVoiceSession();
  const listening = ["connecting", "greeting", "listening", "thinking", "speaking", "wake-idle"].includes(voice.state);
  const toggle = () => {
    if (listening) {
      voice.stop();
      return;
    }
    voice.setMuted(false);
      void voice.startConversation(undefined, "/gate");
  };
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-3">
      <GateVoiceCircleButton
        active={listening}
        onClick={toggle}
        testId={testId}
        label={listening ? "Stop Gate Voice" : "Start Gate Voice"}
      />
      <AskVWaveform active={listening} />
    </div>
  );
}
