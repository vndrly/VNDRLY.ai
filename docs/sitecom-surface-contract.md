# SiteCom surface contract — December 13, 2026

SiteCom Check-ins is the styling reference for future VNDRLY product pages,
including the next Work Hub consolidation. This is a product UI contract,
not a rename of the VNDRLY platform. Apply changes locally until John requests
the Work Hub release stopping point; this batch does not authorize publication.

- Companion circular minibuttons use the existing 33px branded sphere; use
  `SiteComMiniButton`. Text minicard actions remain 32px, Inter 12px/400.
- Horizontal gaps between ordinary controls are 8px. PTT is a separate larger
  control with a 24px gap from companion controls to prevent accidental recording.
- Titles use Inter 17px/22px/700 and a plain 20px icon. Preserve card colors.
- Exact-width popup dropdowns use `GateDropdown exactWidth`; popup width equals
  the trigger width, including in fullscreen and portaled overlays. Labels sit
  above the field. Buttons share the selector's centerline, never its label row.
- The connection indicator is right aligned, on the selector's field row. Its
  changing label/state must not move the centered selector. Reserve the left
  side of this row for the future FastPass control described below.
- Fullscreen is the current workspace, not a different workflow. Search/Site Log,
  Shift history, Site Activity and Prepare Shift Handoff must open within it and
  retain fullscreen. The switcher returns to the prior check-in/out card without
  leaving fullscreen or discarding a draft. Their headers retain switcher,
  title/icon, fullscreen and PTT. Business confirmations/signatures remain intact.
- Fullscreen map uses Map icon/title, Live, Day of and timestamp in a left-aligned
  row with 8px gaps; gate dropdown is right aligned, then a bare Ask V mark and
  separated PTT. Refresh and administration remain outside the fullscreen header.
- Whenever a page/workflow changes, update its offered workflow catalog and exact
  screen controls alongside it. Do not offer future or unimplemented actions as
  completed capabilities. Verify normal and fullscreen destinations, popup widths,
  return navigation, loading/empty/error states and preserved drafts on the actual
  served page. Tests and source changes alone do not prove fullscreen rendering.

## FastPass / V/Pass — parked for the explicit product build

John will explicitly say when to build FastPass. Do not activate a simulated
approval, driver green light or camera evidence flow in SiteCom now.

The future control belongs left aligned opposite the connection indicator,
without moving the centered site/gate selector. Default is inactive. A terminal
arrival awaiting admission changes the control and driver's FastPass indicator
to amber with a gentle pulse (respect reduced motion). An authorized watch
stander's approval changes both to green so the driver knows to proceed.
Approval is permission to cross, not proof the crossing happened. Attendant
verification and automatic incoming/outgoing camera photos then prove the actual
crossing without a separate photo request. Store direction, gate, arrival,
approval/operator, event/capture timestamps and photo references on the same
crossing identity; reconcile offline evidence idempotently. A missing photo or
offline camera remains an explicit evidence gap, never fabricated proof.

When scoped, define what makes an arrival terminal, approach detection/expiry,
approval expiry/revocation, assigned camera/direction mapping, capture trigger,
retention/access, duplicate reconciliation and the degraded/manual procedure.
Keep the control inactive when FastPass is not enabled.

## Recorded camera demonstration

Real camera integration and the ordinary field-ticket association gap are
documented in [sitecom-crossing-evidence.md](sitecom-crossing-evidence.md).
Capture is not enabled by prerecorded demonstrations.

Original YouTube audio stays muted. The selected view can play clearly labeled
simulated truck ambience; water-station views idle while road/gate views vary
engine/road sound with playback position. It is approximate, not authentic or
evidentiary audio. One source at a time, paused with its video, stopped when the
workspace closes, and ducked during V speech/PTT. No external audio dependency.
