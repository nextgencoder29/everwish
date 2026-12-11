import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/*
 * Buttons rebuilt from the "Button Illustrations" panel of the asset-pack sheet:
 *  - gold:    gold gradient pill, dark text + dark leading icon, soft gold glow
 *  - outline: near-black pill, hairline border, light text, gold leading icon
 *  - ring:    circular gold outline with a gold glyph (arrows, edit, delete …)
 */

type Variant = "gold" | "outline";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full px-6 h-11 text-[17px] font-medium tracking-[0.01em] " +
  "transition-[transform,box-shadow,background-color,border-color,opacity] duration-150 select-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300 " +
  "disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]";

const variants: Record<Variant, string> = {
  gold:
    "text-ink-on-gold bg-[linear-gradient(180deg,#ffdf94_0%,#fbc865_55%,#f3b24c_100%)] shadow-gold-glow " +
    "hover:brightness-105 [&_svg]:text-ink-on-gold",
  outline:
    "text-snow bg-night-850 border border-white/15 hover:border-gold-muted [&_svg]:text-gold-300 " +
    "aria-pressed:border-gold-300 aria-pressed:shadow-ring-glow",
};

export function buttonClass(variant: Variant = "gold", className?: string) {
  return cn(base, variants[variant], className);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: ReactNode };

export function Button({ variant = "gold", icon, className, children, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, className)} {...props}>
      {icon}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "gold",
  icon,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; icon?: ReactNode }) {
  return (
    <Link className={buttonClass(variant, className)} {...props}>
      {icon}
      {children}
    </Link>
  );
}

type RingProps = ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: "sm" | "md" };

export function RingButton({ label, size = "md", className, children, type = "button", ...props }: RingProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-gold-400 text-gold-300",
        "transition hover:shadow-ring-glow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
        "disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-[46%]",
        size === "md" ? "size-11" : "size-9",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
