export default function LoansAssetsLoading() {
  return (
    <div className="animate-pulse space-y-8">
      <div className="h-10 w-72 rounded-xl bg-sage-100" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-24 rounded-2xl border border-sage-100 bg-white"
          />
        ))}
      </div>
      <div className="h-64 rounded-2xl border border-sage-100 bg-white" />
      <div className="h-64 rounded-2xl border border-sage-100 bg-white" />
    </div>
  );
}
