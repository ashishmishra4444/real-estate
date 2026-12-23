export default function PropertyDetailsLoading() {
  return (
    <div className="animate-pulse">
      {/* Hero image skeleton */}
      <div className="w-full h-[360px] md:h-[450px] bg-primary-200" />

      {/* Main two-column layout matching search/[id]/page.tsx */}
      <div className="flex flex-col md:flex-row justify-center gap-10 mx-10 md:w-2/3 md:mx-auto mt-16 mb-8">
        <div className="order-2 md:order-1 flex-1 space-y-6">
          <div className="space-y-3">
            <div className="h-8 w-2/3 rounded-lg bg-primary-200" />
            <div className="h-4 w-1/3 rounded bg-primary-100" />
          </div>
          <div className="grid grid-cols-3 gap-4 pt-2">
            <div className="h-16 rounded-xl bg-primary-100" />
            <div className="h-16 rounded-xl bg-primary-100" />
            <div className="h-16 rounded-xl bg-primary-100" />
          </div>
          <div className="space-y-2.5 pt-2">
            <div className="h-4 w-full rounded bg-primary-100" />
            <div className="h-4 w-5/6 rounded bg-primary-100" />
            <div className="h-4 w-4/6 rounded bg-primary-100" />
          </div>
          <div className="h-64 w-full rounded-xl bg-primary-100" />
        </div>

        <div className="order-1 md:order-2 w-full md:w-80 shrink-0">
          <div className="h-64 rounded-2xl border border-primary-200 bg-primary-50" />
        </div>
      </div>
    </div>
  );
}
