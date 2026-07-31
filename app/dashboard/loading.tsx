export default function DashboardLoading() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-10 w-64 rounded-xl bg-sage-100" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="h-24 rounded-2xl border border-sage-100 bg-white"
          />
        ))}
      </div>
      <div className="h-40 rounded-2xl border border-sage-100 bg-white" />
      <div className="h-56 rounded-2xl border border-sage-100 bg-white" />
    </div>
  );
}
