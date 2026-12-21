import { z } from "zod/v4";
import { ImplementationAOwnerSchema } from "./common";

export const FastPassIdentitySchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  company: z.string().trim().min(1).max(200),
  vehiclePlate: z.string().trim().min(1).max(32),
  plateState: z.string().trim().min(1).max(32),
  cdlNumber: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
}).strict();
export const FastPassTripInputSchema = z.object({
  plannedArrivalAt: z.iso.datetime().optional(),
  plannedDepartureAt: z.iso.datetime().optional(),
  rigAssetId: z.uuid().nullable().optional(),
  identity: FastPassIdentitySchema,
  destinationId: z.uuid().nullable(),
}).strict().refine(value => !value.plannedArrivalAt || !value.plannedDepartureAt || Date.parse(value.plannedDepartureAt) >= Date.parse(value.plannedArrivalAt), { message: "Departure must follow arrival", path: ["plannedDepartureAt"] });
export type FastPassTripInput = z.infer<typeof FastPassTripInputSchema>;
export type FastPassTripState = FastPassTripInput & {
  destinationName: string;
  destinationGateId: string | null;
  arrivalEtaMinutes?: number | null;
  etaAt?: string;
  clearance?: { gateId: string; gateName: string; approvedAt: string; approvedBy: number };
  checkoutRequestedAt?: string;
};

export const StartFieldTripSchema = z.object({
  operationId: z.string().uuid(),
  owner: ImplementationAOwnerSchema,
  driverUserId: z.number().int().positive(),
  vehicleAssetId: z.string().uuid().nullable().default(null),
  assignmentId: z.string().trim().min(1).max(200).nullable().default(null),
  siteLocationId: z.number().int().positive(),
  destinationSource: z.enum(["assignment", "inferred", "confirmed"]),
  activeShiftId: z.string().uuid().nullable().default(null),
  fastPass: FastPassTripInputSchema.optional(),
});

export const UpdateFieldTripLocationSchema = z.object({
  expectedVersion: z.number().int().positive(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().nonnegative().max(10_000),
  speedMps: z.number().nonnegative().max(200).nullable().default(null),
  recordedAt: z.iso.datetime(),
});

export const FinalizeAutomaticPresenceSchema = z.object({
  expectedVersion: z.number().int().positive(),
  direction: z.enum(["entry", "exit"]),
  visitId: z.number().int().positive(),
  crossedAt: z.iso.datetime(),
});

export const CompleteFieldTripSchema = z.object({
  operationId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
  reason: z.enum(["end_of_work", "unattended_timeout", "supervisor_confirmed"]),
  needsSupervisorConfirmation: z.boolean().default(false),
  completedAt: z.iso.datetime(),
});
