import { UserRound, X } from "lucide-react";
import type { ReactNode } from "react";

import { AppModalHeader, APP_MODAL_HEADER_ICON_CLASSNAME } from "@/components/app-modal-header";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useBrand } from "@/hooks/use-brand";
import { cn } from "@/lib/utils";

export const EMPLOYEE_DIALOG_HEADER_STYLE = {
  position: "absolute",
  inset: "0 0 auto 0",
  width: "100%",
  height: 118,
  zIndex: 0,
  backgroundSize: "100% auto",
  WebkitMaskImage: "linear-gradient(to bottom, black 0%, black 55%, transparent 100%)",
  maskImage: "linear-gradient(to bottom, black 0%, black 55%, transparent 100%)",
} as const;

export default function EmployeeDialogContent({
  title,
  description,
  children,
  className,
  testId,
  appearance: _appearance = "dark",
  footerAction,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
  appearance?: "light" | "dark";
  footerAction?: ReactNode;
}) {
  const brand = useBrand();

  return (
    <DialogContent
      bare
      hideClose
      accentHeaderStyle={{ display: "none" }}
      className={className}
      data-testid={testId}
      footerAction={footerAction}
    >
      <AppModalHeader
        closeControl={
          <DialogClose asChild>
            <button
              type="button"
              className={APP_MODAL_HEADER_ICON_CLASSNAME}
              aria-label="Close"
              data-testid="employee-dialog-close"
            >
              <X className="h-4 w-4" />
            </button>
          </DialogClose>
        }
        description={description ? <DialogDescription>{description}</DialogDescription> : null}
        icon={UserRound}
        iconColor={brand.primary}
        logo={{ testId: "employee-dialog-logo" }}
        testId="employee-dialog-header"
        title={<DialogTitle>{title}</DialogTitle>}
      />
      <div
        className={cn(
          "min-w-0 max-w-full [&>*]:min-w-0 [&>*]:max-w-full [&_input]:min-w-0 [&_input]:max-w-full [&_textarea]:min-w-0 [&_textarea]:max-w-full [&_[role=combobox]]:min-w-0 [&_[role=combobox]]:max-w-full",
          [
            "relative z-10 grid min-h-0 flex-1 gap-4 overflow-y-auto bg-[#242426] p-4 text-[#ececec]",
            "[&_input]:!min-h-11 [&_input]:!rounded-full [&_input]:!border [&_input]:!border-[var(--brand-primary)] [&_input]:!bg-[#303034] [&_input]:!text-[#ececec]",
            "[&_[role=combobox]]:!min-h-11 [&_[role=combobox]]:!rounded-full [&_[role=combobox]]:!border [&_[role=combobox]]:!border-[var(--brand-primary)] [&_[role=combobox]]:!bg-[#303034] [&_[role=combobox]]:!text-[#ececec]",
          ],
        )}
        style={{ colorScheme: "dark" }}
        data-testid="employee-dialog-body"
      >
        {children}
      </div>
    </DialogContent>
  );
}
