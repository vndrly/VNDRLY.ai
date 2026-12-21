import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { BookOpen, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { catalogRequest } from "./catalog-handshake-client";
import "./catalog-handshake.css";

type Choice = {
  selected: boolean;
  unitPrice: string;
  unit: string;
  currency: string;
  capacity: number;
};
type Service = {
  id: number;
  name: string;
  definition: string;
  category: string;
  aliases: string[];
  selections: {
    id: number;
    active: boolean;
    rate: { unitPrice: number; unit: string; currency: string } | null;
    capacity: number;
  }[];
};
export default function MasterServiceCatalog({
  vendorId,
}: {
  vendorId: number;
}) {
  const { t } = useTranslation();
  const label = (key: string) => t(`catalogHandshake.${key}`);
  const [search, setSearch] = useState("");
  const [changes, setChanges] = useState<Record<number, Choice>>({});
  const [saved, setSaved] = useState(false);
  const qc = useQueryClient();
  const rows = useQuery({
    queryKey: ["master-service-catalog", vendorId],
    queryFn: () =>
      catalogRequest<{ items: Service[] }>(
        `/service-catalog?vendorId=${vendorId}`,
      ),
    retry: false,
  });
  const choice = (row: Service): Choice =>
    changes[row.id] ?? {
      selected: row.selections.some((c) => c.active),
      unitPrice: String(row.selections[0]?.rate?.unitPrice ?? ""),
      unit: row.selections[0]?.rate?.unit ?? "per_hour",
      currency: row.selections[0]?.rate?.currency ?? "USD",
      capacity: row.selections[0]?.capacity ?? 1,
    };
  const update = (row: Service, value: Partial<Choice>) => {
    setSaved(false);
    setChanges((prev) => ({ ...prev, [row.id]: { ...choice(row), ...value } }));
  };
  const save = useMutation({
    mutationFn: async () => {
      // Each row commits independently. Remove successful drafts immediately so a
      // failed later row can be retried without silently resubmitting everything.
      for (const [id, value] of Object.entries(changes)) {
        if (
          value.selected &&
          (!value.unitPrice.trim() ||
            !Number.isFinite(Number(value.unitPrice)) ||
            Number(value.unitPrice) < 0)
        )
          throw new Error(label("priceRequired"));
        await catalogRequest(
          `/vendors/${vendorId}/service-catalog/${id}`,
          { ...value, unitPrice: Number(value.unitPrice || 0) },
          "PUT",
        );
        setChanges((prev) => {
          const next = { ...prev };
          delete next[Number(id)];
          return next;
        });
      }
    },
    onSuccess: () => {
      setSaved(true);
      void qc.invalidateQueries({
        queryKey: ["master-service-catalog", vendorId],
      });
      void qc.invalidateQueries({ queryKey: ["vendor-work-types", vendorId] });
      void qc.invalidateQueries({
        queryKey: ["vendor-services-pricing", vendorId],
      });
      void qc.invalidateQueries({
        predicate: (query) =>
          typeof query.queryKey[0] === "string" &&
          query.queryKey[0].startsWith("/api/service-marketplace/"),
      });
    },
  });
  const words = search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const visible = (rows.data?.items ?? []).filter((row) =>
    words.every((word) =>
      `${row.name} ${row.definition} ${row.category} ${row.aliases.join(" ")}`
        .toLocaleLowerCase()
        .includes(word),
    ),
  );
  return (
    <Card className="catalog-handshake" data-testid="master-service-catalog">
      <CardHeader>
        <CardTitle>
          <BookOpen size={18} />
          {label("masterTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2 items-center">
          <Search size={16} />
          <Input
            aria-label={label("search")}
            placeholder={label("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {rows.isPending && <p role="status">{label("loading")}</p>}
        {rows.isError && (
          <p role="alert">
            {label("loadError")}{" "}
            <button onClick={() => void rows.refetch()}>
              {label("retry")}
            </button>
          </p>
        )}
        {visible.map((row) => {
          const value = choice(row);
          return (
            <details
              key={row.id}
              className="catalog-service-row"
              open={search ? true : undefined}
            >
              <summary>
                <label onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={value.selected}
                    disabled={save.isPending}
                    onChange={(e) =>
                      update(row, { selected: e.target.checked })
                    }
                  />
                  <strong>{row.name}</strong>
                </label>
                <span>{row.category}</span>
              </summary>
              <p>{row.definition}</p>
              {row.aliases.filter((alias) => alias !== row.name).length > 0 && (
                <p className="text-muted-foreground">
                  {row.aliases
                    .filter((alias) => alias !== row.name)
                    .join(" · ")}
                </p>
              )}
              {value.selected && (
                <div className="catalog-rate-fields">
                  <label>
                    {label("price")}
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={value.unitPrice}
                      disabled={save.isPending}
                      onChange={(e) =>
                        update(row, { unitPrice: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    {label("unit")}
                    <select
                      value={value.unit}
                      disabled={save.isPending}
                      onChange={(e) => update(row, { unit: e.target.value })}
                    >
                      {["per_hour", "per_day", "per_job", "lump_sum"].map(
                        (unit) => (
                          <option key={unit} value={unit}>
                            {label(unit)}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    {label("capacity")}
                    <Input
                      type="number"
                      min="1"
                      value={value.capacity}
                      disabled={save.isPending}
                      onChange={(e) =>
                        update(row, { capacity: Number(e.target.value) })
                      }
                    />
                  </label>
                </div>
              )}
            </details>
          );
        })}
        {!rows.isPending && !rows.isError && visible.length === 0 && (
          <p>{label("noMatches")}</p>
        )}
        {save.error && <p role="alert">{save.error.message}</p>}
        {saved && <p role="status">{label("saved")}</p>}
        <button
          type="button"
          className="vendor-mini-card-button"
          disabled={save.isPending || !Object.keys(changes).length}
          onClick={() => save.mutate()}
        >
          {label(save.isPending ? "saving" : "save")}
        </button>
      </CardContent>
    </Card>
  );
}
