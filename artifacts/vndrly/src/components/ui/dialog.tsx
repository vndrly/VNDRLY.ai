import { TaskDialog, useOverlayDraft, hasDismissAction } from "./overlay-policy"
import { ModalDismissButton } from "../modal-dismiss-button"
import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { createPortal } from "react-dom"

import { AppModalHeader, type AppModalLogoSpec } from "@/components/app-modal-header"
import { cn } from "@/lib/utils"
import { APP_MODAL_ALWAYS_DARK, type AppModalTheme } from "@/components/app-modal-tokens"
import { useAuth } from "@/hooks/use-auth"
import { useGetPartner, useGetVendor, getGetPartnerQueryKey, getGetVendorQueryKey } from "@workspace/api-client-react"

type DialogLogoSpec = AppModalLogoSpec

type DialogLogoContextValue = {
  setCustomLogo: (logo: DialogLogoSpec | null) => void
}

const DialogLogoContext = React.createContext<DialogLogoContextValue | null>(null)

const ModalThemeContext = React.createContext<AppModalTheme | null>(null)
export const ModalHeaderHostContext = React.createContext<HTMLElement | null>(null)
const DialogHeaderManagedContext = React.createContext(false)

export function useModalTheme(): AppModalTheme {
  const ctx = React.useContext(ModalThemeContext)
  return ctx ?? APP_MODAL_ALWAYS_DARK
}

function useAutoEntityLogo(): DialogLogoSpec | null {
  const { user } = useAuth()
  const partnerId = user?.role === "partner" ? user.partnerId ?? undefined : undefined
  const vendorId = user?.role === "vendor" ? user.vendorId ?? undefined : undefined
  const { data: partner } = useGetPartner(partnerId as number, {
    query: { enabled: !!partnerId, queryKey: getGetPartnerQueryKey(partnerId as number) },
  })
  const { data: vendor } = useGetVendor(vendorId as number, {
    query: { enabled: !!vendorId, queryKey: getGetVendorQueryKey(vendorId as number) },
  })
  const entity = partner ?? vendor
  if (!entity?.logoUrl) return null
  return { src: entity.logoUrl, alt: `${entity.name} logo`, fallbackName: entity.name }
}

/**
 * Shared logo area shown across the top of every dialog.
 *
 * Sizing rule:
 *  - Logo image keeps its original aspect ratio.
 *  - Image height is capped at 200px.
 *  - Image width can never exceed the modal's content width.
 *  - Smaller logos render at their natural size (never stretched).
 *  - The container always reserves the standard header strip height
 *    (calc(1.5in + 1rem)) so modals without a logo are unchanged,
 *    and grows to fit taller logos so body content is never overlapped.
 */
function DialogLogoArea({ customLogo }: { customLogo: DialogLogoSpec | null }) {
  const autoLogo = useAutoEntityLogo()
  const effective = customLogo ?? autoLogo
  return (
    <div
      className="relative z-20 flex shrink-0 items-center justify-center px-6 pointer-events-none"
      style={{ minHeight: "calc(1.5in + 1rem)" }}
      data-testid={effective?.testId ?? (effective ? "modal-logo-header" : undefined)}
    >
      {effective?.src ? (
        <img
          src={effective.src}
          alt={effective.alt ?? effective.fallbackName ?? "logo"}
          className="block h-auto w-auto max-h-[100px] max-w-[256px] object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.25)]"
        />
      ) : effective?.fallbackName ? (
        <div className="text-sm font-medium text-muted-foreground">{effective.fallbackName}</div>
      ) : null}
    </div>
  )
}

