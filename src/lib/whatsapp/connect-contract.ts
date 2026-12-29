import { z } from "zod";

export const connectEvent = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("message"), id: z.string().min(1).max(200), phone: z.string().regex(/^\+[1-9]\d{7,14}$/), text: z.string().min(1).max(4096), timestamp: z.number().finite().positive() }),
  z.object({ kind: z.literal("status"), id: z.string().min(1).max(200), status: z.enum(["sent", "delivered", "read", "failed"]), timestamp: z.number().finite().positive() }),
]);
export const connectRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("heartbeat"), status: z.string().min(1).max(50) }),
  z.object({ action: z.literal("event"), event: connectEvent }),
  z.object({ action: z.literal("pull") }),
  z.object({ action: z.literal("process") }),
  z.object({ action: z.literal("result"), id: z.string().uuid(), claim: z.string().uuid(), status: z.enum(["sent", "failed", "unknown"]), remoteId: z.string().min(1).max(200).optional(), error: z.string().max(200).optional(), timestamp: z.number().finite().positive() }),
]);
export type ConnectRequest = z.infer<typeof connectRequest>;
export function connectIsOnline(lastSeen: string | null | undefined, status: string, now = Date.now()) {
  const age = now - new Date(lastSeen ?? "").getTime();
  return status === "connected" && Number.isFinite(age) && age >= 0 && age < 45_000;
}
