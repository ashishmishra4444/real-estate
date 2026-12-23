export default function SearchLoading() {
  return (
    <div className="w-full h-full mx-auto px-5 flex flex-col overflow-hidden animate-pulse">
      {/* Filters bar skeleton */}
      <div className="h-14 my-3 rounded-xl bg-primary-100 shrink-0" />

      {/* Map + Listings skeleton */}
      <div className="flex flex-1 min-h-0 overflow-hidden gap-3 mb-5">
        <div className="basis-5/12 grow rounded-xl bg-primary-200" />
        <div className="basis-4/12 min-w-[300px] space-y-3 overflow-hidden">
          <div className="h-44 rounded-xl bg-primary-100" />
          <div className="h-44 rounded-xl bg-primary-100" />
          <div className="h-44 rounded-xl bg-primary-100" />
        </div>
      </div>
    </div>
  );
}
