import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/*
 * Buttons from the owner's red-and-cream template:
 *  - gold:    the solid red pill ("Open door 1", "Show at the counter"), white text, soft red shadow
 *  - outline: white pill with a warm hairline, dark text and a red icon
 *  - ring:    round white button with a red glyph (arrows, edit, delete …)
 * ("gold" keeps its name from the first theme so every screen follows.)
 */

type Variant = "gold" | "outline";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full px-6 h-12 text-[16px] font-semibold " +
  "transition-[transform,box-shadow,background-color,border-color,opacity] duration-150 select-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300 " +
  "disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]";

const variants: Record<Variant, string> = {
  gold:
    "text-ink-on-gold bg-gold-400 shadow-gold-glow hover:bg-gold-300 [&_svg]:text-ink-on-gold",
  outline:
    "text-snow bg-white border border-line shadow-[0_1px_2px_rgb(70_35_20/0.06)] hover:border-gold-muted [&_svg]:text-gold-300 " +
    "aria-pressed:border-gold-300 aria-pressed:bg-blush aria-pressed:text-gold-500",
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
        "inline-flex shrink-0 items-center justify-center rounded-full border border-line bg-white text-gold-300 shadow-[0_1px_2px_rgb(70_35_20/0.08)]",
        "transition hover:border-gold-300 hover:shadow-ring-glow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300",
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
