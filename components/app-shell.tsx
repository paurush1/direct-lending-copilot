"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { useApplicationStore } from "@/lib/application-store";
import { navigation, safetyDisclaimer } from "@/lib/site";
import { ui } from "@/lib/ui";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { activeRuleSimulation, clearRuleSimulation } = useApplicationStore();

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(15,118,110,0.06),_transparent_24%),linear-gradient(180deg,#f8fbfd_0%,#eef4f8_54%,#f5f7fa_100%)] text-slate-950">
      <div className="mx-auto flex min-h-screen w-full max-w-[1600px] flex-col px-3 py-5 sm:px-4 lg:px-5">
        <header className="rounded-[2rem] border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <Link href="/" className="text-xl font-semibold tracking-tight text-slate-950">
                Direct Lending Copilot
              </Link>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-700">
                Designed for direct digital home lenders where customers apply online and are supported by customer and lending operations teams.
              </p>
            </div>
            <nav className="flex flex-wrap gap-2">
              {navigation.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === item.href
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      active ? ui.navActive : ui.navInactive,
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </header>
        {activeRuleSimulation ? (
          <section className="mt-4 rounded-[1.5rem] border border-amber-300 bg-amber-50 px-5 py-4 text-amber-950 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.22em]">
                  Simulation mode
                </p>
                <p className="mt-1 text-sm font-semibold">
                  Viewing draft rule-set outcomes. No application records or active rules have been changed.
                </p>
                <p className="mt-1 text-xs">
                  {activeRuleSimulation.ruleSetName} · version{" "}
                  {activeRuleSimulation.ruleSetVersion}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/rules" className={ui.buttonSecondary}>
                  Return to Rule Simulation
                </Link>
                <button
                  type="button"
                  onClick={clearRuleSimulation}
                  className={ui.buttonPrimary}
                >
                  Exit simulation
                </button>
              </div>
            </div>
          </section>
        ) : null}
        <main className="flex-1 py-6">{children}</main>
        <footer className="mt-8 rounded-[2rem] border border-slate-200 bg-white px-5 py-4 text-sm leading-6 text-slate-700 shadow-sm">
          <p>{safetyDisclaimer}</p>
        </footer>
      </div>
    </div>
  );
}
