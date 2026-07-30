import { SectionCard } from "@/components/section-card";

export default function DemoPage() {
  return (
    <SectionCard
      eyebrow="Developer route"
      title="Demo notes now live in the README"
      description="This route is intentionally de-emphasised. The primary operating workflow now lives in Home, Applications, Data Hub, Rules, and Admin."
    >
      <p className="text-sm leading-7 text-slate-700">
        Use the repository README for the walkthrough script if you need a guided demo sequence.
      </p>
    </SectionCard>
  );
}
