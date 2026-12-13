# SiteCom workflow and latency contract

SiteCom is a VNDRLY product. The platform sign-in and other products remain VNDRLY.

`@workspace/gate-booth` owns the shared SiteCom page-help catalogue. Web Next Steps and the native SiteCom header consume it; existing saved watch, visit and staffing receipts continue to own workflow completion. Search filters available help without hiding current saved blockers. Administrative help is role-filtered; server permissions remain authoritative.

Ask V reads the current registered cards and dialogs and uses their exact offered controls. Map lookups resolve authorized identities, prefer permitted real reports and preserve recorded freshness. A data fetch or route change is not proof that the camera revealed a target. Connected map controls wait for the selected marker and camera acknowledgement. ChatGPT uses the same permissioned server reads and writes, with its own view/deep link; it does not claim to move an unrelated app's camera.

PTT owns capture. Check-in Focus only helps collect the five core details. Explicit map/other workflow commands suspend visitor capture and bounded confirmation, preserve the draft and route to the assistant. Explicit check-in resumes it. A later yes in another workflow cannot approve the preserved visitor draft.

Performance pass:
- Native embedded map and Site Activity share the account/membership/vendor/partner-scoped active-watch cache instead of separately polling the same endpoint.
- Watch data stays fresh for 4 seconds across simultaneous mounts; the existing 5/15-second polling, explicit refresh and save invalidation remain authoritative.
- Site assignment, context and station configuration remain fresh for 30 seconds across brief remounts. Existing identity-scoped persistent fallback remains intact.
- Native station/traffic reads may start with an already authorized assigned-site ID while site context loads. They do not wait unnecessarily for that read.
- Map coverage keeps a 10-second freshness window and its live polling interval. Historical data is not mislabeled live.
- The shell and map reuse the existing generated company-profile cache; no immediate duplicate branding read is needed. Missing partner IDs never produce a partner/undefined request.
- No new dependencies, generalized response cache, shared-account cache or production-data mutation was added.

These changes remove known waits and duplicate reads. They do not guarantee provider/network response times, live speech recognition, physical-device location accuracy or 1–2-second performance on every connection.
