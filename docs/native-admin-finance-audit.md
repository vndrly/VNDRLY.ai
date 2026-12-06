# Native Admin finance and reporting review

The V/Win Admin pages use native WPF forms and authenticated API requests. OAuth authorization opens the system browser; Admin content does not use a WebView. This review used source contracts and synthetic in-memory HTTP; no shared-database business writes were performed.

## Report contracts

- Normal reports use JSON previews and their CSV/PDF export endpoints.
- QuickBooks export preview sends `format=iif` or `format=zip`, selected explicitly. The preview endpoint returns JSON under those format values; `format=json` is invalid there.
- QuickBooks summary and preview hide generic CSV/PDF binary-download buttons. Actual accounting downloads use QuickBooks IIF/ZIP and OpenAccountant CSV endpoints.
- Vendor account mapping GET/PUT uses `/api/reports/vendor/{vendorId}/qb-account-mapping`. Platform mapping CSV import/export, bulk operations and history are shown only to a platform administrator. Vendor office accounts retain their self-service mapping form.

## Finance retries

- Each submitted command freezes its payload with its operation ID and retains it under the user/vendor scope until the server resolves the result.
- A transport failure or uncertain server result locks new financial commands and editable finance fields. The recovery card displays the retained values; its Retry action sends the same operation and frozen payload. Navigation/refresh within the desk retains this lock and shows current server records for inspection.
- A changed payment/refund payload cannot create another operation while an earlier result is unresolved. Successful replay resolves the retained action and reloads server records before allowing a new action.
- Explicit authentication/validation rejection responses (400/401/403/404/422) release the draft for correction. Conflict, timeout and server failures remain unresolved.
- The identity of the local session is checked again after the asynchronous preflight and before any save/download request. Finance authorization and transaction checks remain server-owned; native refund/payroll approval uses the truthful `vwin` client identifier and explicit confirmation.

## Validation

The native owner runs the full C# compile and actual WPF control integration harness with an in-memory HTTP transport. Focused review cases cover QuickBooks preview parameters, summary/preview download visibility, vendor mapping route/body and platform-tool visibility, and uncertain financial writes retaining values/operation IDs while blocking changed writes. The expanded `test-admin-pages-integration.ps1` harness passed **64 checks** against the actual packaged `.local/vwin-app-2026.12.06.6/GlassWidget.exe` (2026-12-06). New cases verify:

- Payment and refund: an uncertain HTTP failure locks forms; changed payload sends no new HTTP request; retry uses the byte-for-byte original envelope and operation ID; refresh retains the lock; successful replay unlocks the form.
- Member role choices update to the newly selected member's existing grants.
- QuickBooks preview sends IIF and ZIP parameters accepted by a strict synthetic endpoint; preview/summary hide generic binary downloads, while ordinary reports retain them. The tests caught a WPF selection timing issue; handlers now read the added selection item rather than a stale `SelectedValue`.
- Vendor office mapping uses the scoped GET/PUT endpoint and exact self-service payload, with platform mapping tools absent.
- Ticket site selection loads assigned services; Gate site selection loads management controls; neither picker saves.
- Vendorless Admin displays the available-membership company selector without switching or saving.
- Existing 204 clear-flag success and switch-during-preflight guards also pass.

Synthetic requests use an in-memory `HttpMessageHandler`, not a network listener or shared database. Physical provider authorizations and actual financial transactions are outside these synthetic checks.
