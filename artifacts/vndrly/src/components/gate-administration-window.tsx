import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import SphereBackButton from "./sphere-back-button";

/** Move the existing form, preserving unsaved inputs when fullscreen changes. */
export function GateAdministrationWindow({
  floating,
  open,
  onClose,
  children,
  es = false,
  primary,
}: {
  floating: boolean;
  open: boolean;
  onClose(): void;
  children: ReactNode;
  es?: boolean;
  primary: string;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const [position, setPosition] = useState({ left: 24, top: 88 });
  const [host] = useState(() => document.createElement("div"));
  useLayoutEffect(() => {
    host.style.setProperty("--brand-primary", primary);
    (floating ? document.body : anchor.current)?.appendChild(host);
    return () => host.remove();
  }, [floating, host, primary]);
  useLayoutEffect(() => {
    if (!floating || !open) return;
    const fit = () =>
      setPosition((p) => ({
        left: Math.max(
          8,
          Math.min(
            p.left,
            window.innerWidth - (windowRef.current?.offsetWidth ?? 0) - 8,
          ),
        ),
        top: Math.max(
          8,
          Math.min(
            p.top,
            window.innerHeight - (windowRef.current?.offsetHeight ?? 48) - 8,
          ),
        ),
      }));
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (windowRef.current) observer?.observe(windowRef.current);
    window.addEventListener("resize", fit);
    return () => { observer?.disconnect(); window.removeEventListener("resize", fit); };
  }, [floating, open]);
  return (
    <div ref={anchor} className="gate-map-support-cards">
      {createPortal(
        <div
          id="gate-administration"
          data-sitecom-administration-window
          data-floating={floating || undefined}
          ref={windowRef}
          hidden={!open}
          role={floating ? "dialog" : undefined}
          aria-label={
            floating
              ? es
                ? "Funciones administrativas"
                : "Administrative functions"
              : undefined
          }
          onKeyDown={(e) => {
            if (floating && open && e.key === "Escape") {
              e.stopPropagation();
              e.preventDefault();
              onClose();
            }
          }}
          style={
            floating
              ? {
                  display: open ? "flex" : "none",
                  flexDirection: "column",
                  position: "fixed",
                  ...position,
                  width: "min(560px, calc(100vw - 16px))",
                  maxHeight: "calc(100dvh - 16px)",
                  zIndex: 90,
                  background: "#242426",
                  border: "2px solid var(--brand-primary)",
                  borderRadius: 14,
                  boxShadow: "0 12px 40px #0009",
                  color: "#ececec",
                }
              : { display: open ? undefined : "none" }
          }
        >
          {floating && (
            <button
              type="button"
              style={{ position: "absolute", right: 8, top: 8, zIndex: 3 }}
              className="gate-presence-refresh"
              aria-label={
                es
                  ? "Cerrar funciones administrativas"
                  : "Close administrative functions"
              }
              onClick={onClose}
            >
              <SphereBackButton
                size={33}
                backStyle
                overlay={<X size={16.5} />}
              />
            </button>
          )}
          <div
            onPointerDown={(e) => {
              if (
                !floating ||
                !(e.target as HTMLElement).closest("[data-card-header-row]") ||
                (e.target as HTMLElement).closest(
                  "button,input,select,a,[role=combobox]",
                ) ||
                e.button !== 0
              )
                return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                id: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                ...position,
              };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              setPosition({
                left: Math.max(
                  8,
                  Math.min(
                    d.left + e.clientX - d.x,
                    window.innerWidth -
                      (windowRef.current?.offsetWidth ?? 0) -
                      8,
                  ),
                ),
                top: Math.max(
                  8,
                  Math.min(
                    d.top + e.clientY - d.y,
                    window.innerHeight -
                      (windowRef.current?.offsetHeight ?? 48) -
                      8,
                  ),
                ),
              });
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            style={
              floating
                ? { overflow: "auto", minHeight: 0, padding: 6 }
                : undefined
            }
          >
            {children}
          </div>
        </div>,
        host,
      )}
    </div>
  );
}
