import { describe, expect, it } from "vitest";
import { amountToneClass, displayTransactionAmount, formatMoney } from "@/lib/plaid/display";
import { normalizePlaidAmount } from "@/lib/plaid/normalize-transaction";

describe("displayTransactionAmount", () => {
  it("shows spending as negative and money in as positive without changing the stored sign", () => {
    const storedSpend = normalizePlaidAmount(4.22, "checking");
    const storedIncome = normalizePlaidAmount(-2500, "checking");

    expect(storedSpend).toBe(4.22);
    expect(storedIncome).toBe(-2500);
    expect(displayTransactionAmount(storedSpend)).toBe(-4.22);
    expect(displayTransactionAmount(storedIncome)).toBe(2500);
    expect(formatMoney(displayTransactionAmount(storedSpend))).toBe("-$4.22");
    expect(formatMoney(displayTransactionAmount(storedIncome))).toBe("$2,500.00");
    expect(amountToneClass(displayTransactionAmount(storedSpend))).toContain("text-rosie-600");
    expect(amountToneClass(displayTransactionAmount(storedIncome))).toContain("text-sage-700");
  });

  it("flips a displayed total of stored amounts the same way", () => {
    const storedTotal = 4.22 + 5.4 + -2500;
    expect(displayTransactionAmount(storedTotal)).toBeCloseTo(2490.38);
  });
});
