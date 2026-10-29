const RANK: Record<string, number> = { simulated: 0, accepted: 1, sent: 2, delivered: 3, read: 4, failed: 5, received: 0 };
/** Higher rank wins; an older "sent" never overwrites "delivered" or "read". */
export const statusRank = (s: string) => RANK[s] ?? 0;
export function nextStatus(current: string, incoming: string) {
  if (incoming === "failed") return "failed";
  return statusRank(incoming) > statusRank(current) ? incoming : current;
}
