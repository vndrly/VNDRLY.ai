import { useEffect, useMemo, useState, type ButtonHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { AppModalHeader, APP_MODAL_HEADER_ICON_CLASSNAME } from "@/components/app-modal-header";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useBrand } from "@/hooks/use-brand";
import { portalDisplayLogo } from "@/lib/portal-branding";
import { VNDRLY_LOGO_SQUARE } from "@/lib/vndrly-brand-assets";
import {
  NOTIFICATIONS_MODAL_DARK,
  type NotificationsModalTheme,
} from "@/components/notifications-modal-tokens";
import {
  parseTicketIdFromNotificationLink,
  ticketSendToApi,
  type SendToGroupId,
  type SendToRecipientGroups,
} from "@/lib/ticket-send-to-api";
import {
  recipientDetail,
  recipientHeadline,
  recipientRole,
  selectedRecipientUserIds,
  sendToRowKey,
} from "@/lib/send-to-display";
import type { NotificationRow } from "@/lib/notifications-api";
import "./notification-send-to-dialog.css";

export type AssistantShareContext = {
  messageId: number;
  previewTitle: string;
  previewBody: string;
  ticketId: number | null;
  pagePath: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notification?: NotificationRow | null;
  typeLabel?: string;
  assistantShare?: AssistantShareContext | null;
};

const GROUP_LABEL_KEYS: Record<SendToGroupId, string> = {
  on_ticket: "notifications.sendToGroups.onTicket",
  vendor_poc_field: "notifications.sendToGroups.vendorPocField",
  vendor_poc_office: "notifications.sendToGroups.vendorPocOffice",
  vendor_office: "notifications.sendToGroups.vendorOffice",
  partner_poc_operations: "notifications.sendToGroups.partnerPocOperations",
  partner_poc_ap: "notifications.sendToGroups.partnerPocAp",
  partner_office: "notifications.sendToGroups.partnerOffice",
  field_crew: "notifications.sendToGroups.fieldCrew",
  vndrly_office: "notifications.sendToGroups.vndrlyOffice",
};

type FooterPillTone = "cancel" | "submit";

function footerPillClass(theme: NotificationsModalTheme, tone: FooterPillTone) {
  if (tone === "cancel") return theme.flatActionGreyHoverRedClassName;
  return theme.flatActionGreyHoverBlueClassName;
}

function ModalFooterPill({
  theme,
  tone,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  theme: NotificationsModalTheme;
  tone: FooterPillTone;
}) {
  return (
    <button
      type="button"
      className={cn(theme.flatActionBaseClassName, footerPillClass(theme, tone), className)}
      {...props}
    />
  );
}

function sendToRecipientsErrorMessage(err: unknown, t: (key: string) => string): string {
  const status = (err as { status?: number } | null)?.status;
  if (status === 404) return t("notifications.sendToApiStale");
  const data = (err as { data?: { code?: string } } | null)?.data;
  const code = data?.code;
  if (code === "send_to.forbidden") return t("notifications.sendToForbidden");
  if (code === "send_to.no_ticket") return t("notifications.sendToNoTicket");
  if (code === "notification.not_found") return t("notifications.sendToNotificationMissing");
  if (code === "auth.required" || code === "auth.not_authenticated" || code === "auth.unauthenticated") {
    return t("notifications.sendToAuthRequired");
  }
  if (code === "auth.session_invalidated") {
    return t("notifications.sendToSessionExpired");
  }
  return t("notifications.sendToLoadFailed");
}

