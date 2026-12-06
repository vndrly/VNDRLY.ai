# Vendor Analytics: operating decisions

Implemented locally, 2026-12-06. Scope: vendor Analytics page and a read-only operating view of the existing authorized analytics endpoint. No data migration or business-record updates.

## Evidence inspected

Read the local database in a read-only transaction, then exercised the new query against the same records.

| Evidence | GateGo (1115) | MidCon (1054) |
| --- | ---: | ---: |
| Tickets | 176 | 8 |
| Initiated | 85 | 6 |
| Awaiting acceptance | 0 | 2 |
| Submitted / pending review | 88 | 0 |
| Returned for correction now | 1 | 0 |
| Sites represented | 3 | 4 |
| Tickets with charge lines | 3 | 0 |
| Ticket charges, all statuses | $56,100.00 | $0 |
| Open / overdue issued invoices | 4 / $54,118.08 | 0 |
| Fully paid invoices | 1 / $4,659.20 | 0 |
| Tickets with check-in sessions | 0 | 0 |
| Tickets with status history | 167 | 8 |
| Tickets with schedules | 162 | 4 |
| Recorded ticket closures | 7 | 0 |

GateGo is test data, not evidence of actual business performance. Its records are intentionally incomplete: the current returned/paid ticket states do not have matching approval/return history. Its three labor charge lines have quantities but no check-in sessions; quantities cannot safely be called labor hours (day rates exist).

The previous total-revenue metric summed charge lines across all statuses. GPS compliance defaulted to 100% when there were no coordinates. Current approved-state counts and current returned-state counts were not historical approval or quality rates. These are unsuitable headline performance measures.

## Decisions and presentation

1. Lead with review backlog, overdue receivables, recorded closures, and fully paid invoices. Distinguish current queues from activity-period events.
2. Show the oldest five records per actionable queue, preserving invoice visibility even when a large review backlog is older. Record links open the exact ticket or invoice.
3. Separate ticket charges from invoice balances. Never add these overlapping accounting views. Charge lines are not recognized revenue, collected cash, or profit.
4. Show current invoice balances after paid and credited amounts. Age issued open/sent/overdue invoices by UTC due date. Undated invoices remain current with an explicit coverage count.
5. Offer 30 / 90 / 365 days and all history. Ticket mix and review quality use tickets created in the window; closures use closed_at; completed labor sessions use checkout time; fully paid invoices use paid_at. Current queues and receivables stay current across period changes.
6. Show monthly ticket creation and recorded closure separately. Customer/site/service mix exposes concentration and workload without ranking employee revenue as productivity.
7. Missing labor and review evidence show a dash. GPS shows coordinate coverage, not compliance. Quality is the share of distinct reviewed tickets with no recorded return, not first-time fix.
8. Keep detailed accounting exports and tax reporting on Reports. Do not reproduce 1099 cards on the operating page.

## Measures worth adding when evidence supports them

- Utilization: billable/working hours relative to scheduled available capacity, with a declared treatment of travel and nonbillable work.
- On-time arrival and coverage: compare actual sessions to an agreed schedule/SLA, with reliable matching of worker, site and shift.
- First-time fix: requires an explicit resolved job and linked repeat visits; a kicked-back accounting ticket is not a failed repair.
- Gross margin: requires actual labor, equipment, materials and subcontract costs, not billing rates.
- Cash collected / DSO: requires consistent payment-event allocation and credit treatment; the implemented paid-invoice measure explicitly excludes partial-payment movements.

These were not invented from absent fields or ticket counts.

## External references

- [Salesforce field service metrics](https://www.salesforce.com/service/field-service-management/metrics/): first-time fix, time to site, utilization and customer outcomes are operational measures; choose those that match the business and available evidence.
- [Salesforce resource utilization](https://help.salesforce.com/s/articleView?id=service.pfs_view_availability.htm&language=en_US): utilization needs a capacity denominator.
- [ServiceTitan: Collect what you're owed](https://help.servicetitan.com/docs/collect-what-youre-owed): accounts-receivable aging supports collection decisions.

## Verification

Pure calculation tests cover current vs period scope, credits and partial balances, missing history, completed/invalid sessions, payment dates, and separate creation/closure cohorts. The query is tenant-scoped after the existing vendor/admin authorization guard and rejects unsupported periods. GateGo and MidCon were exercised through the actual read-only query; frontend interaction tests cover the populated and sparse views.
