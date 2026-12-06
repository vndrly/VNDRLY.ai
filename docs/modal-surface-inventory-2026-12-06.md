# Web modal source inventory — December 6, 2026

166 source declarations across 96 files. This is a source census, not a claim that every data-dependent branch was opened in a browser. Shared helpers and nested consumers appear separately. See the companion Admin/Gate, Work Hub and iOS audit notes for inspection and fixes.

| Source | Surface | Heading | Direct/descendant controls |
| --- | --- | --- | --- |
| components/account-actions.tsx:141 | EmployeeDialogContent | (dynamic/shared header) | 1 |
| components/account-actions.tsx:169 | AlertDialogContent | {t("accountActions.suspendConfirmTitle")} | 0 |
| components/account-actions.tsx:185 | AlertDialogContent | {t("accountActions.reactivateConfirmTitle")} | 0 |
| components/accounting-export-hub.tsx:442 | DialogContent | {props.label} | 0 |
| components/assistant-panel.tsx:962 | DialogContent | {windowMode ? "V/WIN" : "Consult V"} | 3 |
| components/bulk-login-upload-dialog.tsx:261 | EmployeeDialogContent | (dynamic/shared header) | 1 |
| components/certifications-section.tsx:345 | EmployeeDialogContent | (dynamic/shared header) | 7 |
| components/certifications-section.tsx:404 | EmployeeDialogContent | Credential renewal | 0 |
| components/change-password-modal.tsx:62 | DialogContent | {t("changePassword.title")} | 2 |
| components/context-picker-modal.tsx:46 | DialogContent |  Choose your view  | 0 |
| components/crew-time-section.tsx:288 | DialogContent | {t("crewTime.addToRoster")} | 1 |
| components/crew-time-section.tsx:463 | DialogContent | {t("crewTime.checkInCrewMemberDialog")} | 1 |
| components/crew-time-section.tsx:511 | DialogContent | {t("crewTime.correctSession")} | 3 |
| components/dashboard-stat-card.tsx:56 | MiniCardDialogContent | (dynamic/shared header) | 0 |
| components/define-staff-roles.tsx:44 | VendorEditFlyout | Add/Edit Roles | 3 |
| components/employee-dialog-content.tsx:45 | DialogContent | {title} | 0 |
| components/equipment/equipment-form.tsx:48 | VendorEditFlyout | (dynamic/shared header) | 20 |
| components/first-login-language.tsx:40 | DialogContent | Choose your language | 1 |
| components/foreman-schedule-pick-dialog.tsx:72 | DialogContent | {t("foremanSchedule.pickTicketTitle")} | 0 |
| components/gate-arrival-details.tsx:26 | DialogContent | {run?.title ?? t("gatekeeper.runDetails")} | 0 |
| components/gate-assume-watch-flyout.tsx:170 | DialogContent | {c("Assume Watch","Asumir vigilancia")} | 1 |
| components/gate-coverage-map.tsx:851 | VendorEditFlyout | (dynamic/shared header) | 0 |
| components/gate-daily-billing-panel.tsx:636 | DialogContent | {copy("Review")} · {formatTicketTrackingNumber(reviewing.id)} | 0 |
| components/gate-daily-billing-panel.tsx:655 | DialogContent | {copy(dialogAction === "end" ? "Close Ticket" : dialogAction === "invoice" ? "Invoice Now" : "Start Ticket")} | 0 |
| components/gate-handoff-desk.tsx:221 | MiniCardDialogContent | (dynamic/shared header) | 1 |
| components/gate-history-record-details.tsx:35 | DialogContent | {record?.name // c("Gate record", "Registro de acceso")} | 0 |
| components/gate-incident-report.tsx:14 | SheetContent | Report incident | 0 |
| components/gate-log-stat-card.tsx:47 | MiniCardDialogContent | (dynamic/shared header) | 0 |
| components/gate-map-pin-flyout.tsx:31 | VendorEditFlyout | (dynamic/shared header) | 4 |
| components/gate-profile-notifications.tsx:123 | DialogContent | {c("Away replies", "Respuestas durante tu ausencia")} | 0 |
| components/gate-ticket-estimate.tsx:51 | DialogContent | Edit Ticket · {formatTicketTrackingNumber(ticket.id)} | 4 |
| components/gate-visit-actions.tsx:61 | DialogContent | {mode === "edit" ? c("Edit visit", "Editar visita") : c("Undo check-out", "Revertir salida")} | 1 |
| components/gate-visit-details.tsx:25 | DialogContent | {t("gatekeeper.recordDetails")} | 0 |
| components/hotlist-bid-dialog.tsx:42 | DialogContent | {preview ? "Preview bid" : job.myBid ? "Update Bid" : "Place Bid"} — {job.title} | 3 |
| components/hotlist-section.tsx:494 | DialogContent | Post Hotlist Job | 6 |
| components/hotlist-section.tsx:904 | DialogContent | Direct Award — {job.title} | 4 |
| components/hotlist-section.tsx:1201 | DialogContent | Create Ticket — {job.title} | 3 |
| components/hotlist-section.tsx:1731 | DialogContent | Post Hotlist Job (Admin) | 6 |
| components/hotlist-section.tsx:1866 | DialogContent | {j.title} | 0 |
| components/hotlist-section.tsx:1922 | AlertDialogContent |  {jobPendingRemoval ? <>Remove "{jobPendingRemoval.title}"? | 0 |
| components/managed-subcontractor-employees-card.tsx:77 | AlertDialogContent | Remove {worker.name}? | 0 |
| components/managed-subcontractor-employees-card.tsx:82 | VendorEditFlyout | Add Contractor | 1 |
| components/managed-subcontractor-employees-card.tsx:90 | VendorEditFlyout | (dynamic/shared header) | 4 |
| components/map/recent-trip-detail-dialog.tsx:47 | DialogContent |  {trip.employeeName} {trip.siteName ? ( <span className="block text-sm font-normal text-muted-foreground mt-1"> {trip.siteName} {t | 0 |
| components/mini-card-dialog-content.tsx:44 | DialogContent | {label} | 0 |
| components/notification-send-to-dialog.tsx:231 | DialogContent | {t("notifications.sendToTitle")} | 2 |
| components/notifications-modal.tsx:336 | DialogContent | {t("notifications.heading")} | 0 |
| components/onboarding-account-created-dialog.tsx:35 | DialogContent |  {t("onboardingWelcome.title")}  | 0 |
| components/org-members-card.tsx:356 | DialogContent | {addMemberLabel} | 4 |
| components/org-members-card.tsx:520 | AlertDialogContent | Transfer ownership to {transferTarget?.displayName}? | 0 |
| components/org-members-card.tsx:569 | AlertDialogContent | Remove {member.displayName}? | 0 |
| components/org-members-card.tsx:792 | AlertDialogContent |  Remove {m.displayName}?  | 0 |
| components/org-members-card.tsx:849 | DialogContent | Edit Staff | 3 |
| components/partner-vendor-approvals-card.tsx:252 | DialogContent |  {t("approvals.approveTitle", { name: vendor.vendorName })}  | 3 |
| components/partner-vendor-approvals-card.tsx:417 | DialogContent |  {t("approvals.diffTitle", { name: vendor.vendorName })}  | 0 |
| components/partner-vendor-approvals-card.tsx:810 | AlertDialogContent |  {vendorPendingRevoke ? t("approvals.revokeTitle", { name: vendorPendingRevoke.vendorName }) : t("approvals.revokeTitleGeneric")}  | 0 |
| components/plate-state-picker.tsx:129 | PopoverContent | (dynamic/shared header) | 0 |
| components/platform-eula-modal.tsx:28 | Dialog.Content | (dynamic/shared header) | 0 |
| components/poster-preview.tsx:162 | DialogContent | {partnerName} | 0 |
| components/profile-catalog-training.tsx:42 | EmployeeDialogContent | Edit certification | 3 |
| components/profile-licenses.tsx:93 | EmployeeDialogContent | (dynamic/shared header) | 4 |
| components/public-askv.tsx:12 | div | (dynamic/shared header) | 1 |
| components/refer-to-vndrly-dialog.tsx:75 | DialogContent |  <UserPlus aria-hidden="true" /> {t("refer.title", { defaultValue: "Refer to VNDRLY" })}  | 1 |
| components/schedule-ticket-dialog.tsx:844 | DialogContent |  {formatTicketTrackingNumber(ticketId)}  | 7 |
| components/schedule-ticket-dialog.tsx:1157 | AlertDialogContent |  <AlertTriangle className="w-5 h-5 text-amber-600" /> {t("scheduleTicket.conflictTitle")}  | 0 |
| components/site-safety-reactivate-dialog.tsx:41 | AlertDialogContent | {t("siteLocations.safetyReactivateTitle")} | 1 |
| components/square-logo-crop-dialog.tsx:152 | DialogContent | Crop your square logo | 0 |
| components/staff-enrollment-control.tsx:37 | VendorEditFlyout | Enrollment Invitation | 1 |
| components/staff-profile-dialog.tsx:250 | VendorEditFlyout | (dynamic/shared header) | 6 |
| components/ticket-voice-entry.tsx:145 | DialogContent | {t(`ticketVoiceEntry.${titleKey}`)} | 2 |
| components/vendor-edit-flyout.tsx:14 | Dialog.Content | (dynamic/shared header) | 0 |
| components/vendor-managed-subcontractors-card.tsx:470 | div | (dynamic/shared header) | 0 |
| components/work-hub/calendar-summary-cards.tsx:125 | MiniCardDialogContent | (dynamic/shared header) | 0 |
| components/work-hub/calendar-task-flyout.tsx:49 | VendorEditFlyout | Add Task | 3 |
| components/work-hub/collaboration.tsx:539 | MiniCardDialogContent | (dynamic/shared header) | 3 |
| components/work-hub/collaboration.tsx:903 | MiniCardDialogContent | (dynamic/shared header) | 5 |
| components/work-hub/communication-connections.tsx:116 | MiniCardDialogContent | (dynamic/shared header) | 0 |
| components/work-hub/coverage-gaps.tsx:241 | VendorEditFlyout | (Re)Assign Coverage | 1 |
| components/work-hub/day-agenda-dialog.tsx:122 | VendorEditFlyout | Day Agenda | 0 |
| components/work-hub/form-campaigns/index.tsx:345 | DialogContent |  {config.kind === "acknowledgement" ? (id ? "Edit policy" : "Create policy") : revision ? "Edit poll" : config.kind === "poll" ? t | 1 |
| components/work-hub/gate-calendar-scheduling.tsx:117 | VendorEditFlyout | (dynamic/shared header) | 8 |
| components/work-hub/library/catalog-course-actions.tsx:42 | DialogContent | Assign {id.includes('-')?'course':'certification'} | 0 |
| components/work-hub/library/entry-notice.tsx:107 | DialogContent | {t("workHubLibrary.newAssignments")} | 0 |
| components/work-hub/library/guided-training.tsx:49 | DialogContent | {t('h03Course.reviewCorrection')} | 0 |
| components/work-hub/notification-tree.tsx:913 | section | (dynamic/shared header) | 0 |
| components/work-hub/poll-overview-row.tsx:29 | DialogContent | {mode === "end" ? "End poll" : mode === "results" ? "See poll results" : "Take poll"} | 0 |
| components/work-hub/poll-overview-row.tsx:66 | DialogContent | Edit poll | 0 |
| components/work-hub/polls.tsx:158 | MiniCardDialogContent | Review poll or policy | 0 |
| components/work-hub/project-timeline.tsx:49 | DialogContent | {preview?.title} | 0 |
| components/work-hub/repository-file-details.tsx:41 | SheetContent | File details | 2 |
| components/work-hub/shift-assignments.tsx:88 | AlertDialogContent | Reassign shift? | 1 |
| components/work-hub/training-message-button.tsx:47 | SheetContent | Message {person.name} | 1 |
| components/work-hub/visitor-notification-detail.tsx:97 | DialogContent | {photo.label} | 0 |
| components/work-hub/work-crews.tsx:56 | VendorEditFlyout | Create work crew | 5 |
| components/work-hub/work-crews.tsx:86 | VendorEditFlyout | Crew announcements | 0 |
| components/work-hub/workforce-panel.tsx:655 | MiniCardDialogContent | (dynamic/shared header) | 0 |
| pages/admin-service-mappings.tsx:455 | AlertDialogContent | {label("confirmTitle")} | 0 |
| pages/admin-vndrly.tsx:484 | DialogContent | Add VNDRLY Employee | 3 |
| pages/bills-to-pay.tsx:475 | DialogContent | {t("billsToPay.markPaidTitle")} | 5 |
| pages/catalog.tsx:1033 | DialogContent | {t("catalog.addNew")} | 0 |
| pages/catalog.tsx:1064 | DialogContent | {t("catalog.importTitle")} | 0 |
| pages/catalog.tsx:1279 | DialogContent | {t("catalog.editItem")} | 0 |
| pages/catalog.tsx:1299 | DialogContent | {t("catalog.removeItem")} | 0 |
| pages/dashboard.tsx:771 | DialogContent | {t("directAssignment.passDialogTitle")} | 1 |
| pages/field-employee-detail.tsx:518 | AlertDialogContent | {t("fieldEmployeeDetail.removePhotoConfirmTitle")} | 0 |
| pages/field-employee-detail.tsx:586 | AlertDialogContent |  {t("fieldEmployeeDetail.openSessionsTitle", { defaultValue: "Open shifts will close on the field side soon" })}  | 0 |
| pages/field-employee-detail.tsx:824 | DialogContent | {t("fieldEmployeeDetail.addNote")} | 1 |
| pages/field-employees.tsx:449 | AlertDialogContent | Remove this employee? | 0 |
| pages/field-employees.tsx:636 | EmployeeDialogContent | (dynamic/shared header) | 4 |
| pages/field-employees.tsx:887 | EmployeeDialogContent | (dynamic/shared header) | 4 |
| pages/invoice-detail.tsx:1929 | AlertDialogContent |  {t("invoices.forget.title", { provider: forgetProvider === "qbo" ? "QuickBooks" : "OpenAccountant", })}  | 0 |
| pages/invoice-detail.tsx:1963 | DialogContent | {t("invoices.send.title")} | 1 |
| pages/invoice-detail.tsx:2000 | DialogContent | {t("invoices.payment.title")} | 5 |
| pages/invoice-detail.tsx:2109 | DialogContent | {t("invoices.credit.title")} | 2 |
| pages/invoice-detail.tsx:2157 | DialogContent | {t("invoices.remind.title")} | 1 |
| pages/notification-preferences.tsx:442 | DialogContent |  {t("notifications.prefs.qbBulkExpiryPreviewTitle", { defaultValue: "Sample expiry-warning email", })}  | 0 |
| pages/partner-detail.tsx:750 | DialogContent |  {editingWorkTypeId === null ? t("partners.productServiceCatalog.addModalTitle") : "Edit service"}  | 5 |
| pages/partner-detail.tsx:1781 | DialogContent | {t("partners.editPartner")} | 17 |
| pages/partner-detail.tsx:2285 | DialogContent | {t("partners.addCompanyContact")} | 4 |
| pages/partner-detail.tsx:2369 | AlertDialogContent | {t("partners.removeContactTitle")} | 0 |
| pages/partner-detail.tsx:2493 | DialogContent | {t("partners.addNote")} | 1 |
| pages/partner-detail.tsx:2535 | DialogContent | {t("partners.editCompanyContact")} | 4 |
| pages/partners.tsx:231 | DialogContent | {t("partners.addPartner")} | 7 |
| pages/portal.tsx:663 | DialogContent | Are you sure you're ready to Check Out? | 0 |
| pages/reports/bulk-actions-history.tsx:434 | DialogContent |  {t("reports.qbMapping.bulkActionsHistory.title")}  | 5 |
| pages/reports/bulk-actions-history.tsx:1059 | DialogContent |  {t("reports.qbMapping.bulkActionsHistory.confirmUndoTitle")}  | 0 |
| pages/reports/bulk-actions-history.tsx:1457 | DialogContent |  {t("reports.qbMapping.bulkActionsHistory.details.title", { id: row?.id ?? 0, })}  | 4 |
| pages/reports/csv-import-preview.tsx:434 | DialogContent |  {t("reports.qbMapping.importPreview.title")}  | 0 |
| pages/reports.tsx:1263 | DialogContent | {t("reports.audit.details.title")} | 0 |
| pages/reports.tsx:3378 | DialogContent |  {t("reports.openaccountant.apiKeyTitle")}  | 2 |
| pages/reports.tsx:4484 | DialogContent |  {t("reports.quickbooks.preview.title", { format: formatLabel })}  | 0 |
| pages/reports.tsx:8222 | AlertDialogContent |  {t("reports.dashboard1099.backfill.dialog.title")}  | 0 |
| pages/reports.tsx:9075 | DialogContent | {t("reports.qbMapping.cleanup.title")} | 0 |
| pages/reports.tsx:9391 | DialogContent | {t("reports.qbMapping.retention.title")} | 1 |
| pages/reports.tsx:9661 | DialogContent | {t("reports.qbMapping.bulkApply")} | 4 |
| pages/site-location-detail.tsx:958 | AlertDialogContent | {t("siteLocations.reactivateSiteConfirmTitle")} | 0 |
| pages/site-location-detail.tsx:972 | AlertDialogContent | {t("siteLocations.deactivateSiteConfirmTitle")} | 0 |
| pages/site-location-detail.tsx:1065 | DialogContent | {t("siteLocations.removeSiteTitle")} | 0 |
| pages/site-location-detail.tsx:1172 | DialogContent | {t("siteLocations.addSiteAssignments")} | 2 |
| pages/site-location-detail.tsx:1275 | DialogContent | {t("siteLocations.addAssignmentTitle")} | 2 |
| pages/site-location-detail.tsx:1406 | DialogContent | {t("directAssignment.addDialogTitle")} | 7 |
| pages/site-location-detail.tsx:1675 | AlertDialogContent | {t("directAssignment.cancelConfirmTitle")} | 0 |
| pages/site-location-detail.tsx:1711 | AlertDialogContent |  {t("siteLocations.catalogConflictTitle", { defaultValue: "Add to vendor's services?", })}  | 0 |
| pages/site-locations.tsx:499 | DialogContent | {t("siteLocations.addSiteLocation")} | 9 |
| pages/site-locations.tsx:792 | DialogContent |  {radiusEditingSite ? t("siteLocations.editRadiusFor", { name: radiusEditingSite.name }) : t("siteLocations.editRadius")}  | 1 |
| pages/ticket-detail.tsx:1589 | DialogContent | {t("ticketDetail.denyInviteTitle")} | 1 |
| pages/ticket-detail.tsx:2001 | DialogContent | {t("ticketDetail.reverseFundsTitle")} | 1 |
| pages/ticket-detail.tsx:2079 | DialogContent | {t("ticketDetail.reverseDispersalTitle")} | 1 |
| pages/ticket-detail.tsx:2713 | DialogContent | {t("ticketDetail.cancelJob")} | 0 |
| pages/ticket-detail.tsx:2795 | DialogContent | {t("ticketDetail.disperseFundsTitle")} | 5 |
| pages/ticket-detail.tsx:3024 | DialogContent | {t("ticketDetail.rateBeforeApprove", { vendor: ticket.vendorName })} | 1 |
| pages/ticket-detail.tsx:3086 | DialogContent | {t("ticketDetail.kickBackTracking")} | 1 |
| pages/ticket-detail.tsx:3112 | DialogContent | {t("ticketDetail.unlockTrackingForEditing")} | 1 |
| pages/ticket-detail.tsx:3158 | DialogContent | {t("ticketDetail.cancelJob")} | 0 |
| pages/ticket-detail.tsx:3218 | DialogContent | {t("tickets.awaitingPaymentTitle")} | 1 |
| pages/ticket-detail.tsx:3368 | SheetContent | {t("ticketDetail.findAnotherVendor")} | 0 |
| pages/tickets.tsx:1492 | DialogContent | {t("tickets.authorizeNewTicket")} | 5 |
| pages/tickets.tsx:1851 | DialogContent | {t("ticketDetail.reverseFundsTitle")} | 1 |
| pages/tickets.tsx:1923 | DialogContent |  {t("tickets.bulkReverseTitle", { count: selectedReversibleIds.length, defaultValue: "Reverse {{count}} payment(s)?", })}  | 1 |
| pages/vendor-catalog.tsx:922 | DialogContent |  {workType?.name ?? t("vendorCatalog.afeModal.title")}  | 0 |
| pages/vendor-detail.tsx:447 | VendorEditFlyout | (dynamic/shared header) | 15 |
| pages/vendor-detail.tsx:1005 | DialogContent | Change Pricing — {item.name} | 5 |
| pages/vendors.tsx:408 | DialogContent | {t("vendors.addVendor")} | 7 |
| pages/work-hub.tsx:568 | AlertDialogContent | Delete this channel? | 0 |
| pages/work-hub.tsx:1291 | VendorEditFlyout | Modify checklists | 0 |
| pages/work-hub.tsx:1351 | VendorEditFlyout | (dynamic/shared header) | 3 |
