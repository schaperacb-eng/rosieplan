"use server";

import {
  normalizeLoan,
  recalculateLoanBalance,
  getTodayDateKey,
  roundCurrency,
} from "@/lib/loans/calculations";
import {
  buildLoanUpdatePayload,
  parseSubmittedCurrentBalance,
  verifySavedLoanBalances,
} from "@/lib/loans/update-loan";
import {
  buildLoanPaymentRecord,
  buildPaymentSplitForBudgetItem,
  computeLoanBalanceFromHistory,
  shouldProcessLoanPayment,
} from "@/lib/loans/payment-processing";
import type { LoanAdjustmentType, LoanFormData, LoanStatus } from "@/lib/types/loan";
import { debtTypeOptions, mapDebtTypeToLegacyLoanType } from "@/lib/loans/utils";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

type ActionResult = { error?: string; message?: string };

async function getAuthenticatedClient() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "You must be logged in to manage debt." as const };
  }

  return { supabase, userId: user.id };
}

function revalidateDebtPaths(debtId?: string) {
  revalidatePath("/dashboard/debt");
  revalidatePath("/dashboard/loans");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/print");
  revalidatePath("/dashboard/assets");
  if (debtId) {
    revalidatePath(`/dashboard/debt/${debtId}`);
    revalidatePath(`/dashboard/loans/${debtId}`);
  }
}

function validateLoanFormData(formData: LoanFormData): string | null {
  if (!formData.name.trim()) {
    return "Debt name is required.";
  }

  const validDebtTypes = debtTypeOptions.map((option) => option.value);
  if (!validDebtTypes.includes(formData.debt_type)) {
    return "Select a valid debt type.";
  }

  if (Number.isNaN(formData.original_balance) || formData.original_balance < 0) {
    return "Enter a valid original balance.";
  }

  if (Number.isNaN(formData.current_balance) || formData.current_balance < 0) {
    return "Enter a valid current balance.";
  }

  if (
    Number.isNaN(formData.annual_interest_rate) ||
    formData.annual_interest_rate < 0
  ) {
    return "Enter a valid annual interest rate.";
  }

  if (Number.isNaN(formData.regular_payment) || formData.regular_payment < 0) {
    return "Enter a valid regular payment.";
  }

  if (
    formData.due_day !== null &&
    (formData.due_day < 1 || formData.due_day > 31)
  ) {
    return "Due day must be between 1 and 31.";
  }

  return null;
}

async function fetchLoanHistory(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  loanId: string,
): Promise<
  | {
      payments: Array<{
        id: string;
        budget_item_id: string | null;
        principal_amount: number;
        extra_principal: number;
        payment_date: string;
      }>;
      adjustments: Array<{
        adjustment_amount: number;
        adjustment_type: LoanAdjustmentType;
        adjustment_date: string;
      }>;
    }
  | { error: string }