const Dialog = TaskDialog

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    data-overlay-backdrop=""
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-black/80  data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  /** Render the dialog frame in normal document flow instead of a portal. */
  dismissLabel?: string
  dismissDisabled?: boolean
  footerContent?: React.ReactNode
  footerAction?: React.ReactNode
  inline?: boolean
  /**
   * When true, renders children directly inside the Dialog frame without
   * the standard DialogLogoArea (which always reserves ~1.5in of header
   * height) and without the inner padded/scrolling grid wrapper. The
   * decorative top accent strip and the built-in Close button are still
   * rendered. Use this for chat-style or other custom-layout panels that
   * need to manage their own internal flex/scroll regions while still
   * matching the standard centered-modal chrome (border, shadow, animations).
   */
  bare?: boolean
  /**
   * When true, suppresses the built-in absolute-positioned Close button
   * in the top-right of the dialog. Use this when the consumer renders
   * its own close control inline (e.g. as part of a custom header
   * action row) so the two don't visually compete.
   */
  hideClose?: boolean
  /** Omit the page-blocking backdrop for persistent utility panels. */
  hideOverlay?: boolean
  /** Optional per-dialog sizing/position override for the decorative header image. */
  accentHeaderStyle?: React.CSSProperties
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(({ className, children, dismissLabel, dismissDisabled = false, footerAction, footerContent, bare = false, hideClose = false, hideOverlay = false, inline = false, accentHeaderStyle, style, onPointerDownOutside, onInteractOutside, onEscapeKeyDown, ...props }, ref) => {
  const [customLogo, setCustomLogo] = React.useState<DialogLogoSpec | null>(null)
  const [headerHost, setHeaderHost] = React.useState<HTMLDivElement | null>(null)
  const draft = useOverlayDraft(dismissDisabled)
  const ctxValue = React.useMemo<DialogLogoContextValue>(() => ({ setCustomLogo }), [])
  const modalTheme = APP_MODAL_ALWAYS_DARK

  if (inline) {
    return (
      <ModalThemeContext.Provider value={modalTheme}>
        <div
          ref={ref}
          className={cn(
            "relative z-0 flex max-h-none w-full max-w-none flex-col overflow-hidden rounded-xl border-2 shadow-lg",
            modalTheme.shellChromeClassName,
            className,
          )}
          {...props}
          style={{ ...modalTheme.shellStyle, ...style }}
        >
          <div
            aria-hidden
            className={bare ? modalTheme.accentHeaderClassName : "hidden"}
            style={bare ? { ...modalTheme.accentHeaderStyle, ...accentHeaderStyle } : undefined}
            data-testid={bare && accentHeaderStyle?.display !== "none" ? "modal-accent-header" : undefined}
          />
          {bare ? (
            children
          ) : (
            <DialogLogoContext.Provider value={ctxValue}>
              <ModalHeaderHostContext.Provider value={headerHost}>
                <AppModalHeader
                  accentHeaderStyle={accentHeaderStyle}
                  closeControl={hideClose ? null : <span />}
                  logo={customLogo}
                >
                  <div ref={setHeaderHost} />
                </AppModalHeader>
                <div
                  data-testid="modal-body"
                  className={cn(
                    "relative z-10 grid min-h-0 flex-1 gap-4 overflow-y-auto p-6",
                    modalTheme.bodyWrapperClassName,
                  )}
                  style={{ colorScheme: "dark" }}
                >
                  {children}
                </div>
              </ModalHeaderHostContext.Provider>
            </DialogLogoContext.Provider>
          )}
        </div>
      </ModalThemeContext.Provider>
    )
  }

  const content = (
      <ModalThemeContext.Provider value={modalTheme}>
        <DialogPrimitive.Content
          data-app-modal-frame="dialog"
          forceMount={draft.task?.mounted || undefined}
          data-overlay-task={draft.task?.id}
          hidden={draft.task ? !draft.task.active : undefined}
          ref={node => { draft.ref.current = node; if (typeof ref === "function") ref(node); else if (ref) ref.current = node; }}
          className={cn(
            "fixed left-[50%] top-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-[600px] max-w-[calc(100vw-2rem)] translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-2xl border-2 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]",
            modalTheme.shellChromeClassName,
            className
          )}
          {...props}
          onFocusCapture={event => { draft.remember(); props.onFocusCapture?.(event); }}
          onPointerDownCapture={event => { draft.remember(); props.onPointerDownCapture?.(event); }}
          onInputCapture={event => { draft.changed(); props.onInputCapture?.(event); }}
          onChangeCapture={event => { draft.changed(); props.onChangeCapture?.(event); }}
          onClickCapture={event => { draft.click(event); if (!event.defaultPrevented) props.onClickCapture?.(event); }}
          onCloseAutoFocus={event => { if (draft.task?.requested) event.preventDefault(); else props.onCloseAutoFocus?.(event); }}
          style={{ ...modalTheme.shellStyle, ...style }}
          onPointerDownOutside={onPointerDownOutside}
          onInteractOutside={onInteractOutside}
          onEscapeKeyDown={event => {
            if (draft.task && !draft.task.canDismiss()) { event.preventDefault(); return; }
            onEscapeKeyDown?.(event);
          }}
        >
          <div
            aria-hidden
            className={bare ? modalTheme.accentHeaderClassName : "hidden"}
            style={bare ? { ...modalTheme.accentHeaderStyle, ...accentHeaderStyle } : undefined}
            data-testid={bare && accentHeaderStyle?.display !== "none" ? "modal-accent-header" : undefined}
          />
          {bare ? (
            children
          ) : (
            <DialogLogoContext.Provider value={ctxValue}>
              <ModalHeaderHostContext.Provider value={headerHost}>
                <AppModalHeader
                  accentHeaderStyle={accentHeaderStyle}
                  closeControl={
                    hideClose ? null : (
                      <DialogPrimitive.Close disabled={dismissDisabled} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-white opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-white/40 disabled:pointer-events-none">
                        <X className="h-4 w-4" />
                        <span className="sr-only">Close</span>
                      </DialogPrimitive.Close>
                    )
                  }
                  logo={customLogo}
                >
                  <div ref={setHeaderHost} />
                </AppModalHeader>
                <div
                  data-testid="modal-body"
                  className={cn(
                    "relative z-10 grid min-h-0 flex-1 gap-4 overflow-y-auto p-6",
                    modalTheme.bodyWrapperClassName,
                  )}
                  style={{ colorScheme: "dark" }}
                >
                  {children}
                </div>
              </ModalHeaderHostContext.Provider>
            </DialogLogoContext.Provider>
          )}
          <div className="modal-safe-footer gap-2">{footerContent ?? <>{!hasDismissAction(children) && <DialogPrimitive.Close asChild><ModalDismissButton label={dismissLabel} disabled={dismissDisabled} /></DialogPrimitive.Close>}{footerAction}</>}</div>
          {bare && !hideClose && (
            <DialogPrimitive.Close disabled={dismissDisabled} className="absolute right-4 top-4 z-30 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-white opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground">
              <X className="h-4 w-4" />
              <span className="sr-only">Close</span>
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </ModalThemeContext.Provider>
  )
  return (
    <DialogPortal forceMount={draft.task?.mounted || undefined}>
      {!hideOverlay && draft.task?.active !== false && <DialogOverlay />}
      {content}
    </DialogPortal>
  )
})
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => {
  const headerHost = React.useContext(ModalHeaderHostContext)
  const header = (
    <div
      className={cn(
        "flex flex-col space-y-1.5 text-left [&_[data-slot=dialog-description]]:!text-white/80 [&_[data-slot=dialog-title]]:!text-white",
        className
      )}
      {...props}
    />
  )
  const managedHeader = <DialogHeaderManagedContext.Provider value>{header}</DialogHeaderManagedContext.Provider>
  return headerHost ? createPortal(managedHeader, headerHost) : managedHeader
}
DialogHeader.displayName = "DialogHeader"

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "app-modal-actions flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
)
DialogFooter.displayName = "DialogFooter"

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => {
  const modalTheme = useModalTheme()
  const host = React.useContext(ModalHeaderHostContext)
  const managed = React.useContext(DialogHeaderManagedContext)
  const title = (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      ref={ref}
      className={cn(
        "text-lg font-semibold leading-none tracking-tight",
        modalTheme.titleClassName,
        className
      )}
      {...props}
    />
  )
  return host && !managed ? createPortal(title, host) : title
})
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => {
  const modalTheme = useModalTheme()
  const host = React.useContext(ModalHeaderHostContext)
  const managed = React.useContext(DialogHeaderManagedContext)
  const description = (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      ref={ref}
      className={cn("text-sm text-muted-foreground", modalTheme.descriptionClassName, className)}
      {...props}
    />
  )
  return host && !managed ? createPortal(description, host) : description
})
DialogDescription.displayName = DialogPrimitive.Description.displayName

interface DialogLogoHeaderProps {
  src?: string | null
  alt?: string
  fallbackName?: string | null
  "data-testid"?: string
}

/**
 * Per-modal logo override. Place this anywhere inside <DialogContent>
 * (typically at the top of children) to display a specific logo across
 * the modal's shared logo area instead of the logged-in entity's logo.
 *
 * The actual rendering is performed by the shared DialogLogoArea inside
 * DialogContent — this component only registers the logo via context, so
 * the standard sizing/centering rules always apply.
 */
function DialogLogoHeader({ src, alt, fallbackName, ...props }: DialogLogoHeaderProps) {
  const ctx = React.useContext(DialogLogoContext)
  const testId = props["data-testid"]
  // useLayoutEffect so the custom logo is registered before the browser
  // paints — avoids a brief flicker where the auto-detected entity logo
  // would otherwise render for one frame before being replaced.
  React.useLayoutEffect(() => {
    if (!ctx) return
    if (!src && !fallbackName) {
      ctx.setCustomLogo(null)
      return
    }
    ctx.setCustomLogo({ src, alt, fallbackName, testId })
    return () => ctx.setCustomLogo(null)
  }, [ctx, src, alt, fallbackName, testId])
  return null
}

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogLogoHeader,
}
