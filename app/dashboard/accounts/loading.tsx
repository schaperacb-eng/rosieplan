export default function AccountsLoading() {
  return (
    <div className="space-y-8">
      <div className="h-24 animate-pulse rounded-2xl bg-sage-100" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-24 animate-pulse rounded-2xl bg-sage-100" />
        <div className="h-24 animate-pulse rounded-2xl bg-sage-100" />
      </div>
      <div className="h-48 animate-pulse rounded-2xl bg-sage-100" />
    </div>
  );
}
