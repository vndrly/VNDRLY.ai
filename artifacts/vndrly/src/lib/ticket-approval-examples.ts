/** Generic starting roles, never represented as any operator's actual policy. */
export const TICKET_APPROVAL_EXAMPLES = {
  serviceCall: ["fieldReview", "billingReview"],
  equipmentRental: ["equipmentReview", "quantityReview", "billingReview"],
  fiveRoles: ["fieldReview", "supervisorReview", "codingReview", "commercialReview", "finalReview"],
} as const;
