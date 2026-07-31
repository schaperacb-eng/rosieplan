"use client";

import {
  formatCurrency,
  formatDebtToAssetRatio,
  getLeverageInterpretation,
} from "@/lib/assets/utils";
import type { AssetSummary } from "@/lib/types/asset";

type DebtToAssetSummaryProps = {
  summary: AssetSummary;
};

export default function DebtToAssetSummary({ summary }: DebtToAssetSummaryProps) {
  const overallInterpretation = getLeverageInterpretation(
    summary.overallDebtToAssetRatio,
  );
  const securedInterpretation = getLeverageInterpretation(
    summary.securedDebtToAssetRatio,
  );

  return (
    <section className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Asset Value" value={formatCurrency(summary.totalAssetValue)} />
        <SummaryCard label="Total Debt" value={formatCurrency(summary.totalDebt)} />
        <SummaryCard
          label="Total Equity"
          value={formatCurrency(summary.totalEquity)}
          isNegative={summary.totalEquity < 0}
        />
        <RatioCard
          label="Debt-to-Asset Ratio"
          ratio={summary.overallDebtToAssetRatio}
          interpretation={overallInterpretation}
          tooltip="All active debt balances divided by all active asset values."
          breakdown={[
            {
              label: "Overall",
              ratio: summary.overallDebtToAssetRatio,
              tooltip:
                "All active debt balances divided by all active asset values.",
            },
            {
              label: "Asset-linked debt",
              ratio: summary.securedDebtToAssetRatio,
              tooltip:
                "Debt linked directly to assets divided by the value of those linked assets.",
            },
          ]}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard
          label="Secured Asset Value"
          value={formatCurrency(summary.securedAssetValue)}
        />
        <SummaryCard label="Secured Debt" value={formatCurrency(summary.securedDebt)} />
        <SummaryCard
          label="Secured Equity"
          value={formatCurrency(summary.securedEquity)}
          isNegative={summary.securedEquity < 0}
        />
      </div>

      {securedInterpretation && summary.securedDebtToAssetRatio !== null && (
        <p className="text-sm text-sage-600">
          Asset-linked debt ratio: {formatDebtToAssetRatio(summary.securedDebtToAssetRatio)} ·{" "}
          {securedInterpretation}
        </p>
      )}
    </section>
  );
}

function SummaryCard({
  label,
  value,
  isNegative = false,
}: {
  label: string;
  value: string;
  isNegative?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-sage-600">{label}</p>
      <p
        className={`mt-2 text-xl font-bold ${
          isNegative ? "text-rosie-600" : "text-sage-700"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function RatioCard({
  label,
  ratio,
  interpretation,
  tooltip,
  breakdown,
}: {
  label: string;
  ratio: number | null;
  interpretation: string | null;
  tooltip: string;
  breakdown: Array<{ label: string; ratio: number | null; tooltip: string }>;
}) {
  return (
    <div className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <p className="text-sm font-medium text-sage-600">{label}</p>
        <InfoTooltip text={tooltip} />
      </div>
      <p className="mt-2 text-xl font-bold text-sage-700">
        {formatDebtToAssetRatio(ratio)}
      </p>
      {interpretation && (
        <p className="mt-1 text-sm text-sage-600">{interpretation}</p>
      )}
      <div className="mt-3 space-y-1 border-t border-sage-100 pt-3 text-sm text-sage-600">
        {breakdown.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1">
              {item.label}
              <InfoTooltip text={item.tooltip} />
            </span>
            <span className="font-medium text-sage-700">
              {formatDebtToAssetRatio(item.ratio)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function InfoTooltip({ text }: { text: string }) {
  return (
    <span
      title={text}
      aria-label={text}
      className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-sage-200 text-[10px] font-semibold text-sage-500"
    >
      i
    </span>
  );
}
