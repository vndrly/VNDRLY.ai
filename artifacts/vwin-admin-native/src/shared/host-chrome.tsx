import React, { createContext, useContext, type ReactNode } from "react";

export const HostChrome = createContext<{ left?: ReactNode; right?: ReactNode }>({});
export function useHostChrome() {
  return useContext(HostChrome);
}

/** iOS supplies the website ticket map. Desktop keeps the recorded static map. */
export const WebsiteTicketMap = createContext<((ticketId: number) => ReactNode) | null>(null);
