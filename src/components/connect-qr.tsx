import QRCode from "qrcode";
import { useMemo } from "react";

const QUIET_ZONE = 4;

/** O QR é desenhado localmente; seu conteúdo nunca é enviado a um gerador externo. */
export function ConnectQrCode({ value }: { value: string }) {
  const { path, size } = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: "L" });
    let d = "";
    for (let row = 0; row < modules.size; row++)
      for (let column = 0; column < modules.size; column++)
        if (modules.get(row, column)) d += `M${column + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
    return { path: d, size: modules.size + QUIET_ZONE * 2 };
  }, [value]);

  return (
    <svg
      className="h-64 w-64 rounded-md bg-card p-3 text-foreground"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="QR code para vincular o WhatsApp"
      shapeRendering="crispEdges"
      data-testid="connect-qr-code"
    >
      <rect width={size} height={size} fill="var(--card)" />
      <path d={path} fill="var(--foreground)" />
    </svg>
  );
}