export default function NotificationSendToDialog({
  open,
  onOpenChange,
  notification = null,
  typeLabel,
  assistantShare = null,
}: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const brand = useBrand();
  const modalTheme = NOTIFICATIONS_MODAL_DARK;
  const displayLogo = portalDisplayLogo(brand, VNDRLY_LOGO_SQUARE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");

  const ticketId =
    assistantShare?.ticketId ??
    (notification?.link ? parseTicketIdFromNotificationLink(notification.link) : null);
  const hasSendContext = assistantShare != null || ticketId !== null;

  const recipientsQuery = useQuery({
    queryKey: [
      "send-to-recipients",
      assistantShare?.messageId ?? notification?.id,
      ticketId,
      assistantShare ? "assistant" : "notification",
    ],
    queryFn: async () => {
      if (assistantShare) {
        return ticketSendToApi.listRecipientsForAssistantMessage(
          assistantShare.messageId,
          assistantShare.ticketId,
        );
      }
      if (!notification) return null;
      if (notification.id && ticketId) {
        return ticketSendToApi.listRecipientsForNotification(notification.id);
      }
      if (ticketId) {
        const res = await ticketSendToApi.listRecipientsForTicket(ticketId);
        return { ticketId, groups: res.groups };
      }
      return null;
    },
    enabled: open && hasSendContext && (assistantShare != null || !!notification),
  });

  useEffect(() => {
    if (!open) {
      setSelected(new Set());
      setMessage("");
    }
  }, [open]);

  const groups: SendToRecipientGroups = recipientsQuery.data?.groups ?? [];

  const allRecipients = useMemo(
    () => groups.flatMap((g) => g.recipients),
    [groups],
  );

  const toggle = (rowKey: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const recipientUserIds = useMemo(
    () => selectedRecipientUserIds(selected),
    [selected],
  );

  const send = useMutation({
    mutationFn: async () => {
      const recipientUserIds = selectedRecipientUserIds(selected);
      const payload = {
        recipientUserIds,
        message: message.trim() || null,
      };
      if (assistantShare) {
        return ticketSendToApi.sendFromAssistantMessage(assistantShare.messageId, {
          ...payload,
          ticketId: assistantShare.ticketId,
          pagePath: assistantShare.pagePath,
        });
      }
      if (!notification) throw new Error("No notification");
      if (notification.id) {
        return ticketSendToApi.sendFromNotification(notification.id, payload);
      }
      if (ticketId) {
        return ticketSendToApi.sendFromTicket(ticketId, {
          ...payload,
          sourceTitle: notification.title,
          sourceBody: notification.body ?? undefined,
        });
      }
      throw new Error("No ticket link");
    },
    onSuccess: (result) => {
      toast({
        title: t("notifications.sendToSuccess", { count: result.notifiedCount }),
        description: t("notifications.sendToCoopNote"),
      });
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg =
        (err instanceof Error && err.message) || t("notifications.sendToFailed");
      toast({ title: msg, variant: "destructive" });
    },
  });

  const canSend =
    recipientUserIds.length > 0 && !send.isPending && !recipientsQuery.isLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent bare hideClose accentHeaderStyle={{ display: "none" }} className={cn(modalTheme.shellClassName, "send-to-dialog")} data-testid="dialog-send-to">
        <div className="send-to-layout">
          <AppModalHeader
            closeControl={
              <DialogClose asChild>
                <button type="button" className={APP_MODAL_HEADER_ICON_CLASSNAME} aria-label="Close send dialog">
                  <X className="h-4 w-4" />
                </button>
              </DialogClose>
            }
            logo={{
              src: displayLogo,
              alt: brand.name ? `${brand.name} logo` : "VNDRLY logo",
              testId: "dialog-send-to-logo",
            }}
            title={<DialogTitle className={modalTheme.titleClassName}>{t("notifications.sendToTitle")}</DialogTitle>}
          />

          <div className={cn("send-to-body", modalTheme.bodySurfaceClassName)}>
            {!hasSendContext ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">{t("notifications.sendToNoTicket")}</p>
            ) : recipientsQuery.isLoading || recipientsQuery.isFetching ? (
              <div className="flex items-center justify-center px-4 py-8 text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t("notifications.loading")}
              </div>
            ) : recipientsQuery.isError ? (
              <div className="space-y-3 px-4 py-4 text-center">
                <p className="text-sm text-muted-foreground">
                  {sendToRecipientsErrorMessage(recipientsQuery.error, t)}
                </p>
                <ModalFooterPill
                  theme={modalTheme}
                  tone="submit"
                  onClick={() => {
                    void recipientsQuery.refetch();
                  }}
                  data-testid="send-to-retry"
                >
                  {t("common.refresh")}
                </ModalFooterPill>
              </div>
            ) : allRecipients.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">{t("notifications.sendToEmpty")}</p>
            ) : (
              <div className="send-to-sections">
                <p className="px-4 pt-3 text-xs text-muted-foreground">{t("notifications.sendToCoopNote")}</p>
                {assistantShare ? (
                  <div className="send-to-preview">
                    <p className="mb-1 font-medium uppercase tracking-wide text-muted-foreground">
                      {t("notifications.sendToAskVPreviewLabel")}
                    </p>
                    <p className="font-medium">{assistantShare.previewTitle}</p>
                    <p className="mt-1 text-muted-foreground">{assistantShare.previewBody}</p>
                  </div>
                ) : notification?.title ? (
                  <div className="send-to-preview">
                    {typeLabel ? (
                      <p className="mb-1 font-medium uppercase tracking-wide text-muted-foreground">
                        {typeLabel}
                      </p>
                    ) : null}
                    <p className="font-medium">{notification.title}</p>
                    {notification.body ? (
                      <p className="mt-1 text-muted-foreground">{notification.body}</p>
                    ) : null}
                  </div>
                ) : null}

                {groups.map((group) => (
                  <div key={group.id} className="send-to-group">
                    <p className="mb-2 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {t(GROUP_LABEL_KEYS[group.id])}
                    </p>
                    <ul>
                      {group.recipients.map((r) => {
                        const rowKey = sendToRowKey(group.id, r.userId);
                        const checked = selected.has(rowKey);
                        return (
                          <li key={rowKey}>
                            <label
                              className={cn(
                                "send-to-recipient",
                                modalTheme.rowHoverClassName,
                                checked && modalTheme.rowSelectedClassName,
                              )}
                            >
                              <Checkbox
                                className="mt-0.5"
                                checked={checked}
                                onCheckedChange={() => toggle(rowKey)}
                                data-testid={`send-to-recipient-${rowKey}`}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium">
                                  {recipientHeadline(r)}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {recipientDetail(r)}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {recipientRole(r)}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}

                <div className="send-to-message-field">
                  <Label htmlFor="send-to-message">{t("notifications.sendToMessageLabel")}</Label>
                  <Textarea
                    id="send-to-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value.slice(0, 500))}
                    placeholder={t("notifications.sendToMessagePlaceholder")}
                    className="mt-1.5 min-h-[72px] bg-background"
                    data-testid="send-to-message"
                  />
                </div>
              </div>
            )}
          </div>

          <div
            className={cn(
              "send-to-footer",
              modalTheme.sectionBorderClassName,
              modalTheme.bodySurfaceClassName,
            )}
          >
            <ModalFooterPill
              theme={modalTheme}
              tone="cancel"
              onClick={() => onOpenChange(false)}
              data-testid="send-to-cancel"
            >
              {t("common.cancel")}
            </ModalFooterPill>
            <ModalFooterPill
              theme={modalTheme}
              tone="submit"
              disabled={!canSend}
              className={cn(!canSend && "pointer-events-none opacity-50")}
              onClick={() => send.mutate()}
              data-testid="send-to-submit"
            >
              {send.isPending ? (
                <>
                  <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />
                  {t("notifications.sendToSending")}
                </>
              ) : (
                t("notifications.sendToSubmit", { count: recipientUserIds.length })
              )}
            </ModalFooterPill>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
