import { formatCurrency } from "@/lib/assets/utils";

type NetWorthSummaryProps = {
  netWorth: number;
  totalAssetValue: number;
  totalActiveLoanBalance: number;
};

export default function NetWorthSummary({
  netWorth,
  totalAssetValue,
  totalActiveLoanBalance,
}: NetWorthSummaryProps) {
  return (
    <section className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-sage-600">Net Worth</p>
      <p
        className={`mt-1 text-2xl font-bold ${
          netWorth < 0 ? "text-rosie-600" : "text-sage-700"
        }`}
      >
        {formatCurrency(netWorth)}
      </p>
      <p className="mt-2 text-sm text-sage-600">
        {formatCurrency(totalAssetValue)} in active assets minus{" "}
        {formatCurrency(totalActiveLoanBalance)} in active debt balances.
      </p>
    </section>
  );
}
