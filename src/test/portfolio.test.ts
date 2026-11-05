import { describe, it, expect } from "vitest";
import { portfolioFileExtension, PORTFOLIO_MAX_BYTES } from "@/lib/portfolio";

describe("portfolio photo validation", () => {
  it("accepts JPG, PNG and WebP", () => {
    expect(portfolioFileExtension({ type: "image/jpeg", size: 1024 })).toBe("jpg");
    expect(portfolioFileExtension({ type: "image/png", size: 1024 })).toBe("png");
    expect(portfolioFileExtension({ type: "image/webp", size: 1024 })).toBe("webp");
  });
  it("rejects executable image formats", () => {
    expect(() => portfolioFileExtension({ type: "image/svg+xml", size: 1024 })).toThrow();
  });
  it("enforces the 5 MB size limit", () => {
    expect(PORTFOLIO_MAX_BYTES).toBe(5242880);
    expect(portfolioFileExtension({ type: "image/jpeg", size: 5242880 })).toBe("jpg");
    expect(() => portfolioFileExtension({ type: "image/jpeg", size: 5242881 })).toThrow();
  });
  it("rejects empty files", () => {
    expect(() => portfolioFileExtension({ type: "image/jpeg", size: 0 })).toThrow();
  });
});