import { TaskDialog, OverlayTaskContext } from "./overlay-policy";
import { ModalDismissButton } from "../modal-dismiss-button"
import { X } from "lucide-react"
import * as React from "react"
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { createPortal } from "react-dom"

import { AppModalHeader } from "@/components/app-modal-header"
import { cn } from "@/lib/utils"
import { APP_MODAL_ALWAYS_DARK } from "@/components/app-modal-tokens"
import { buttonVariants } from "@/components/ui/button"
import { ModalHeaderHostContext } from "@/components/ui/dialog"

const AlertFooterHostContext = React.createContext<HTMLDivElement | null>(null)
function findCancel(children: React.ReactNode): React.ReactElement<{ disabled?: boolean }> | undefined {
  for (const child of React.Children.toArray(children)) {
    if (!React.isValidElement<{ children?: React.ReactNode; disabled?: boolean }>(child)) continue
    if (child.type === AlertDialogCancel) return child
    const nested = findCancel(child.props.children)
    if (nested) return nested
  }
  return undefined
}
const AlertDialog = (props: React.ComponentProps<typeof AlertDialogPrimitive.Root>) => <TaskDialog {...props} primitive={AlertDialogPrimitive.Root} confirmation />

const AlertDialogTrigger = AlertDialogPrimitive.Trigger

const AlertDialogPortal = AlertDialogPrimitive.Portal

const AlertDialogOverlay = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Overlay
    data-overlay-backdrop=""
    className={cn(
      "fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
    ref={ref}
  />
))
AlertDialogOverlay.displayName = AlertDialogPrimitive.Overlay.displayName

const AlertDialogContent = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content>
>(({ className, children, ...props }, ref) => {
  const task = React.useContext(OverlayTaskContext)
  const cancel = findCancel(children)
  const [footerHost, setFooterHost] = React.useState<HTMLDivElement | null>(null)
  const modalTheme = APP_MODAL_ALWAYS_DARK
  const [headerHost, setHeaderHost] = React.useState<HTMLDivElement | null>(null)

  return (
    <AlertDialogPortal forceMount={task?.mounted || undefined}>
      {task?.active !== false && <AlertDialogOverlay />}
      <AlertDialogPrimitive.Content
        data-app-modal-frame="dialog"
        forceMount={task?.mounted || undefined}
        data-overlay-task={task?.id}
        hidden={task ? !task.active : undefined}
        ref={ref}
        className={cn(
          "fixed left-[50%] top-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-full max-w-lg translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-2xl border-2 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]",
          modalTheme.shellChromeClassName,
          className
        )}
        {...props}
        style={{ ...modalTheme.shellStyle, ...props.style }}
      >
        <AlertFooterHostContext.Provider value={footerHost}>
        <ModalHeaderHostContext.Provider value={headerHost}>
          <AppModalHeader closeControl={<AlertDialogPrimitive.Cancel disabled={cancel?.props.disabled} className="inline-flex h-11 w-11 items-center justify-center" aria-label="Close"><X size={20} /></AlertDialogPrimitive.Cancel>}>
            <div ref={setHeaderHost} />
          </AppModalHeader>
          <div
            className={cn("grid min-h-0 gap-4 overflow-y-auto p-6", modalTheme.bodyWrapperClassName)}
            data-testid="modal-body"
            style={{ colorScheme: "dark" }}
          >
            {children}
          </div>
        </ModalHeaderHostContext.Provider>
        <div className="modal-safe-footer" ref={setFooterHost}>{!cancel && <AlertDialogPrimitive.Cancel asChild><ModalDismissButton /></AlertDialogPrimitive.Cancel>}</div>
        </AlertFooterHostContext.Provider>
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  )
})
AlertDialogContent.displayName = AlertDialogPrimitive.Content.displayName

const AlertDialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => {
  const headerHost = React.useContext(ModalHeaderHostContext)
  const header = (
    <div
      className={cn(
        "flex flex-col space-y-2 text-left [&_[data-slot=alert-dialog-description]]:!text-white/80 [&_[data-slot=alert-dialog-title]]:!text-white",
        className
      )}
      {...props}
    />
  )
  return headerHost ? createPortal(header, headerHost) : header
}
AlertDialogHeader.displayName = "AlertDialogHeader"

const AlertDialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => {
  const host = React.useContext(AlertFooterHostContext)
  const footer = <div
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
  return host ? createPortal(footer, host) : footer
}
AlertDialogFooter.displayName = "AlertDialogFooter"

const AlertDialogTitle = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>
>(({ className, ...props }, ref) => {
  const modalTheme = APP_MODAL_ALWAYS_DARK
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      ref={ref}
      className={cn("text-lg font-semibold", modalTheme.titleClassName, className)}
      {...props}
    />
  )
})
AlertDialogTitle.displayName = AlertDialogPrimitive.Title.displayName

const AlertDialogDescription = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>
>(({ className, ...props }, ref) => {
  const modalTheme = APP_MODAL_ALWAYS_DARK
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      ref={ref}
      className={cn("text-sm text-muted-foreground", modalTheme.descriptionClassName, className)}
      {...props}
    />
  )
})
AlertDialogDescription.displayName = AlertDialogPrimitive.Description.displayName

const AlertDialogAction = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Action>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Action>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Action
    ref={ref}
    className={cn(buttonVariants(), className)}
    {...props}
  />
))
AlertDialogAction.displayName = AlertDialogPrimitive.Action.displayName

const AlertDialogCancel = React.forwardRef<
  React.ElementRef<typeof AlertDialogPrimitive.Cancel>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Cancel>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Cancel
    ref={ref}
    className={cn(
      buttonVariants({ variant: "outline" }),
      "mt-2 sm:mt-0",
      className
    )}
    {...props}
  />
))
AlertDialogCancel.displayName = AlertDialogPrimitive.Cancel.displayName

export {
  AlertDialog,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
}
