import type { LoanPaymentType, DebtType } from "@/lib/types/loan";

export const debtTypeOptions = [
  { value: "mortgage", label: "Mortgage" },
  { value: "auto_loan", label: "Auto Loan" },
  { value: "personal_loan", label: "Personal Loan" },
  { value: "student_loan", label: "Student Loan" },
  { value: "credit_card", label: "Credit Card" },
  { value: "heloc", label: "HELOC" },
  { value: "line_of_credit", label: "Line of Credit" },
  { value: "medical", label: "Medical" },
  { value: "tax_debt", label: "Tax Debt" },
  { value: "other", label: "Other" },
] as const;

export const revolvingDebtTypes = new Set<DebtType>([
  "credit_card",
  "heloc",
  "line_of_credit",
]);

/** @deprecated Use debtTypeOptions */
export const loanTypeOptions = [
  { value: "mortgage", label: "Mortgage" },
  { value: "vehicle", label: "Vehicle" },
  { value: "camper_rv", label: "Camper or RV" },
  { value: "personal_loan", label: "Personal Loan" },
  { value: "student_loan", label: "Student Loan" },
  { value: "business_loan", label: "Business Loan" },
  { value: "credit_line", label: "Credit Line" },
  { value: "other", label: "Other" },
] as const;

export const paymentFrequencyOptions = [
  { value: "monthly", label: "Monthly" },
  { value: "biweekly", label: "Biweekly" },
  { value: "weekly", label: "Weekly" },
] as const;

export const loanPaymentTypeOptions = [
  {
    value: "regular_payment",
    label: "Regular Payment",
    description: "RosiePlan calculates principal and interest automatically.",
  },
  {
    value: "extra_principal",
    label: "Extra Principal Only",
    description: "The full payment reduces principal. Interest is zero.",
  },
  {
    value: "principal_and_interest",
    label: "Principal and Interest",
    description: "Split based on the current balance and interest rate.",
  },
  {
    value: "manual_split",
    label: "Manual Split",
    description: "Enter principal and interest yourself.",
  },
] as const;

export function validateLoanPaymentForm(input: {
  loanId: string | null;
  loanPaymentType: LoanPaymentType | null;
  principalOverride: number | null;
  interestOverride: number | null;
  extraPrincipalAmount: number;
}): string | null {
  if (!input.loanId) {
    return null;
  }

  if (!input.loanPaymentType) {
    return "Select a debt payment type when a debt account is linked.";
  }

  if (input.extraPrincipalAmount < 0) {
    return "Extra principal cannot be negative.";
  }

  if (input.loanPaymentType === "manual_split") {
    if (
      input.principalOverride === null ||
      input.interestOverride === null ||
      Number.isNaN(input.principalOverride) ||
      Number.isNaN(input.interestOverride) ||
      input.principalOverride < 0 ||
      input.interestOverride < 0
    ) {
      return "Enter valid principal and interest amounts for a manual split.";
    }
  }

  return null;
}

export function formatInterestRate(rate: number): string {
  return `${Number(rate).toFixed(3).replace(/\.?0+$/, "")}%`;
}

export function formatLoanDate(date: string | null): string {
  if (!date) {
    return "—";
  }

  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function mapLegacyLoanTypeToDebtType(
  loanType: string | null | undefined,
): DebtType {
  switch (loanType) {
    case "mortgage":
      return "mortgage";
    case "vehicle":
    case "camper_rv":
      return "auto_loan";
    case "personal_loan":
      return "personal_loan";
    case "student_loan":
      return "student_loan";
    case "credit_line":
      return "line_of_credit";
    default:
      return "other";
  }
}

export function mapDebtTypeToLegacyLoanType(debtType: DebtType): string {
  switch (debtType) {
    case "mortgage":
      return "mortgage";
    case "auto_loan":
      return "vehicle";
    case "personal_loan":
    case "medical":
    case "tax_debt":
      return "personal_loan";
    case "student_loan":
      return "student_loan";
    case "credit_card":
    case "heloc":
    case "line_of_credit":
      return "credit_line";
    default:
      return "other";
  }
}

export function isRevolvingDebtType(debtType: DebtType | string): boolean {
  return revolvingDebtTypes.has(debtType as DebtType);
}

export function getDebtTypeLabel(value: string): string {
  return (
    debtTypeOptions.find((option) => option.value === value)?.label ??
    getLoanTypeLabel(value)
  );
}

export function getLoanTypeLabel(value: string): string {
  return (
    loanTypeOptions.find((option) => option.value === value)?.label ?? value
  );
}

export function getPaymentFrequencyLabel(value: string): string {
  return (
    paymentFrequencyOptions.find((option) => option.value === value)?.label ??
    value
  );
}

export function getLoanPaymentTypeLabel(value: string | null): string {
  if (!value) {
    return "—";
  }

  return (
    loanPaymentTypeOptions.find((option) => option.value === value)?.label ??
    value
  );
}
