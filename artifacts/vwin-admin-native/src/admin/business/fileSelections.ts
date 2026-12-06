import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  pickFile,
  releaseSelection,
  cropImage,
  type FileSelection,
} from "../../shared/context";

/** A selection is an opaque host lease, not a path or an uploaded document.
 * Failed operations keep their lease until retry, replacement or explicit
 * discard. HTTP upload success alone never consumes a selection. */
export function useFileSelections(active = true) {
  const selections = useRef(new Map<string, FileSelection>());
  const alive = useRef(true),
    currentActive = useRef(active);
  currentActive.current = active;
  const release = useCallback(async (slot: string) => {
    const file = selections.current.get(slot);
    if (!file) return;
    selections.current.delete(slot);
    await releaseSelection(file.selectionId).catch(() => {});
  }, []);
  const clear = useCallback(async () => {
    const files = [
      ...new Set(
        [...selections.current.values()].map((file) => file.selectionId),
      ),
    ];
    selections.current.clear();
    await Promise.allSettled(files.map((id) => releaseSelection(id)));
  }, []);
  const adopt = useCallback(
    async (slot: string, file: FileSelection) => {
      if (!alive.current || !currentActive.current) {
        await releaseSelection(file.selectionId).catch(() => {});
        throw Error("The file form closed before the selection completed.");
      }
      const prior = selections.current.get(slot);
      if (prior && prior.selectionId !== file.selectionId) await release(slot);
      selections.current.set(slot, file);
      return file;
    },
    [release],
  );
  const pick = useCallback(
    async (
      slot: string,
      kind = "file",
      options: Record<string, unknown> = {},
    ) => {
      const file = await pickFile(kind, options);
      return file ? adopt(slot, file) : null;
    },
    [adopt],
  );
  const crop = useCallback(
    async (
      slot: string,
      sourceId: string,
      rect: { x: number; y: number; width: number; height: number },
    ) => adopt(slot, await cropImage(sourceId, rect)),
    [adopt],
  );
  const complete = useCallback(async (selectionId: string) => {
    let found = false;
    for (const [slot, file] of selections.current)
      if (file.selectionId === selectionId) {
        found = true;
        selections.current.delete(slot);
      }
    if (found) await releaseSelection(selectionId).catch(() => {});
  }, []);
  const assertCurrent = useCallback((selectionId: string) => {
    if (
      !alive.current ||
      !currentActive.current ||
      ![...selections.current.values()].some(
        (file) => file.selectionId === selectionId,
      )
    )
      throw Error(
        "The file form closed or the selected file changed. No further upload action was sent.",
      );
  }, []);
  useEffect(() => {
    if (!active) void clear();
  }, [active, clear]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void clear();
    };
  }, [clear]);
  return useMemo(
    () => ({ pick, crop, complete, release, clear, assertCurrent }),
    [pick, crop, complete, release, clear, assertCurrent],
  );
}
