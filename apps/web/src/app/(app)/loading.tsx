export default function AppRouteLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true">
      <div className="space-y-2">
        <div className="h-7 w-56 rounded-lg bg-[#E2E8F0]" />
        <div className="h-4 w-72 rounded-md bg-[#E2E8F0]" />
      </div>
      <div className="h-44 rounded-2xl border border-[#DCE2EA] bg-white p-6" />
      <div className="h-64 rounded-2xl border border-[#DCE2EA] bg-white p-6" />
    </div>
  );
}
