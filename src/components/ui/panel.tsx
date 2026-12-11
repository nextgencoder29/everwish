import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** White rounded card on the cream page with a red line-icon title, as in the owner's template. */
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
        "rounded-[28px] border border-line/70 bg-white p-5 shadow-card sm:p-6",
        className,
      )}
    >
      {title ? (
        <header className="mb-5 flex items-center gap-3">
          {icon ? <span className="text-gold-300 [&_svg]:size-6 [&_svg]:stroke-[1.5]">{icon}</span> : null}
          <h2 className="text-[21px] leading-tight font-semibold tracking-tight text-snow">
            {title}
            {hint ? <span className="ml-2 text-[15px] font-normal text-mist">{hint}</span> : null}
          </h2>
        </header>
      ) : null}
      {children}
    </section>
  );
}
