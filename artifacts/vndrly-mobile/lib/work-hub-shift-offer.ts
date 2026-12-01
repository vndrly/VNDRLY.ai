import * as Crypto from "expo-crypto";
import {
  WorkforceOfferInputSchema,
  WorkforceOfferReceiptSchema,
  workforceOfferFingerprintValues,
} from "@workspace/api-zod";
import { z } from "zod/v4";
import { apiFetch } from "@/lib/api";

export const ShiftOfferAttemptSchema = z.object({
  actorUserId: z.number().int().positive(),
  vendorId: z.number().int().positive(),
  shiftId: z.uuid(),
  input: WorkforceOfferInputSchema,
  commandFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

export type ShiftOfferAttempt = z.infer<typeof ShiftOfferAttemptSchema>;
export type ShiftOfferCommand = Pick<ShiftOfferAttempt, "shiftId"> &
  Omit<ShiftOfferAttempt["input"], "operationId">;

function fingerprint({ shiftId, actorUserId, vendorId, input }: Omit<ShiftOfferAttempt, "commandFingerprint">) {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    JSON.stringify(workforceOfferFingerprintValues(shiftId, actorUserId, vendorId, input)),
  );
}

export async function createShiftOfferAttempt(actorUserId: number, vendorId: number, command: ShiftOfferCommand) {
  const { shiftId, ...input } = command;
  const attempt = { shiftId, actorUserId, vendorId, input: { ...input, operationId: Crypto.randomUUID() } };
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
        await apiFetch(base, { headers, method: "POST", body: JSON.stringify(attempt.input) }),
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
    receipt.workerUserId !== attempt.input.workerUserId ||
    receipt.commandFingerprint !== attempt.commandFingerprint
  ) throw new Error("workforce.receipt_mismatch");
  return receipt;
}
