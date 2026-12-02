type TransactionsInboxEmptyStateProps = {
  variant: "inbox_clear" | "tab_empty";
};

export default function TransactionsInboxEmptyState({
  variant,
}: TransactionsInboxEmptyStateProps) {
  if (variant === "inbox_clear") {
    return (
      <section className="rounded-2xl border border-sage-100 bg-white px-6 py-12 text-center shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">You&apos;re all caught up.</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-sage-600">
          New account activity will appear here when it needs your review. Check back after your
          accounts sync.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-dashed border-sage-200 bg-white/60 px-6 py-10 text-center">
      <p className="text-sm text-sage-600">No activity in this view.</p>
    </section>
  );
}
