"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, Download, ImageDown, Link2, Loader2, Mail, MessageCircle, QrCode, Send, Share2, X } from "lucide-react";
import { Button, RingButton, buttonClass } from "@/components/ui/button";
import { playSfx } from "@/features/audio/sfx";
import { qrPngDataUrl, qrSvg } from "@/features/sharing/qr";
import { shareFileName, shareText, whatsappHref } from "@/features/sharing/share-text";

const canNativeShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/**
 * Share a tree: copy the link, the device's share sheet (phones; with the tree's
 * picture where supported), WhatsApp and other apps, a QR code, or a picture of
 * the tree to download. Everything points at the tree's canonical, unique URL.
 *
 * `url` is the full link; `imagePath` is the tree's image route (…/image).
 */
export function ShareControls({ url, imagePath, title, ownerName }: { url: string; imagePath: string; title: string; ownerName: string }) {
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const native = useSyncExternalStore(() => () => {}, canNativeShare, () => false);
  const text = shareText(ownerName, title);
  const q = encodeURIComponent;
  const portrait = `${imagePath}?format=portrait`;
  const preview = `${imagePath}?format=og`;

  // Phones: have the tree picture ready, so the share sheet opens straight from the tap
  // (browsers only allow sharing for a few seconds after it).
  const imageFile = useRef<File | null>(null);
  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    fetch(portrait)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || cancelled) return;
        const file = new File([blob], shareFileName(title), { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) imageFile.current = file;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [native, portrait, title]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("ok");
      playSfx("copy");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2500);
  }

  async function share() {
    playSfx("tap");
    const file = imageFile.current;
    try {
      await navigator.share(file ? { title, text: `${text} ${url}`, url, files: [file] } : { title, text, url });
    } catch (e) {
      // Cancelled is fine; some apps refuse files: fall back to the link alone.
      if (file && (e as DOMException)?.name !== "AbortError") await navigator.share({ title, text, url }).catch(() => undefined);
    }
  }

  const links = [
    { label: "Telegram", icon: <Send className="size-4" />, href: `https://t.me/share/url?url=${q(url)}&text=${q(text)}` },
    { label: "X", icon: null, href: `https://x.com/intent/post?text=${q(text)}&url=${q(url)}` },
    { label: "Facebook", icon: null, href: `https://www.facebook.com/sharer/sharer.php?u=${q(url)}` },
    { label: "Email", icon: <Mail className="size-4" />, href: `mailto:?subject=${q(title)}&body=${q(`${text}\n\n${url}`)}` },
  ];

  return (
    <div className="space-y-4" data-testid="share-controls">
      {/* Link + copy */}
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-night-950/60 py-1.5 pr-1.5 pl-3">
        <Link2 className="size-4 shrink-0 text-gold-300" aria-hidden />
        <input
          readOnly
          value={url}
          aria-label="Tree link"
          data-testid="share-url"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-mist outline-none"
        />
        <Button
          variant="outline"
          className="h-9 shrink-0 px-4 text-[15px]"
          icon={copied === "ok" ? <Check className="size-4" /> : <Copy className="size-4" />}
          onClick={copy}
          data-testid="share-copy"
        >
          {copied === "ok" ? "Copied!" : "Copy link"}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {copied === "ok" ? "Link copied" : ""}
      </p>
      {copied === "failed" ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t copy automatically. Select the link above and copy it.</p>
      ) : null}

      {/* Main ways to share */}
      <div className="flex flex-wrap gap-2">
        {native ? (
          <Button className="h-10 px-4 text-[15px]" icon={<Share2 className="size-4" />} onClick={share} data-testid="share-native">
            Share…
          </Button>
        ) : null}
        <a
          href={whatsappHref(text, url)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass(native ? "outline" : "gold", "h-10 px-4 text-[15px]")}
          aria-label="Share on WhatsApp"
          data-testid="share-whatsapp"
          onClick={() => playSfx("tap")}
        >
          <MessageCircle className="size-4" />
          WhatsApp
        </a>
        <QrButton url={url} title={title} ownerName={ownerName} portrait={portrait} />
        <a
          href={`${portrait}&download=1`}
          download={shareFileName(title)}
          className={buttonClass("outline", "h-10 px-4 text-[15px]")}
          data-testid="share-download"
          onClick={() => playSfx("tap")}
        >
          <ImageDown className="size-4" />
          Download image
        </a>
      </div>

      <div className="flex flex-wrap gap-2">
        {links.map((l) => (
          <a
            key={l.label}
            href={l.href}
            target={l.label === "Email" ? undefined : "_blank"}
            rel="noopener noreferrer"
            className={buttonClass("outline", "h-9 px-3.5 text-[14px]")}
            aria-label={`Share on ${l.label}`}
          >
            {l.icon}
            {l.label}
          </a>
        ))}
      </div>

      {/* What the link looks like when shared */}
      <figure className="space-y-2" data-testid="share-preview">
        <figcaption className="text-[13px] text-fog">Link preview, as friends see it in their chats</figcaption>
        <div className="overflow-hidden rounded-xl border border-white/10 bg-night-950/60">
          {/* Resized by the image optimizer: the card itself is a 1200×630 PNG of ~450 KB. */}
          <Image src={preview} alt={`Preview of ${title}`} width={1200} height={630} sizes="(min-width: 1024px) 420px, 92vw" className="aspect-[1200/630] w-full bg-night-900 object-cover" />
          <div className="px-3 py-2">
            <p className="truncate text-[14px] text-snow">{title}</p>
            <p className="truncate text-[12px] text-fog">{url.replace(/^https?:\/\//, "")}</p>
          </div>
        </div>
      </figure>
    </div>
  );
}