> {
  const [{ data: payments, error: paymentsError }, { data: adjustments, error: adjustmentsError }] =
    await Promise.all([
      supabase
        .from("loan_payments")
        .select("id, budget_item_id, principal_amount, extra_principal, payment_date")
        .eq("loan_id", loanId)
        .eq("user_id", userId)
        .order("payment_date", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("loan_adjustments")
        .select("adjustment_amount, adjustment_type, adjustment_date")
        .eq("loan_id", loanId)
        .eq("user_id", userId)
        .order("adjustment_date", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

  if (paymentsError) {
    return { error: paymentsError.message };
  }

  if (adjustmentsError) {
    return { error: adjustmentsError.message };
  }

  return {
    payments: payments ?? [],
    adjustments: adjustments ?? [],
  };
}

export async function recalculateAndPersistLoanBalance(
  loanId: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { data: loan, error: loanError } = await auth.supabase
    .from("loans")
    .select(
      "opening_balance, original_balance, current_balance, status, balance_as_of_date",
    )
    .eq("id", loanId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (loanError) {
    return { error: loanError.message };
  }

  if (!loan) {
    return { error: "Loan not found." };
  }

  const history = await fetchLoanHistory(auth.supabase, auth.userId, loanId);
  if ("error" in history) {
    return { error: history.error };
  }

  const currentBalance = recalculateLoanBalance({
    openingBalance: loan.opening_balance,
    originalBalance: Number(loan.original_balance),
    balanceAsOfDate: loan.balance_as_of_date,
    payments: history.payments,
    adjustments: history.adjustments,
  });

  const status: LoanStatus =
    currentBalance <= 0 ? "paid_off" : loan.status === "archived" ? "archived" : "active";

  const { error: updateError } = await auth.supabase
    .from("loans")
    .update({
      current_balance: currentBalance,
      status,
    })
    .eq("id", loanId)
    .eq("user_id", auth.userId);

  if (updateError) {
    return { error: updateError.message };
  }

  revalidateDebtPaths(loanId);
  return {};
}

export async function createLoan(formData: LoanFormData): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateLoanFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const { data: loan, error } = await auth.supabase
    .from("loans")
    .insert({
      user_id: auth.userId,
      name: formData.name.trim(),
      lender: formData.lender?.trim() || null,
      debt_type: formData.debt_type,
      loan_type: mapDebtTypeToLegacyLoanType(formData.debt_type),
      original_balance: formData.original_balance,
      current_balance: formData.current_balance,
      opening_balance: formData.current_balance,
      balance_as_of_date: getTodayDateKey(),
      annual_interest_rate: formData.annual_interest_rate,
      regular_payment: formData.regular_payment,
      payment_frequency: formData.payment_frequency,
      start_date: formData.start_date,
      first_payment_date: formData.first_payment_date,
      term_months: formData.term_months,
      due_day: formData.due_day,
      notes: formData.notes?.trim() || null,
      interest_rate: formData.annual_interest_rate,
      monthly_payment: formData.regular_payment,
      status: formData.current_balance <= 0 ? "paid_off" : "active",
    })
    .select("id")
    .single();

  if (error) {
    return { error: error.message };
  }

  revalidateDebtPaths(loan.id);
  return {};
}

export async function updateLoan(
  loanId: string,
  formData: LoanFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateLoanFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const { data: existingLoan, error: existingLoanError } = await auth.supabase
    .from("loans")
    .select("*")
    .eq("id", loanId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (existingLoanError) {
    return { error: existingLoanError.message };
  }

  if (!existingLoan) {
    return { error: "Loan not found." };
  }

  const normalizedExisting = normalizeLoan(existingLoan);
  const submittedCurrentBalance = parseSubmittedCurrentBalance(formData);
  const { balanceCorrection, updatePayload } = buildLoanUpdatePayload({
    formData,
    storedCurrentBalance: normalizedExisting.current_balance,
    existingStatus: normalizedExisting.status,
  });

  if (process.env.NODE_ENV === "development") {
    console.log("[updateLoan] submitted current_balance:", formData.current_balance);
    console.log("[updateLoan] parsed current_balance:", submittedCurrentBalance);
    console.log("[updateLoan] balance correction:", balanceCorrection);
    console.log("[updateLoan] Supabase update payload:", updatePayload);
  }

  const { data: savedLoan, error } = await auth.supabase
    .from("loans")
    .update(updatePayload)
    .eq("id", loanId)
    .eq("user_id", auth.userId)
    .select("id, original_balance, opening_balance, current_balance, status")
    .single();

  if (error) {
    return { error: error.message };
  }

  if (process.env.NODE_ENV === "development") {
    console.log("[updateLoan] returned database row:", savedLoan);
  }

  try {
    verifySavedLoanBalances({
      balanceCorrection,
      submittedCurrentBalance,
      savedLoan: normalizeLoan(savedLoan),
    });
  } catch (verificationError) {
    const message =
      verificationError instanceof Error
        ? verificationError.message
        : "Loan balance correction did not persist.";
    return { error: message };
  }

  if (balanceCorrection && updatePayload.balance_as_of_date) {
    const correctionDelta = roundCurrency(
      submittedCurrentBalance - roundCurrency(Number(normalizedExisting.current_balance)),
    );

    if (correctionDelta !== 0) {
      const { error: adjustmentError } = await auth.supabase
        .from("loan_adjustments")
        .insert({
          user_id: auth.userId,
          loan_id: loanId,
          adjustment_date: updatePayload.balance_as_of_date,
          adjustment_amount: correctionDelta,
          adjustment_type: "correction",
          description: "Manual balance correction.",
        });

      if (adjustmentError) {
        return { error: adjustmentError.message };
      }
    }
  }

  revalidateDebtPaths(loanId);
  return {};
}

export async function updatePlannedExtraPayment(
  loanId: string,
  plannedExtraPayment: number,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  if (Number.isNaN(plannedExtraPayment) || plannedExtraPayment < 0) {
    return { error: "Enter a valid planned extra payment." };
  }

  const { error } = await auth.supabase
    .from("loans")
    .update({ planned_extra_payment: plannedExtraPayment })
    .eq("id", loanId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateDebtPaths(loanId);
  return { message: "Planned extra payment saved." };
}

export async function archiveLoan(loanId: string): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { error } = await auth.supabase
    .from("loans")
    .update({ status: "archived" })
    .eq("id", loanId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateDebtPaths(loanId);
  return {};
}

export async function deleteLoan(loanId: string): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { count, error: linkedError } = await auth.supabase
    .from("budget_items")
    .select("id", { count: "exact", head: true })
    .eq("loan_id", loanId)
    .eq("user_id", auth.userId);

  if (linkedError) {
    return { error: linkedError.message };
  }

  if ((count ?? 0) > 0) {
    return {
      error:
        "This loan has linked budget payments. Remove or unlink those ledger rows before deleting the loan.",
    };
  }

  const { error } = await auth.supabase
    .from("loans")
    .delete()
    .eq("id", loanId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateDebtPaths();
  return {};
}

export async function processBudgetItemLoanPayment(
  budgetItemId: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { data: item, error: itemError } = await auth.supabase
    .from("budget_items")
    .select("*")
    .eq("id", budgetItemId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (itemError) {
    return { error: itemError.message };
  }

  if (!item) {
    return { error: "Budget item not found." };
  }

  if (!shouldProcessLoanPayment(item)) {
    await reverseBudgetItemLoanPayment(budgetItemId);
    return {};
  }

  const { data: loanData, error: loanError } = await auth.supabase
    .from("loans")
    .select("*")
    .eq("id", item.loan_id)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (loanError) {
    return { error: loanError.message };
  }

  if (!loanData) {
    return { error: "Linked loan was not found." };
  }

  const loan = normalizeLoan(loanData);
  if (loan.status !== "active") {
    return { error: "Payments can only be applied to active loans." };
  }

  const history = await fetchLoanHistory(auth.supabase, auth.userId, loan.id);
  if ("error" in history) {
    return { error: history.error };
  }

  const paymentsBeforeThisItem = history.payments.filter(
    (payment) => payment.budget_item_id !== budgetItemId,
  );
  const beginningBalance = computeLoanBalanceFromHistory(
    loan,
    paymentsBeforeThisItem,
    history.adjustments,
  );

  const split = buildPaymentSplitForBudgetItem(item, loan, beginningBalance);
  const paymentRecord = buildLoanPaymentRecord({
    userId: auth.userId,
    loanId: loan.id,
    budgetItem: item,
    split,
    paymentNumber: history.payments.length + 1,
  });

  const { data: existingPayment } = await auth.supabase
    .from("loan_payments")
    .select("id")
    .eq("budget_item_id", budgetItemId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (existingPayment) {
    const { error: updatePaymentError } = await auth.supabase
      .from("loan_payments")
      .update({
        loan_id: loan.id,
        payment_date: paymentRecord.payment_date,
        total_payment: paymentRecord.total_payment,
        principal_amount: paymentRecord.principal_amount,
        interest_amount: paymentRecord.interest_amount,
        extra_principal: paymentRecord.extra_principal,
        beginning_balance: paymentRecord.beginning_balance,
        ending_balance: paymentRecord.ending_balance,
      })
      .eq("id", existingPayment.id)
      .eq("user_id", auth.userId);

    if (updatePaymentError) {
      return { error: updatePaymentError.message };
    }
  } else {
    const { error: insertPaymentError } = await auth.supabase
      .from("loan_payments")
      .insert(paymentRecord);

    if (insertPaymentError) {
      return { error: insertPaymentError.message };
    }
  }

  const { error: itemUpdateError } = await auth.supabase
    .from("budget_items")
    .update({ loan_payment_processed: true })
    .eq("id", budgetItemId)
    .eq("user_id", auth.userId);

  if (itemUpdateError) {
    return { error: itemUpdateError.message };
  }

  await recalculateAndPersistLoanBalance(loan.id);
  revalidateDebtPaths(loan.id);
  return split.warning ? { message: split.warning } : {};
}

export async function reverseBudgetItemLoanPayment(
  budgetItemId: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { data: existingPayment, error: paymentError } = await auth.supabase
    .from("loan_payments")
    .select("id, loan_id")
    .eq("budget_item_id", budgetItemId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (paymentError) {
    return { error: paymentError.message };
  }

  const loanId = existingPayment?.loan_id;

  if (existingPayment) {
    const { error: deleteError } = await auth.supabase
      .from("loan_payments")
      .delete()
      .eq("id", existingPayment.id)
      .eq("user_id", auth.userId);

    if (deleteError) {
      return { error: deleteError.message };
    }
  }

  const { error: itemUpdateError } = await auth.supabase
    .from("budget_items")
    .update({ loan_payment_processed: false })
    .eq("id", budgetItemId)
    .eq("user_id", auth.userId);

  if (itemUpdateError) {
    return { error: itemUpdateError.message };
  }

  if (loanId) {
    await recalculateAndPersistLoanBalance(loanId);
    revalidateDebtPaths(loanId);
  }

  return {};
}

export async function createLoanAdjustment(
  loanId: string,
  adjustmentDate: string,
  adjustmentAmount: number,
  adjustmentType: LoanAdjustmentType,
  description: string | null,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { error } = await auth.supabase.from("loan_adjustments").insert({
    user_id: auth.userId,
    loan_id: loanId,
    adjustment_date: adjustmentDate,
    adjustment_amount: adjustmentAmount,
    adjustment_type: adjustmentType,
    description: description?.trim() || null,
  });

  if (error) {
    return { error: error.message };
  }

  await recalculateAndPersistLoanBalance(loanId);
  revalidateDebtPaths(loanId);
  return {};
}
