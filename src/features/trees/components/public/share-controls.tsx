"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Check, Copy, Download, ImageDown, Link2, Loader2, Mail, MessageCircle, QrCode, Send, Share2, X } from "lucide-react";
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

  // Instagram can't take a link from a website: share the tree card instead (the
  // phone's share sheet lists Instagram), with the link copied for a story's link
  // sticker or the bio. Computers get the card downloaded and the same tip.
  const [insta, setInsta] = useState<"idle" | "making" | "done" | "failed">("idle");
  async function instagram() {
    playSfx("tap");
    setInsta("making");
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    try {
      let file = imageFile.current;
      if (!file) {
        const res = await fetch(portrait);
        if (!res.ok) throw new Error(String(res.status));
        file = new File([await res.blob()], shareFileName(title), { type: "image/png" });
      }
      if (native && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch((e) => {
          if ((e as DOMException)?.name !== "AbortError") throw e;
        });
      } else {
        const href = URL.createObjectURL(file);
        const a = document.createElement("a");
        a.href = href;
        a.download = file.name;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 60_000);
      }
      setInsta("done");
    } catch {
      setInsta("failed");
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
      <div className="flex items-center gap-2 rounded-xl border border-line bg-night-950/60 py-1.5 pr-1.5 pl-3">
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
        <CardDownload src={portrait} fileName={shareFileName(title)} label="Download image" testId="share-download" />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="h-9 px-3.5 text-[14px]"
          icon={insta === "making" ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
          onClick={instagram}
          disabled={insta === "making"}
          aria-label="Share on Instagram"
          data-testid="share-instagram"
        >
          Instagram
        </Button>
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

      {insta === "done" ? (
        <p role="status" className="rounded-xl border border-line bg-night-850 px-3 py-2 text-[14px] text-mist" data-testid="instagram-tip">
          {native ? "Pick Instagram to post your tree card." : "Your tree card is downloaded."} The link is copied: add it to your story with a
          link sticker, or put it in your bio.
        </p>
      ) : insta === "failed" ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t make your tree card. Try again.</p>
      ) : null}

      {/* What the link looks like when shared */}
      <figure className="space-y-2" data-testid="share-preview">
        <figcaption className="text-[13px] text-fog">Link preview, as friends see it in their chats</figcaption>
        <div className="overflow-hidden rounded-xl border border-line bg-night-950/60">
          {/* The route's own half-size PNG: Vercel's optimizer can't use a dynamic route as its source. */}
          <Image src={`${preview}&size=small`} alt={`Preview of ${title}`} width={1200} height={630} unoptimized className="aspect-[1200/630] w-full bg-night-900 object-cover" />
          <div className="px-3 py-2">
            <p className="truncate text-[14px] text-snow">{title}</p>
            <p className="truncate text-[12px] text-fog">{url.replace(/^https?:\/\//, "")}</p>
          </div>
        </div>
      </figure>
    </div>
  );
}

/**
 * Downloads the tree card (the picture with the QR code). The server takes a few
 * seconds to draw it, so this fetches it while showing "Making card…", then saves
 * it; a plain download link gave no sign of life meanwhile and looked broken.
 */
function CardDownload({ src, fileName, label, testId }: { src: string; fileName: string; label: string; testId: string }) {
  const [state, setState] = useState<"idle" | "making" | "failed">("idle");

  async function download() {
    playSfx("tap");
    setState("making");
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = fileName;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
      setState("idle");
    } catch {
      setState("failed");
      setTimeout(() => setState("idle"), 4000);
    }
  }

  return (
    <Button
      variant="outline"
      className="h-10 px-4 text-[15px]"
      icon={state === "making" ? <Loader2 className="size-4 animate-spin" /> : <ImageDown className="size-4" />}
      onClick={download}
      disabled={state === "making"}
      aria-live="polite"
      data-testid={testId}
    >
      {state === "making" ? "Making card…" : state === "failed" ? "Couldn't make it, try again" : label}
    </Button>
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
        className="m-auto w-[min(92vw,380px)] bg-transparent p-0 backdrop:bg-[#1f1714]/55 backdrop:backdrop-blur-sm open:animate-[dialog-in_220ms_ease-out]"
      >
        <div className="rounded-2xl border border-line bg-night-900 p-5 text-center">
          <div className="flex items-start justify-between gap-3 text-left">
            <div>
              <h2 id="qr-dialog-title" className="text-[20px] font-medium text-snow">Scan to leave a wish</h2>
              <p className="text-[14px] text-fog">{title === `${ownerName}'s tree` ? title : `${ownerName}'s tree · ${title}`}</p>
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
            <CardDownload src={portrait} fileName={shareFileName(title)} label="Tree card with QR" testId="qr-card-download" />
          </div>
        </div>
      </dialog>
    </>
  );
}
