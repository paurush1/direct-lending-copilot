import Link from "next/link";
import { ui } from "@/lib/ui";

export function EmptyState({
  title,
  description,
  ctaHref,
  ctaLabel,
}: {
  title: string;
  description: string;
  ctaHref?: string;
  ctaLabel?: string;
}) {
  return (
    <div className="rounded-[2rem] border border-dashed border-slate-300 bg-white p-10 text-center">
      <h3 className="text-xl font-semibold tracking-tight text-slate-950">{title}</h3>
      <p className="mt-3 text-sm leading-7 text-slate-700">{description}</p>
      {ctaHref && ctaLabel ? (
        <Link
          href={ctaHref}
          className={`mt-5 ${ui.buttonPrimary}`}
        >
          {ctaLabel}
        </Link>
      ) : null}
    </div>
  );
}
