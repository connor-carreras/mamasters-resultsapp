import { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SectionCardProps {
  title: ReactNode;
  /** Optional content rendered on the right side of the navy header band. */
  meta?: ReactNode;
  /** Optional secondary band rendered directly under the navy header, before
   *  the white body. Styled in `bg-navy-light` so it reads as an extension of
   *  the header stripe rather than part of the body. */
  subHeader?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Title alignment when there's no `meta`. Defaults to centered. */
  titleAlign?: "center" | "left";
}

/**
 * USSA-style result card: navy band header with a centered white title,
 * white body with thin border. Used for table sections, result summaries, etc.
 */
export function SectionCard({
  title,
  meta,
  subHeader,
  children,
  className,
  bodyClassName,
  titleAlign = "center",
}: SectionCardProps) {
  return (
    <div
      className={cn(
        "rounded-xl overflow-hidden bg-white border border-border/60 shadow-[0_4px_16px_-4px_rgba(15,32,70,0.12),0_2px_6px_-2px_rgba(15,32,70,0.08)]",
        className
      )}
    >
      <div className="bg-navy text-navy-foreground px-5 py-3 font-semibold tracking-wide">
        {meta ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <div className="flex-1 sm:text-left">{title}</div>
            <div className="shrink-0 text-sm font-medium text-white/85 tabular-nums">{meta}</div>
          </div>
        ) : (
          <div className={titleAlign === "left" ? "text-left" : "text-center"}>{title}</div>
        )}
      </div>
      {subHeader && (
        // text-sm + font-medium mirrors the meta slot in the navy header so the
        // sub-band text reads as a continuation of the same typographic stack.
        <div className="bg-navy-light text-white px-5 py-2 text-sm font-medium">{subHeader}</div>
      )}
      <div className={cn("p-3 sm:p-4 md:p-6", bodyClassName)}>{children}</div>
    </div>
  );
}
