import { useMemo } from "react";
import { QRCode, QRErrorCorrectLevel } from "@/lib/vendor/qrcode.js";

/** QR Code desenhado em SVG, sem serviço externo: o token não sai do navegador. */
export function QrCode({ value, className }: { value: string; className?: string }) {
  const { path, size } = useMemo(() => {
    // Tokens novos cabem na versão 2; os antigos (mais longos) precisam da 4.
    const qr = new QRCode(value.length <= 26 ? 2 : 4, QRErrorCorrectLevel.M);
    qr.addData(value);
    qr.make();
    const path = qr.modules.map((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : "")).join("")).join("");
    return { path, size: qr.modules.length + 8 };
  }, [value]);

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label="QR Code do token de retirada" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