/** "QR code" button and its dialog: the code for the tree's link, with downloads. */
function QrButton({ url, title, ownerName, portrait }: { url: string; title: string; ownerName: string; portrait: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function open() {
    playSfx("open");
    dialog.current?.showModal();
    if (!svg) setSvg(await qrSvg(url));
  }

  async function downloadPng() {
    setSaving(true);
    try {
      const a = document.createElement("a");
      a.href = await qrPngDataUrl(url, 1024);
      a.download = shareFileName(title, "qr");
      a.click();
      playSfx("tap");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="h-10 px-4 text-[15px]" icon={<QrCode className="size-4" />} onClick={open} data-testid="share-qr">
        QR code
      </Button>
      <dialog
        ref={dialog}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        aria-labelledby="qr-dialog-title"
        data-testid="qr-dialog"
        className="m-auto w-[min(92vw,380px)] bg-transparent p-0 backdrop:bg-night-950/75 backdrop:backdrop-blur-sm open:animate-[dialog-in_220ms_ease-out]"
      >
        <div className="rounded-2xl border border-line bg-night-900 p-5 text-center">
          <div className="flex items-start justify-between gap-3 text-left">
            <div>
              <h2 id="qr-dialog-title" className="text-[20px] font-medium text-snow">Scan to leave a wish</h2>
              <p className="text-[14px] text-fog">{ownerName}&apos;s tree · {title}</p>
            </div>
            <RingButton label="Close" size="sm" onClick={() => dialog.current?.close()}>
              <X aria-hidden />
            </RingButton>
          </div>
          {svg ? (
            <div
              role="img"
              aria-label={`QR code for ${url}`}
              data-testid="qr-code"
              data-url={url}
              className="mx-auto mt-4 aspect-square w-full max-w-[260px] overflow-hidden rounded-xl bg-paper [&_svg]:size-full"
              // The SVG comes from the qrcode library, built from our own URL.
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <div className="mx-auto mt-4 flex aspect-square w-full max-w-[260px] items-center justify-center rounded-xl bg-paper">
              <Loader2 className="size-6 animate-spin text-night-900" aria-label="Making the QR code" />
            </div>
          )}
          <p className="mt-3 truncate text-[13px] text-mist">{url.replace(/^https?:\/\//, "")}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button
              className="h-10 px-4 text-[15px]"
              icon={saving ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              onClick={downloadPng}
              disabled={saving}
              data-testid="qr-download"
            >
              Download QR
            </Button>
            <a href={`${portrait}&download=1`} download={shareFileName(title)} className={buttonClass("outline", "h-10 px-4 text-[15px]")} data-testid="qr-card-download">
              <ImageDown className="size-4" />
              Tree card with QR
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}
