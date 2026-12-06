# V/Win React Native Admin Implementation Plan

> **For agentic workers:** Execute the independently owned host, business-card and operational-card tasks below, then integrate and verify the actual Windows build.

**Goal:** Recreate the current web Admin section's cards and formatting in actual React Native for Windows inside V/Win.

**Architecture:** Keep the existing V/Win shell, Consult V, Work Hub, Gate, media and session store. Replace only Admin content with a Fabric React Native Windows child surface. Its authenticated native bridge delegates scoped API, file and desktop actions to the existing host without exposing session tokens or replacing the user's saved account.

**Tech Stack:** Maintained React Native Windows Fabric and matching React Native/React, native Win32 hosting, existing WPF shell and API. The exact toolchain is checked against Microsoft's current requirements before building.

**Spec:** The user's selected framework and subsequent correction: “just do the admin section and try to keep formatting as well, we lost a lot.” Current web TSX/CSS and the supplied Vendor Profile comparison are the design reference. The rejected flattened WPF pages are not the visual reference.

## Global Constraints

- Admin only. Preserve all other V/Win sections and the iOS Admin stand-in.
- Preserve card order, grouping, panel/tab controls, logo/image rendering, headings/icons, colors, typography, spacing, form layout and actual actions. Never render a raw response-property dump or substitute a WebView page.
- Keep current role/company guards, explicit saves and confirmations, immutable pending financial commands and actionable failures. Never validate by writing shared business records or sending provider messages/payments.
- Preserve MidCon's operational notification hold and existing communication exception.
- User input in the running desktop app takes priority. Do not close or replace it until the new build has been verified and the existing session/work can be preserved.
- The original full ship minus plugin remains active. The earlier `.6` release is a checkpoint, not acceptance of the rejected Admin layout. Final publication and local synchronization must use the corrected release commit.

## Independently Owned Tasks

- [ ] Host: scaffold the supported RNW native project; embed and resize its child surface only in Admin; implement authenticated current-user pipe/native module; preserve secure session and stale-context protections; integrate packaged release build and installer.
- [ ] Business cards: faithfully convert Vendor Dashboard, Vendor Profile, Services & Rates Catalog and Employees, including Subscriptions above Manage Groups.
- [ ] Operational cards: faithfully convert Mapping, Ticket Tracking with bottom Flagged Tickets, Billing & Payroll, Analytics, Import & Export and Reports. Preserve enabled permissions and staged financial/import actions.
- [ ] Shared runtime: implement React Native card/form/modal primitives, brand/icon assets, native bridge API, loading/errors/command state, routing and contextual page refresh.
- [ ] Verify card inventory and API contracts, actual RNW build, mocked mutations, keyboard/scroll/modal behavior and screenshots at the web reference widths. Inspect the actual native Windows surface, not only a web preview.
- [ ] Publish the corrected native package and final source after affected checks, refresh included release tracks and verify canonical local services and the installed native Admin surface. Run the unchanged release handoff gate before claiming full completion.
