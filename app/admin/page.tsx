import Link from "next/link";

import { SectionCard } from "@/components/section-card";

const adminLinks = [
  { href: "/systems", label: "Source configuration", description: "Send JSON source payloads, validate the import path and show Supabase commit proof." },
  { href: "/products", label: "Credential status", description: "Review public-product source status and governed refresh configuration." },
];

export default function AdminPage() {
  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Admin"
        title="Source configuration and credentials"
        description="Admin is reserved for the API payload demonstration and credential/source status checks."
      >
        <div className="grid gap-4 md:grid-cols-2">
          {adminLinks.map((item) => (
            <Link key={item.href} href={item.href} className="rounded-[1.5rem] border border-slate-300 bg-white p-5 text-slate-950 transition hover:border-teal-700 hover:bg-teal-50">
              <span className="font-semibold">{item.label}</span>
              <span className="mt-2 block text-sm leading-6 text-slate-700">{item.description}</span>
            </Link>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
