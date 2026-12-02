import PageHistoryLink from "@/components/page-history-link";
import { cn } from "@/lib/utils";
import SphereBackButton from "@/components/sphere-back-button";
import { ArrowLeft } from "lucide-react";

interface ContentPaneBackLinkProps {
  href?: string;
  onClick?: () => void;
  size?: number;
  className?: string;
  testId?: string;
  ariaLabel?: string;
  vectorArrow?: boolean;
}

/** Back follows page history; a normal click never substitutes the href destination.
 * Explicit callbacks remain actions (for example closing an editor). */
export default function ContentPaneBackLink({
  href = "/",
  onClick,
  size = 40,
  className,
  testId = "button-back",
  ariaLabel = "Back",
  vectorArrow = false,
}: ContentPaneBackLinkProps) {
  const wrapperClass = cn("group inline-flex items-center shrink-0 self-start", className);
  const icon = <SphereBackButton
    size={size}
    backStyle={vectorArrow}
    overlay={vectorArrow ? <ArrowLeft size={Math.round(size * 0.65)} strokeWidth={3} /> : undefined}
  />;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={wrapperClass}
        aria-label={ariaLabel}
        data-testid={testId}
        data-page-back
      >
        {icon}
      </button>
    );
  }

  return (
    <PageHistoryLink
      href={href}
      className={wrapperClass}
      aria-label={ariaLabel}
      data-testid={testId}
      data-page-back
    >
      {icon}
    </PageHistoryLink>
  );
}
