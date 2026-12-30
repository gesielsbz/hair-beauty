import { z } from "zod";

export const connectConnection = z.object({
  status: z.enum([
    "idle",
    "connecting",
    "waiting_qr",
    "waiting_code",
    "connected",
    "reconnecting",
    "replaced",
    "logged_out",
    "error",
  ]),
  linked: z.boolean(),
  qr: z.string().max(4096).nullable(),
  pairingCode: z.string().max(32).nullable(),
  linkExpiresAt: z.number().finite().positive().nullable(),
  retryAt: z.number().finite().positive().nullable(),
  user: z
    .object({ name: z.string().max(200).nullable(), phone: z.string().max(20).nullable() })
    .nullable(),
  reason: z.string().max(100).nullable(),
});
export type ConnectConnection = z.infer<typeof connectConnection>;

export const connectLinkCommand = z.discriminatedUnion("method", [
  z.object({ id: z.string().uuid(), method: z.literal("qr") }),
  z.object({
    id: z.string().uuid(),
    method: z.literal("code"),
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  }),
  z.object({ id: z.string().uuid(), method: z.literal("cancel") }),
]);
export type ConnectLinkCommand = z.infer<typeof connectLinkCommand>;

export const connectEvent = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("message"),
    id: z.string().min(1).max(200),
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
    text: z.string().min(1).max(4096),
    timestamp: z.number().finite().positive(),
  }),
  z.object({
    kind: z.literal("status"),
    id: z.string().min(1).max(200),
    status: z.enum(["sent", "delivered", "read", "failed"]),
    timestamp: z.number().finite().positive(),
  }),
]);
export const connectRequest = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("heartbeat"),
    status: z.string().min(1).max(50),
    connection: connectConnection.optional(),
  }),
  z.object({ action: z.literal("connection"), connection: connectConnection }),
  z.object({ action: z.literal("link") }),
  z.object({ action: z.literal("event"), event: connectEvent }),
  z.object({ action: z.literal("pull") }),
  z.object({ action: z.literal("process") }),
  z.object({
    action: z.literal("result"),
    id: z.string().uuid(),
    claim: z.string().uuid(),
    status: z.enum(["sent", "failed", "unknown"]),
    remoteId: z.string().min(1).max(200).optional(),
    error: z.string().max(200).optional(),
    timestamp: z.number().finite().positive(),
  }),
]);
export type ConnectRequest = z.infer<typeof connectRequest>;
export function connectBridgeIsOnline(lastSeen: string | null | undefined, now = Date.now()) {
  const age = now - new Date(lastSeen ?? "").getTime();
  return Number.isFinite(age) && age >= 0 && age < 45_000;
}
export function connectIsOnline(
  lastSeen: string | null | undefined,
  status: string,
  now = Date.now(),
) {
  return status === "connected" && connectBridgeIsOnline(lastSeen, now);
}
