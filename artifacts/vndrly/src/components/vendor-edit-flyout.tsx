import { hasDismissAction } from "./ui/overlay-policy";
import { ModalDismissButton } from "./modal-dismiss-button";
import type { ReactNode } from "react";
import * as Dialog from "@/components/ui/task-dialog-primitives";
import { X } from "lucide-react";
import { APP_MODAL_ALWAYS_DARK } from "./app-modal-tokens";

import "./platform-eula-modal.css";

export function VendorEditFlyout({ title, titleIcon, description, logoSrc, logoAlt, onClose, children, headerAction, footerAction, dismissLabel, showHeaderImage = false, showDefaultFooter = true, showCloseButton = true, dismissDisabled = false, protectDraft = true, className = "" }: { title: string; titleIcon?: ReactNode; description?: string; logoSrc?: string; logoAlt: string; onClose: () => void; children: ReactNode; headerAction?: ReactNode; footerAction?: ReactNode; dismissLabel?: string; showHeaderImage?: boolean; showDefaultFooter?: boolean; showCloseButton?: boolean; dismissDisabled?: boolean; protectDraft?: boolean; className?: string }) {
  const heading = <Dialog.Title>{titleIcon}{title}</Dialog.Title>;
  return <Dialog.Portal>
    <Dialog.Overlay className="platform-agreement-backdrop" />
    <Dialog.Content protectDraft={protectDraft} dismissDisabled={dismissDisabled} className={`platform-agreement-flyout vendor-edit-flyout ${className}`} {...(!description && { "aria-describedby": undefined })}>
      {showHeaderImage && <div aria-hidden="true" className="platform-agreement-graphic" style={APP_MODAL_ALWAYS_DARK.accentHeaderStyle} />}
      <header className="platform-agreement-header">
        {logoSrc && <img className="platform-agreement-logo" src={logoSrc} alt={logoAlt} />}
        <div style={headerAction ? { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 } : undefined}>
          {description ? <div>{heading}<Dialog.Description>{description}</Dialog.Description></div> : heading}
          {headerAction}
        </div>
        {showCloseButton && <button type="button" disabled={dismissDisabled} data-modal-plain-control className="platform-agreement-close" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}><X size={18} /></button>}
      </header>
      <div className="vendor-edit-flyout-body">{children}</div>
      {showDefaultFooter && !hasDismissAction(children) && <footer className="modal-safe-footer">{footerAction}<ModalDismissButton label={dismissLabel} disabled={dismissDisabled} onClick={onClose} /></footer>}
    </Dialog.Content>
  </Dialog.Portal>;
}
