import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

export function FullscreenAskV() {
  const { t } = useTranslation();
  const target = useRef<HTMLDivElement>(null);
  const drawerId = useId();
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent("vndrly-gate-map-askv", { detail: { target: target.current, open } }));
    return () => { window.dispatchEvent(new CustomEvent("vndrly-gate-map-askv", { detail: null })); };
  }, [open]);
  return <>
    <button type="button" className="gate-map-askv-toggle" aria-controls={drawerId} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? t("common.close", { defaultValue: "Close" }) + " Ask V" : "Ask V"}
    </button>
    <div id={drawerId} ref={target} hidden={!open} className="gate-map-askv-drawer" />
  </>;
}
