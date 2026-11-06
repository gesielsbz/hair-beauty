import { describe, expect, it } from "vitest";
import { oauthReturnPath } from "@/lib/oauth-return-path";

describe("OAuth return paths", () => {
  it("preserves the consent authorization and fragment", () => {
    expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=test%2Bvalue#decision")).toBe("/.lovable/oauth/consent?authorization_id=test%2Bvalue#decision");
  });
  it.each(["//outside.invalid", "/\\outside.invalid", "https://outside.invalid", "/path\nnext", null])("rejects unsafe path %s", value => {
    expect(oauthReturnPath(value)).toBe("/");
  });
});