export default function AssetsLoading() {
  return (
    <div className="space-y-8">
      <div className="h-24 animate-pulse rounded-2xl bg-sage-100" />
      <div className="grid gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-2xl bg-sage-100"
          />
        ))}
      </div>
      <div className="h-80 animate-pulse rounded-2xl bg-sage-100" />
    </div>
  );
}
