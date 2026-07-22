import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="max-w-xl rounded-[2rem] border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.24em] text-teal-700">
          Not found
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950">
          This application workspace could not be found.
        </h1>
        <p className="mt-4 text-sm leading-7 text-slate-600">
          Try the applications workbench or import a new file through Upload Centre.
        </p>
        <Link
          href="/applications"
          className="mt-6 inline-flex rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          Back to applications
        </Link>
      </div>
    </div>
  );
}
