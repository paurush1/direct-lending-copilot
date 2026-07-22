import { cn } from "@/lib/utils";

const tones = {
  slate: "border-slate-300 bg-slate-100 text-slate-800",
  navy: "border-slate-950 bg-slate-950 text-white",
  teal: "border-teal-700 bg-teal-50 text-teal-900",
  green: "border-emerald-700 bg-emerald-50 text-emerald-900",
  amber: "border-amber-500 bg-amber-50 text-amber-950",
  red: "border-rose-600 bg-rose-50 text-rose-950",
  blue: "border-blue-300 bg-blue-50 text-blue-900",
  white: "border-slate-300 bg-white text-slate-800",
};

export function StatusPill({
  label,
  tone = "slate",
}: {
  label: string;
  tone?: keyof typeof tones;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-h-9 max-w-full items-center justify-center rounded-full border px-3 py-1.5 text-center text-xs font-semibold leading-4 tracking-wide",
        tones[tone],
      )}
    >
      {label}
    </span>
  );
}
