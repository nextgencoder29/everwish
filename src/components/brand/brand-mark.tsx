import { TreePine } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The Everwish mark in the owner's red-and-cream template: a round holly-green
 * badge with a white tree, then the name in dark ink (like the template's
 * "Coffee shop" header).
 */
export function BrandMark({ className, size = "md" }: { className?: string; size?: "sm" | "md" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden
        className={cn(
          "grid shrink-0 place-items-center rounded-full bg-holly text-white shadow-[0_4px_10px_-2px_rgb(31_107_78/0.5)]",
          size === "md" ? "size-9" : "size-8",
        )}
      >
        <TreePine className={size === "md" ? "size-5" : "size-[18px]"} strokeWidth={2.2} />
      </span>
      <span className={cn("font-semibold tracking-tight text-snow", size === "md" ? "text-[22px]" : "text-[19px]")}>Everwish</span>
    </span>
  );
}
