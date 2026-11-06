import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc })) }));
import { staffClient } from "@/lib/mcp/supabase";

const context = (token: string | undefined, id: string | undefined) => ({
  getToken: () => token, getUserId: () => id,
}) as ToolContext;

describe("MCP active staff boundary", () => {
  it("rejects an unauthenticated caller", async () => {
    await expect(staffClient(context(undefined, undefined))).rejects.toThrow("Entre na sua conta");
  });
  it("rejects an inactive or roleless caller", async () => {
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(staffClient(context("test-token", "test-user"))).rejects.toThrow("equipe ativa");
  });
  it("fails closed when the permission lookup fails", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: { message: "offline" } });
    await expect(staffClient(context("test-token", "test-user"))).rejects.toThrow("equipe ativa");
  });
  it("checks the verified caller rather than a tool argument", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await staffClient(context("test-token", "verified-user"));
    expect(rpc).toHaveBeenLastCalledWith("is_staff", { _user_id: "verified-user" });
  });
});