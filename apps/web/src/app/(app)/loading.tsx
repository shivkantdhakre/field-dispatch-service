import { Skeleton } from '@/components/ui/skeleton';

export default function AppRouteLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-9 w-28 rounded-xl" />
      </div>
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="space-y-2">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-8 w-14" />
              <Skeleton className="h-3 w-28" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <Skeleton className="h-64 rounded-2xl border border-[#DCE6F5] bg-white lg:col-span-6" />
        <Skeleton className="h-64 rounded-2xl border border-[#DCE6F5] bg-white lg:col-span-6" />
      </div>
    </div>
  );
}
