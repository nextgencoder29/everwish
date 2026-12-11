import QRCode from "qrcode";

/**
 * QR codes for a tree's link, drawn in the sheet's palette (night ink on a cream
 * card) so it scans reliably everywhere. Error correction "M" survives a little
 * damage or glare on a printed card.
 */
export const QR_DARK = "#020b14";
export const QR_LIGHT = "#f7f8f3";

const options = { errorCorrectionLevel: "M" as const, margin: 2, color: { dark: QR_DARK, light: QR_LIGHT } };

/** The QR code as an SVG document. */
export function qrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { ...options, type: "svg" });
}

/** The QR code as a PNG data URL, `size` pixels wide (browser: draws on a canvas). */
export function qrPngDataUrl(url: string, size = 1024): Promise<string> {
  return QRCode.toDataURL(url, { ...options, width: size });
}
