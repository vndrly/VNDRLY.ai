import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { MarketplaceJobOffer } from "@workspace/api-client-react";
import { Handshake } from "lucide-react";
import { useLocation } from "wouter";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import { useBrand } from "@/hooks/use-brand";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import JobOfferSummary from "./JobOfferSummary";
import { catalogRequest } from "./catalog-handshake-client";
import "./catalog-handshake.css";

type Offer = MarketplaceJobOffer;
export default function MarketplaceOffers({
  side,
  orgId,
}: {
  side: "partner" | "vendor";
  orgId: number;
}) {
  const { t } = useTranslation();
  const label = (key: string) => t(`catalogHandshake.${key}`);
  const brand = useBrand(),
    [, navigate] = useLocation(),
    qc = useQueryClient();
  const offers = useQuery({
    queryKey: ["marketplace-offers", side, orgId],
    queryFn: () =>
      catalogRequest<{ items: Offer[] }>(
        `/service-marketplace/${side}s/${orgId}/job-offers`,
      ),
    retry: false,
  });
  const [selected, setSelected] = useState<Offer | null>(null),
    [counter, setCounter] = useState(false),
    [price, setPrice] = useState(""),
    [conditions, setConditions] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const locked = useRef(false),
    operation = useRef<{ id: number; version: number; key: string } | null>(
      null,
    );
  useEffect(() => {
    const id = Number(
      new URLSearchParams(window.location.search).get("offerId"),
    );
    if (!Number.isSafeInteger(id) || id <= 0) return;
    let mounted = true;
    void catalogRequest<Offer>(`/service-marketplace/job-offers/${id}`)
      .then((offer) => {
        if (mounted) setSelected(offer);
      })
      .catch(() => {
        if (mounted) setError(true);
      });
    return () => {
      mounted = false;
    };
  }, [side, orgId]);
  const refresh = () => {
    void offers.refetch();
    void qc.invalidateQueries({ queryKey: ["master-service-catalog"] });
  };
  const close = () => {
    if (!locked.current) {
      setSelected(null);
      setCounter(false);
      setError(false);
    }
  };
  const run = async (action: string) => {
    if (!selected || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(false);
    try {
      let body: Record<string, unknown> = { version: selected.version };
      let key: string | undefined;
      if (action === "counter")
        body = { ...body, side, unitPrice: Number(price), conditions };
      if (action === "accept") {
        if (
          operation.current?.id !== selected.id ||
          operation.current?.version !== selected.version
        )
          operation.current = {
            id: selected.id,
            version: selected.version,
            key: crypto.randomUUID(),
          };
        key = operation.current.key;
      }
      const result = await catalogRequest<Offer & { ticketId?: number }>(
        `/service-marketplace/job-offers/${selected.id}/${action}`,
        body,
        "POST",
        key,
      );
      setCounter(false);
      if (result.ticketId) {
        setSelected(null);
        navigate(`/tickets/${result.ticketId}`);
      } else setSelected(result);
      refresh();
    } catch {
      setError(true);
      refresh();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const negotiation = selected?.commercialSnapshot.negotiation as
    | {
        awaiting?: string;
        turns?: {
          by: string;
          unitPrice: string;
          conditions: string;
          at: string;
        }[];
      }
    | undefined;
  const open =
    !!selected &&
    ["offered", "vendor_reviewing"].includes(selected.status) &&
    !!selected.expiresAt &&
    Date.parse(selected.expiresAt) > Date.now();
  return (
    <Card className="catalog-handshake">
      <CardHeader>
        <CardTitle>
          <Handshake size={18} />
          {label("offersTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {offers.isPending && <p role="status">{label("loading")}</p>}
        {offers.isError && (
          <p role="alert">
            {label("loadError")}{" "}
            <button onClick={() => refresh()}>{label("retry")}</button>
          </p>
        )}
        {offers.data?.items?.length === 0 && (
          <p className="text-sm text-muted-foreground">{label("noOffers")}</p>
        )}
        {offers.data?.items?.map((offer) => (
          <div key={offer.id} className="offer-summary">
            <div>
              <strong>
                #{offer.id} · {t(`jobOffers.status.${offer.status}`)}
              </strong>
              <p className="text-sm">{offer.scope}</p>
              {offer.status === "accepted" && (
                <p className="text-xs text-green-400">
                  {label("serviceApproval")}
                </p>
              )}
            </div>
            <button
              className="vendor-mini-card-button"
              onClick={async () => {
                try {
                  setSelected(
                    await catalogRequest(
                      `/service-marketplace/job-offers/${offer.id}`,
                    ),
                  );
                  setError(false);
                } catch {
                  setError(true);
                }
              }}
            >
              {label("review")}
            </button>
          </div>
        ))}
        {error && !selected && <p role="alert">{label("changed")}</p>}
        <Dialog
          open={!!selected}
          onOpenChange={(value) => {
            if (!value) close();
          }}
        >
          <VendorEditFlyout
            title={label("reviewOffer")}
            logoSrc={brand.logoSquareUrl || brand.logoUrl || undefined}
            logoAlt={`${brand.name} logo`}
            onClose={close}
          >
            {selected && (
              <div className="catalog-handshake space-y-3">
                <JobOfferSummary offer={selected} />
                {selected.status === "accepted" && (
                  <>
                    <p className="text-green-400">{label("serviceApproval")}</p>
                    <a href={`/tickets/${selected.createdTicketId}`}>
                      {t("jobOffers.openTicket")}
                    </a>
                  </>
                )}
                {negotiation?.turns?.length && (
                  <details>
                    <summary>{label("negotiationHistory")}</summary>
                    {negotiation.turns.map((turn, i) => (
                      <p key={i} className="text-xs">
                        {turn.by} · {turn.unitPrice} · {turn.conditions} ·{" "}
                        {new Date(turn.at).toLocaleString()}
                      </p>
                    ))}
                  </details>
                )}
                {negotiation?.awaiting === "partner" && (
                  <p>{label("awaitingPartner")}</p>
                )}
                {counter && (
                  <div className="grid gap-2">
                    <label>
                      {label("counterPrice")}
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </label>
                    <label>
                      {label("conditions")}
                      <Textarea
                        maxLength={2000}
                        value={conditions}
                        onChange={(e) => setConditions(e.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="vendor-mini-card-button"
                      disabled={
                        busy ||
                        !price.trim() ||
                        !Number.isFinite(Number(price)) ||
                        Number(price) < 0
                      }
                      onClick={() => void run("counter")}
                    >
                      {label("sendCounter")}
                    </button>
                  </div>
                )}
                {error && <p role="alert">{label("changed")}</p>}
                <div className="flex flex-wrap gap-2">
                  {open &&
                    side === "vendor" &&
                    negotiation?.awaiting !== "partner" && (
                      <button
                        className="vendor-mini-card-button"
                        disabled={busy}
                        onClick={() => void run("accept")}
                      >
                        {t("jobOffers.accept")}
                      </button>
                    )}
                  {open &&
                    side === "partner" &&
                    negotiation?.awaiting === "partner" && (
                      <button
                        className="vendor-mini-card-button"
                        disabled={busy}
                        onClick={() => void run("approve-counter")}
                      >
                        {label("approveCounter")}
                      </button>
                    )}
                  {open && (
                    <button
                      className="vendor-mini-card-button"
                      disabled={busy}
                      onClick={() => {
                        setPrice(String(selected.commercialSnapshot.unitPrice));
                        setConditions(
                          String(
                            selected.commercialSnapshot.commercialConditions ??
                              "",
                          ),
                        );
                        setCounter(!counter);
                      }}
                    >
                      {label("counter")}
                    </button>
                  )}
                  {open && (
                    <button
                      className="vendor-mini-card-button"
                      disabled={busy}
                      onClick={() =>
                        void run(side === "partner" ? "withdraw" : "decline")
                      }
                    >
                      {t(
                        `jobOffers.${side === "partner" ? "withdraw" : "decline"}`,
                      )}
                    </button>
                  )}
                  {side === "partner" && selected.status === "draft" && (
                    <button
                      className="vendor-mini-card-button"
                      disabled={busy}
                      onClick={() => void run("send")}
                    >
                      {label("sendOffer")}
                    </button>
                  )}
                  <button
                    className="vendor-mini-card-button"
                    disabled={busy}
                    onClick={close}
                  >
                    {label("close")}
                  </button>
                </div>
              </div>
            )}
          </VendorEditFlyout>
        </Dialog>
      </CardContent>
    </Card>
  );
}
