import { useTranslation } from "react-i18next";
import SphereBackButton from "@/components/sphere-back-button";
import { brandStyleVars, DEFAULT_BRAND } from "@/hooks/use-brand";
import { VNDRLY_LOGO_SQUARE } from "@/lib/vndrly-brand-assets";

/** A fixed homepage destination, independent of login history or org branding. */
export function LoginHomeLink() {
  const { t } = useTranslation();
  return (
    <a
      href={import.meta.env.BASE_URL}
      aria-label={t("login.learnMoreVndrly")}
      className="group login-home-link"
      style={brandStyleVars(DEFAULT_BRAND)}
      data-testid="login-home-link"
    >
      <SphereBackButton size={40} />
      <span className="login-home-label">
        <span className="login-home-brand">
          <img src={VNDRLY_LOGO_SQUARE} alt="" width={32} height={32} draggable={false} />
          <span>VNDRLY</span>
        </span>
        <span className="login-home-caption">{t("login.learnMoreVndrly")}</span>
      </span>
    </a>
  );
}
