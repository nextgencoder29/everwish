import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Dark rounded panel with a gold line-icon title, as on every panel of the asset-pack sheet. */
export function Panel({
  icon,
  title,
  hint,
  children,
  className,
}: {
  icon?: ReactNode;
  title?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border border-line bg-night-900/90 p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.03)] sm:p-6",
        className,
      )}
    >
      {title ? (
        <header className="mb-5 flex items-center gap-3">
          {icon ? <span className="text-gold-300 [&_svg]:size-6 [&_svg]:stroke-[1.5]">{icon}</span> : null}
          <h2 className="text-[22px] leading-tight font-medium text-snow">
            {title}
            {hint ? <span className="ml-2 text-[15px] font-normal text-mist">{hint}</span> : null}
          </h2>
        </header>
      ) : null}
      {children}
    </section>
  );
}
