export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">
          Operations Foundation
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
          Field Service Dispatch
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600">
          Foundation workspace for coordinating field service technicians across
          plumbing, HVAC, and appliance repair jobs.
        </p>
        <div className="mt-6 border-t border-slate-100 pt-4 text-sm text-slate-500">
          Session 1: Monorepo architecture, PostgreSQL schema, and API health
          verification.
        </div>
      </div>
    </main>
  );
}
