# Admin, Work Hub and Gate form audit — December 6, 2026

The audit covers the web Admin page set, Work Hub and Gate, including nested dialogs, confirmations, sheets, custom flyouts, inline editors and the native iOS counterparts. V/Win gains native versions of the retained vendor Admin pages. iOS retains its existing Admin web stand-in, as requested.

## Source coverage

- [Web declaration census](modal-surface-inventory-2026-12-06.md): every declared overlay under production pages/components, including shared wrappers and nested consumers. Counts are declarations, not unique business workflows or a claim that every conditional branch was opened.
- [Admin and Gate consumer review](admin-gate-modal-audit.md).
- [Work Hub and Equipment review](work-hub-modal-audit.md).
- [iOS inventory and fixes](ios-modal-audit.md).
- [Native V/Win Admin inventory](vwin-admin-modal-audit.md) and [finance/report contracts](native-admin-finance-audit.md).

## Shared causes corrected

Modal layout compatibility rules previously depended on the platform Admin page being mounted. Vendor Admin and other portalled dialogs therefore lost grid/flex spacing and control dimensions. These rules now apply inside dialogs across all portals. Explicit shared frame/header/body rules keep a 44px company logo, readable inline heading, bounded scrolling, padded controls and a reachable dismiss footer. Dialog titles without a DialogHeader also reach the common header. Action rows wrap without moving submit buttons outside their forms.

Mini-card and employee dialog helpers still supplied light bodies. They now use the approved dark surface. Shared modal/card rules also override the older gray-page background declarations that won CSS specificity in sheets. Portalled select/command menus receive padded, scrollable choices. The organization context picker now uses the same accessible dialog primitive and preserves its original context-switch/sign-out behavior.

Caller fixes include missing crew editor classes, hidden save errors, Gate handoff white cards, report previews/tables, crop and iframe heights, Equipment fields/actions, narrow pricing/AFE layouts, and iOS safe-area/keyboard/scroll ownership. Unknown Watch transport failures display actionable confirmation guidance while preserving the original pending command; raw transport strings remain absent.

## Rendered checks during implementation

Local browser inspection opened Add Team Member, Manage Groups, subscription editor, Authorize New Ticket and its site picker, and the Gate incident sheet. Team-member fields were measured at 40px with 8px/12px padding and readable light text. The incident sheet exposed a remaining legacy gray/white background override; after correction it rendered dark. At a 390x560 emulated viewport, its body scrolled (817px content / 389px visible) and its 44px Cancel control remained inside the viewport. The viewport override was removed.

The actual iOS preview incident editor rendered native dark controls and a multiline description. That check found an extra shared Close above its own header Close; the duplicate was removed, along with equivalent caller duplicates identified by the iOS pass. These are preview checks; physical iPhone/iPad appearance and provider transactions are not claimed.

No validation action saved business records to the shared database. Required release check-in/out smoke tests must intercept saves, and API tests use a new isolated loopback test database. MidCon's notification hold remains in force. Release results and exact commit evidence are maintained in the local release ledger, not inferred from source inspection.

The required isolated API check exposed an existing Drizzle introspection error: its unordered constraint-column read reversed a composite primary key on a newly created database. The existing dependency patch now preserves recorded key ordinals. A regression checks both an unchanged mixed-type key and a genuinely changed key order. The schema checker and no-wipe boundaries remain intact; no proposed replacement SQL was executed.
