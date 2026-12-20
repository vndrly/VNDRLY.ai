import { TaskDialog, useOverlayDraft } from "./overlay-policy"
"use client"

import { ModalDismissButton } from "../modal-dismiss-button"
import * as React from "react"
import * as SheetPrimitive from "@radix-ui/react-dialog"
import { cva, type VariantProps } from "class-variance-authority"
import { X } from "lucide-react"
import { createPortal } from "react-dom"

import { AppModalHeader, APP_MODAL_HEADER_ICON_CLASSNAME } from "@/components/app-modal-header"
import { APP_MODAL_ALWAYS_DARK } from "@/components/app-modal-tokens"
import { ModalHeaderHostContext } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const Sheet = TaskDialog

const SheetTrigger = SheetPrimitive.Trigger

const SheetClose = SheetPrimitive.Close

const SheetPortal = SheetPrimitive.Portal

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    data-overlay-backdrop=""
    className={cn(
      "fixed inset-0 z-50 bg-black/80  data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
    ref={ref}
  />
))
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName

const sheetVariants = cva(
  "fixed z-50 flex flex-col max-h-[100dvh] overflow-hidden gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=open]:animate-in data-[state=closed]:animate-out",
  {
    variants: {
      side: {
        top: "inset-x-0 top-0 border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
        bottom:
          "inset-x-0 bottom-0 border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
        left: "inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm",
        right:
          "inset-y-0 right-0 h-full w-3/4 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm",
      },
    },
    defaultVariants: {
      side: "right",
    },
  }
)

interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetVariants> {
  /** Opt into modal chrome without changing navigation drawers. */
  modalChrome?: boolean
}

const SheetContent = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(({ side = "right", className, children, modalChrome = false, style, ...props }, ref) => {
  const [headerHost, setHeaderHost] = React.useState<HTMLDivElement | null>(null)
  const draft = useOverlayDraft(false)
  return (
    <SheetPortal forceMount={draft.task?.mounted || undefined}>
      {draft.task?.active !== false && <SheetOverlay />}
      <SheetPrimitive.Content
          data-app-modal-frame="sheet"
          data-admin-sheet-side={side}
          forceMount={draft.task?.mounted || undefined}
          data-overlay-task={draft.task?.id}
          hidden={draft.task ? !draft.task.active : undefined}
        ref={node => { draft.ref.current = node; if (typeof ref === "function") ref(node); else if (ref) ref.current = node; }}
        className={cn(
          sheetVariants({ side }),
          modalChrome && "app-branded-modal flex flex-col overflow-hidden !bg-[#242426] !p-0 text-[#ececec]",
          className,
        )}
        {...props}
          onFocusCapture={event => { draft.remember(); props.onFocusCapture?.(event); }}
          onPointerDownCapture={event => { draft.remember(); props.onPointerDownCapture?.(event); }}
          onInputCapture={event => { draft.changed(); props.onInputCapture?.(event); }}
          onChangeCapture={event => { draft.changed(); props.onChangeCapture?.(event); }}
          onClickCapture={event => { draft.click(event); if (!event.defaultPrevented) props.onClickCapture?.(event); }}
          onCloseAutoFocus={event => { if (draft.task?.requested) event.preventDefault(); else props.onCloseAutoFocus?.(event); }}
        style={modalChrome ? { ...APP_MODAL_ALWAYS_DARK.shellStyle, ...style } : style}
      >
        {modalChrome ? (
          <ModalHeaderHostContext.Provider value={headerHost}>
            <AppModalHeader
              closeControl={
                <SheetPrimitive.Close className={APP_MODAL_HEADER_ICON_CLASSNAME}>
                  <X className="h-4 w-4" />
                  <span className="sr-only">Close</span>
                </SheetPrimitive.Close>
              }
            >
              <div ref={setHeaderHost} />
            </AppModalHeader>
            <div
              className="min-h-0 flex-1 overflow-y-auto bg-transparent p-6 text-[#ececec]"
              data-testid="sheet-modal-body"
              style={{ colorScheme: "dark" }}
            >
              {children}
            </div>
          </ModalHeaderHostContext.Provider>
        ) : (
          <>
            <SheetPrimitive.Close className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-secondary">
              <X className="h-4 w-4" />
              <span className="sr-only">Close</span>
            </SheetPrimitive.Close>
            <div className="min-h-0 flex-1 overflow-y-auto pt-10">{children}</div>
          </>
        )}
        <div className="modal-safe-footer"><SheetPrimitive.Close asChild><ModalDismissButton /></SheetPrimitive.Close></div>
      </SheetPrimitive.Content>
    </SheetPortal>
  )
})
SheetContent.displayName = SheetPrimitive.Content.displayName

const SheetHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => {
  const headerHost = React.useContext(ModalHeaderHostContext)
  const header = (
    <div
      className={cn("flex flex-col space-y-2 text-center sm:text-left", className)}
      {...props}
    />
  )
  return headerHost ? createPortal(header, headerHost) : header
}
SheetHeader.displayName = "SheetHeader"

const SheetFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="sheet-footer"
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
)
SheetFooter.displayName = "SheetFooter"

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    data-slot="sheet-title"
    ref={ref}
    className={cn("text-lg font-semibold text-foreground", className)}
    {...props}
  />
))
SheetTitle.displayName = SheetPrimitive.Title.displayName

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    data-slot="sheet-description"
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
SheetDescription.displayName = SheetPrimitive.Description.displayName

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
