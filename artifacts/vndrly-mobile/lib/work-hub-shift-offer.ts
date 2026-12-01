import * as Crypto from "expo-crypto";
import {
  WorkforceOfferInputSchema,
  WorkforceOfferResponseInputSchema,
  WorkforceOfferReceiptSchema,
  workforceOfferFingerprintValues,
  workforceOfferResponseFingerprintValues,
} from "@workspace/api-zod";
import { z } from "zod/v4";
import { apiFetch } from "@/lib/api";

export const ShiftOfferAttemptSchema = z.object({
  actorUserId: z.number().int().positive(),
  vendorId: z.number().int().positive(),
  shiftId: z.uuid(),
  offerId: z.uuid().optional(),
  input: z.union([WorkforceOfferInputSchema, WorkforceOfferResponseInputSchema]),
  commandFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
}).strict().refine(attempt => Boolean(attempt.offerId) === ("decision" in attempt.input));

export type ShiftOfferAttempt = z.infer<typeof ShiftOfferAttemptSchema>;
export type ShiftOfferCommand = Pick<ShiftOfferAttempt, "shiftId"> & (
  Omit<z.infer<typeof WorkforceOfferInputSchema>, "operationId"> |
  (Omit<z.infer<typeof WorkforceOfferResponseInputSchema>, "operationId"> & { offerId: string })
);

function fingerprint({ shiftId, actorUserId, vendorId, input, offerId }: Omit<ShiftOfferAttempt, "commandFingerprint">) {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    JSON.stringify("decision" in input
      ? workforceOfferResponseFingerprintValues(shiftId, offerId!, actorUserId, vendorId, input)
      : workforceOfferFingerprintValues(shiftId, actorUserId, vendorId, input)),
  );
}

export async function createShiftOfferAttempt(actorUserId: number, vendorId: number, command: ShiftOfferCommand) {
  const operationId = Crypto.randomUUID();
  const { shiftId, expectedVersion } = command;
  const attempt = "decision" in command
    ? { shiftId, actorUserId, vendorId, offerId: command.offerId, input: { operationId, expectedVersion, decision: command.decision } }
    : { shiftId, actorUserId, vendorId, input: { operationId, expectedVersion, workerUserId: command.workerUserId } };
  return ShiftOfferAttemptSchema.parse({ ...attempt, commandFingerprint: await fingerprint(attempt) });
}

const readbackSchema = z.object({ receipt: WorkforceOfferReceiptSchema.nullable() }).strict();

export async function submitShiftOfferAttempt(
  attempt: ShiftOfferAttempt,
  headers: Record<string, string>,
  assertCurrent: () => void,
) {
  if (await fingerprint(attempt) !== attempt.commandFingerprint) throw new Error("workforce.journal_invalid");
  const base = `/api/work-hub/shifts/${encodeURIComponent(attempt.shiftId)}/offers`;
  assertCurrent();
  let { receipt } = readbackSchema.parse(await apiFetch(`${base}/operations/${attempt.input.operationId}`, { headers }));
  assertCurrent();
  if (!receipt) {
    try {
      receipt = WorkforceOfferReceiptSchema.parse(
        await apiFetch(attempt.offerId ? `${base}/${attempt.offerId}/respond` : base,
          { headers, method: "POST", body: JSON.stringify(attempt.input) }),
      );
    } catch (error) {
      const { status } = (error ?? {}) as { status?: number };
      if (status === 400 || status === 403 || status === 409) {
        throw Object.assign(new Error("workforce.request_rejected"), { rejected: true });
      }
      throw error;
    }
  }
  assertCurrent();
  if (
    receipt.operationId !== attempt.input.operationId ||
    receipt.actorUserId !== attempt.actorUserId ||
    receipt.shiftId !== attempt.shiftId ||
    receipt.workerUserId !== ("workerUserId" in attempt.input ? attempt.input.workerUserId : attempt.actorUserId) ||
    (attempt.offerId !== undefined && receipt.offerId !== attempt.offerId) ||
    receipt.commandFingerprint !== attempt.commandFingerprint
  ) throw new Error("workforce.receipt_mismatch");
  return receipt;
}
