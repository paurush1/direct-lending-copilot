import Link from "next/link";

import type { OperatingQueueSummary } from "@/lib/operating-queues";
import { ui } from "@/lib/ui";

export function OperatingQueueSelector({
  queues,
  selectedKey,
  onSelect,
}: {
  queues: OperatingQueueSummary[];
  selectedKey?: string;
  onSelect?: (key: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:[grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
      {queues.map((queue) => {
        const active = queue.key === selectedKey;
        const className = active ? ui.queueActive : ui.queueInactive;
        const content = (
          <div className="flex min-h-[4.5rem] w-full items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-5">{queue.label}</p>
              <p className={`mt-1 text-xs leading-5 ${active ? "text-slate-200" : "text-slate-700"}`}>
                {queue.shortDescription}
              </p>
            </div>
            <span
              className={`inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-xs font-semibold ${
                active
                  ? "bg-white/14 text-white"
                  : "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
              }`}
            >
              {queue.count}
            </span>
          </div>
        );

        if (onSelect) {
          return (
            <button
              key={queue.key}
              type="button"
              onClick={() => onSelect(queue.key)}
              className={className}
            >
              {content}
            </button>
          );
        }

        return (
          <Link key={queue.key} href={queue.href} className={className}>
            {content}
          </Link>
        );
      })}
    </div>
  );
}
