import { SectionCard } from "@/components/section-card";

export default function DemoPage() {
  return (
    <SectionCard
      eyebrow="Developer route"
      title="Demo notes now live in the README"
      description="This route is intentionally de-emphasised in v0.2. The operating workflow now lives in Applications Workbench, Intervention Queue, Upload Centre, CX Insights, and Metrics Dashboard."
    >
      <p className="text-sm leading-7 text-slate-700">
        Use the repository README for the walkthrough script if you need a guided demo sequence.
      </p>
    </SectionCard>
  );
}
