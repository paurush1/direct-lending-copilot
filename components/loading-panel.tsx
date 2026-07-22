export function LoadingPanel({ label = "Loading workspace..." }: { label?: string }) {
  return (
    <div className="rounded-[2rem] border border-slate-200 bg-white p-10 text-center shadow-sm">
      <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-slate-950" />
      <p className="mt-4 text-sm font-medium text-slate-700">{label}</p>
    </div>
  );
}
