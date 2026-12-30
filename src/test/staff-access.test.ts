import { describe, expect, it, vi } from "vitest";
import { provisionStaffAccount } from "@/lib/staff-access";

const input = { email: "STAFF@example.invalid", password: "Temp-only-4729!", full_name: "ZZTEST Staff", role: "professional" as const, professional_id: "00000000-0000-4000-8000-000000000001" };
function fixture() {
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  rpc.mockResolvedValueOnce({ data: "one-use-ticket", error: null });
  const createUser = vi.fn().mockResolvedValue({ data: { user: { id: "new-user" } }, error: null });
  const deleteUser = vi.fn().mockResolvedValue({ error: null });
  const admin = { createUser, deleteUser };
  return { rpc, createUser, deleteUser, admin: admin as unknown as Parameters<typeof provisionStaffAccount>[0], client: { rpc } as unknown as Parameters<typeof provisionStaffAccount>[1] };
}
describe("authorized staff provisioning", () => {
  it("requires an admin-issued email-bound ticket before creating Auth user", async () => {
    const f = fixture();
    await expect(provisionStaffAccount(f.admin, f.client, input)).resolves.toEqual({ ok: true });
    expect(f.rpc).toHaveBeenNthCalledWith(1, "begin_staff_provisioning", { _email: "staff@example.invalid" });
    expect(f.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: "staff@example.invalid", user_metadata: { full_name: input.full_name, staff_provisioning_token: "one-use-ticket" } }));
    expect(f.rpc).toHaveBeenCalledWith("manage_staff_access", expect.objectContaining({ _role: "professional", _professional: input.professional_id, _creating: true }));
  });
  it("does not create an account when authorization is refused", async () => {
    const f = fixture();
    f.rpc.mockReset().mockResolvedValue({ data: null, error: { message: "denied" } });
    await expect(provisionStaffAccount(f.admin, f.client, input)).rejects.toThrow("autorizar");
    expect(f.createUser).not.toHaveBeenCalled();
  });
  it("releases ticket after Auth failure without deleting an existing account", async () => {
    const f = fixture();
    f.createUser.mockResolvedValue({ data: { user: null }, error: { message: "already registered" } });
    await expect(provisionStaffAccount(f.admin, f.client, input)).rejects.toThrow("E-mail já cadastrado");
    expect(f.rpc).toHaveBeenCalledWith("cancel_staff_provisioning", { _token: "one-use-ticket" });
    expect(f.deleteUser).not.toHaveBeenCalled();
  });
  it("surfaces the provider's password rejection so the admin can choose another one", async () => {
    const f = fixture();
    f.createUser.mockResolvedValue({ data: { user: null }, error: { message: "Password is known to be weak and easy to guess, please choose a different one." } });
    await expect(provisionStaffAccount(f.admin, f.client, input)).rejects.toThrow("weak and easy to guess");
    expect(f.deleteUser).not.toHaveBeenCalled();
  });
  it("removes only the newly created account if role linking fails", async () => {
    const f = fixture();
    f.rpc.mockReset().mockResolvedValueOnce({ data: "one-use-ticket", error: null }).mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ data: false, error: { message: "link refused" } });
    await expect(provisionStaffAccount(f.admin, f.client, input)).rejects.toThrow("link refused");
    expect(f.deleteUser).toHaveBeenCalledExactlyOnceWith("new-user");
  });
});