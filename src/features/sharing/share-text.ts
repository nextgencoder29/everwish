/** The words that go with a shared tree link. */
export const shareText = (ownerName: string, title: string) => `Leave a wish on ${ownerName}'s Everwish tree, "${title}"!`;

/** File name for a downloaded tree image or QR code: "everwish-maras-winter-wishes.png". */
export function shareFileName(title: string, suffix = "") {
  const base = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `everwish-${base || "tree"}${suffix ? `-${suffix}` : ""}.png`;
}

/** wa.me link that opens WhatsApp (app or web) with the message and link filled in. */
export const whatsappHref = (text: string, url: string) => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
