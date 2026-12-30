import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConnectQrCode } from "@/components/connect-qr";

describe("QR de vinculação", () => {
  it("desenha localmente o conteúdo recebido da ponte", () => {
    const { container } = render(<ConnectQrCode value="fixture-qr-content" />);
    expect(container.querySelector("svg")).toHaveAttribute("role", "img");
    expect(container.querySelector("path")?.getAttribute("d")?.length).toBeGreaterThan(0);
  });
});
