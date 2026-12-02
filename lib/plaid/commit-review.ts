import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  absoluteMoney,
  bankImportBudgetAmounts,
  budgetItemTypeFor,
  decideMatchActual,
  findMerchantRule,
  matchLineBlockReason,
  merchantLabel,
  monthKeyFromTransactionDate,
  normalizeMerchantKey,
  shouldWriteBudgetItem,
  type AssignmentKind,
  type CategoryChoice,
  type MerchantRule,
  type PlannedBudgetLine,
} from "@/lib/plaid/review";

type Client = SupabaseClient;

type ImportRow = {
  id: string;
  amount: number;
  transaction_date: string;
  merchant_name: string | null;
  original_description: string;
  provider_lifecycle: string;
  review_status: string;
  ledger_disposition: string;
  category_id: string | null;
  superseded_by_imported_transaction_id: string | null;
};

function asImport(row: unknown): ImportRow | null {
  if (!row || typeof row !== "object") {
    return null;
  }
  const record = row as Record<string, unknown>;
  if (typeof record.id !== "string" || typeof record.transaction_date !== "string") {
    return null;
  }
  const amount = Number(record.amount);
  if (!Number.isFinite(amount)) {
    return null;
  }
  return {
    id: record.id,
    amount,
    transaction_date: record.transaction_date,
    merchant_name: typeof record.merchant_name === "string" ? record.merchant_name : null,
    original_description:
      typeof record.original_description === "string" ? record.original_description : "Transaction",
    provider_lifecycle: typeof record.provider_lifecycle === "string" ? record.provider_lifecycle : "posted",
    review_status: typeof record.review_status === "string" ? record.review_status : "unreviewed",
    ledger_disposition: typeof record.ledger_disposition === "string" ? record.ledger_disposition : "none",
    category_id: typeof record.category_id === "string" ? record.category_id : null,
    superseded_by_imported_transaction_id:
      typeof record.superseded_by_imported_transaction_id === "string"
        ? record.superseded_by_imported_transaction_id
        : null,
  };
}

async function loadImports(supabase: Client, userId: string, ids: string[]): Promise<ImportRow[]> {
  const { data, error } = await supabase
    .from("imported_transactions")
    .select(
      "id, amount, transaction_date, merchant_name, original_description, provider_lifecycle, review_status, ledger_disposition, category_id, superseded_by_imported_transaction_id",
    )
    .eq("user_id", userId)
    .in("id", ids);
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []).flatMap((row) => {
    const parsed = asImport(row);
    return parsed ? [parsed] : [];
  });
}

async function ensureBudget(supabase: Client, userId: string, monthKey: string): Promise<string> {
  const { data, error } = await supabase
    .from("budgets")
    .select("id")
    .eq("user_id", userId)
    .eq("month", monthKey)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  if (data && typeof data.id === "string") {
    return data.id;
  }
  const inserted = await supabase
    .from("budgets")
    .insert({ user_id: userId, month: monthKey, beginning_balance: 0 })
    .select("id")
    .single();
  if (inserted.error || !inserted.data?.id) {
    throw new Error(inserted.error?.message ?? "Could not create the budget for that month.");
  }
  return inserted.data.id as string;
}

async function deleteBankItems(supabase: Client, userId: string, importId: string) {
  const { error } = await supabase
    .from("budget_items")
    .delete()
    .eq("user_id", userId)
    .eq("imported_transaction_id", importId)
    .eq("source", "bank_import");
  if (error) {
    throw new Error(error.message);
  }
}

async function writeBankItem(
  supabase: Client,
  userId: string,
  row: ImportRow,
  category: CategoryChoice,
) {
  if (!shouldWriteBudgetItem(row.provider_lifecycle)) {
    return;
  }
  await deleteBankItems(supabase, userId, row.id);
  const monthKey = monthKeyFromTransactionDate(row.transaction_date);
  const budgetId = await ensureBudget(supabase, userId, monthKey);
  const type = budgetItemTypeFor(row.amount, category.categoryType);
  const amounts = bankImportBudgetAmounts(row.amount, type);
  const { data, error } = await supabase
    .from("budget_items")
    .insert({
      budget_id: budgetId,
      user_id: userId,
      name: merchantLabel(row.merchant_name, row.original_description).slice(0, 200),
      category: category.name,
      type,
      budget_amount: amounts.budgetAmount,
      actual_amount: amounts.actualAmount,
      paid: true,
      transaction_date: row.transaction_date,
      source: "bank_import",
      imported_transaction_id: row.id,
      extra_principal_amount: 0,
      loan_payment_processed: false,
    })
    .select("id")
    .single();
  if (error) {
    throw new Error(error.message);
  }
  const budgetItemId = data?.id as string | undefined;
  if (!budgetItemId) {
    return;
  }
  await supabase.from("imported_transaction_ledger_links").insert({
    user_id: userId,
    imported_transaction_id: row.id,
    budget_item_id: budgetItemId,
    link_kind: "commit_single",
    created_by_user_id: userId,
  });
}

async function saveRule(
  supabase: Client,
  userId: string,
  row: ImportRow,
  kind: AssignmentKind,
  category: CategoryChoice | null,
) {
  const display = merchantLabel(row.merchant_name, row.original_description);
  const merchantNormalized = normalizeMerchantKey(display);
  if (!merchantNormalized) {
    return null;
  }
  const { data, error } = await supabase
    .from("merchant_category_rules")
    .upsert(
      {
        user_id: userId,
        merchant_normalized: merchantNormalized,
        display_merchant: display.slice(0, 200),
        assignment_kind: kind,
        category_id: category?.id ?? null,
        category_name: category?.name ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,merchant_normalized" },
    )
    .select("id")
    .single();
  if (error) {
    throw new Error(error.message);
  }
  return typeof data?.id === "string" ? data.id : null;
}

export async function assignCategories(
  supabase: Client,
  userId: string,
  ids: string[],
  category: CategoryChoice,
  saveForMerchant: boolean,
): Promise<void> {
  const rows = await loadImports(supabase, userId, ids);
  if (rows.length === 0) {
    throw new Error("Those transactions were not found.");
  }
  for (const row of rows) {
    if (row.superseded_by_imported_transaction_id || row.provider_lifecycle === "removed") {
      continue;
    }
    const ruleKind = budgetItemTypeFor(row.amount, category.categoryType);
    const ruleId = saveForMerchant ? await saveRule(supabase, userId, row, ruleKind, category) : null;
    const posted = shouldWriteBudgetItem(row.provider_lifecycle);
    if (posted) {
      await writeBankItem(supabase, userId, row, category);
    } else {
      await deleteBankItems(supabase, userId, row.id);
    }
    const { error } = await supabase
      .from("imported_transactions")
      .update({
        category_id: category.id,
        review_status: posted ? "committed" : "categorized",
        ledger_disposition: posted ? "committed_single" : "none",
        reviewed_at: new Date().toISOString(),
        reviewed_by_user_id: userId,
        auto_assigned: false,
        merchant_rule_id: ruleId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (error) {
      throw new Error(error.message);
    }
  }
}

export async function markDisposition(
  supabase: Client,
  userId: string,
  ids: string[],
  kind: "transfer" | "excluded",
  saveForMerchant: boolean,
): Promise<void> {
  const rows = await loadImports(supabase, userId, ids);
  if (rows.length === 0) {
    throw new Error("Those transactions were not found.");
  }
  for (const row of rows) {
    if (row.superseded_by_imported_transaction_id || row.provider_lifecycle === "removed") {
      continue;
    }
    await deleteBankItems(supabase, userId, row.id);
    const ruleId = saveForMerchant ? await saveRule(supabase, userId, row, kind, null) : null;
    const { error } = await supabase
      .from("imported_transactions")
      .update({
        category_id: null,
        review_status: kind === "excluded" ? "excluded" : "transfer",
        ledger_disposition: kind === "excluded" ? "excluded" : "transfer",
        reviewed_at: new Date().toISOString(),
        reviewed_by_user_id: userId,
        auto_assigned: false,
        merchant_rule_id: ruleId,
        matched_budget_item_id: null,
        matched_at: null,
        matched_by_user_id: null,
        match_method: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (error) {
      throw new Error(error.message);
    }
  }
}

export async function matchBudgetLine(
  supabase: Client,
  userId: string,
  importId: string,
  line: PlannedBudgetLine,
  replaceActual: boolean,
): Promise<void> {
  const rows = await loadImports(supabase, userId, [importId]);
  const row = rows[0];
  if (!row) {
    throw new Error("That transaction was not found.");
  }
  if (!shouldWriteBudgetItem(row.provider_lifecycle)) {
    throw new Error("Wait until this transaction posts before matching it to a planned line.");
  }
  const blocked = matchLineBlockReason(line);
  if (blocked) {
    throw new Error(blocked);
  }
  const decision = decideMatchActual(line.actualAmount, row.amount, replaceActual);
  if (!decision.ok) {
    throw new Error(decision.error);
  }
  await deleteBankItems(supabase, userId, row.id);
  if (decision.nextActual != null) {
    const { error } = await supabase
      .from("budget_items")
      .update({
        actual_amount: decision.nextActual,
        paid: true,
      })
      .eq("id", line.id)
      .eq("user_id", userId);
    if (error) {
      throw new Error(error.message);
    }
  } else {
    const { error } = await supabase
      .from("budget_items")
      .update({ paid: true })
      .eq("id", line.id)
      .eq("user_id", userId);
    if (error) {
      throw new Error(error.message);
    }
  }
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("imported_transactions")
    .update({
      review_status: "matched",
      ledger_disposition: "matched",
      matched_budget_item_id: line.id,
      matched_at: now,
      matched_by_user_id: userId,
      match_method: "manual",
      reviewed_at: now,
      reviewed_by_user_id: userId,
      auto_assigned: false,
      updated_at: now,
    })
    .eq("id", row.id)
    .eq("user_id", userId);
  if (error) {
    throw new Error(error.message);
  }
  await supabase.from("imported_transaction_ledger_links").insert({
    user_id: userId,
    imported_transaction_id: row.id,
    budget_item_id: line.id,
    link_kind: "match",
    created_by_user_id: userId,
  });
}

export async function applySavedRulesAndCommit(supabase: Client, userId: string): Promise<void> {
  const rulesResult = await supabase
    .from("merchant_category_rules")
    .select("id, merchant_normalized, assignment_kind, category_id, category_name")
    .eq("user_id", userId);
  if (rulesResult.error) {
    if (/merchant_category_rules|auto_assigned|schema cache|does not exist/i.test(rulesResult.error.message)) {
      return;
    }
    throw new Error(rulesResult.error.message);
  }
  const rules: MerchantRule[] = (rulesResult.data ?? []).flatMap((row) => {
    const record = row as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.merchant_normalized !== "string") {
      return [];
    }
    const kind = record.assignment_kind;
    if (kind !== "expense" && kind !== "income" && kind !== "transfer" && kind !== "excluded") {
      return [];
    }
    return [
      {
        id: record.id,
        merchantNormalized: record.merchant_normalized,
        assignmentKind: kind,
        categoryId: typeof record.category_id === "string" ? record.category_id : null,
        categoryName: typeof record.category_name === "string" ? record.category_name : null,
      },
    ];
  });

  const inbox = await supabase
    .from("imported_transactions")
    .select(
      "id, amount, transaction_date, merchant_name, original_description, provider_lifecycle, review_status, ledger_disposition, category_id, superseded_by_imported_transaction_id",
    )
    .eq("user_id", userId)
    .eq("review_status", "unreviewed")
    .neq("provider_lifecycle", "removed")
    .is("superseded_by_imported_transaction_id", null)
    .limit(300);
  if (inbox.error) {
    throw new Error(inbox.error.message);
  }

  for (const raw of inbox.data ?? []) {
    const row = asImport(raw);
    if (!row) {
      continue;
    }
    const rule = findMerchantRule(rules, row.merchant_name, row.original_description);
    if (!rule) {
      continue;
    }
    if (rule.assignmentKind === "excluded" || rule.assignmentKind === "transfer") {
      await markDisposition(supabase, userId, [row.id], rule.assignmentKind, false);
      await supabase
        .from("imported_transactions")
        .update({ auto_assigned: true, merchant_rule_id: rule.id })
        .eq("id", row.id)
        .eq("user_id", userId);
      continue;
    }
    if (!rule.categoryId || !rule.categoryName) {
      continue;
    }
    const category: CategoryChoice = {
      id: rule.categoryId,
      name: rule.categoryName,
      categoryType: rule.assignmentKind === "income" ? "income" : "expense",
    };
    await assignCategories(supabase, userId, [row.id], category, false);
    await supabase
      .from("imported_transactions")
      .update({ auto_assigned: true, merchant_rule_id: rule.id })
      .eq("id", row.id)
      .eq("user_id", userId);
  }

  await commitCategorizedPosted(supabase, userId);
}

async function commitCategorizedPosted(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from("imported_transactions")
    .select(
      "id, amount, transaction_date, merchant_name, original_description, provider_lifecycle, review_status, ledger_disposition, category_id, superseded_by_imported_transaction_id",
    )
    .eq("user_id", userId)
    .eq("provider_lifecycle", "posted")
    .eq("review_status", "categorized")
    .eq("ledger_disposition", "none")
    .is("superseded_by_imported_transaction_id", null)
    .not("category_id", "is", null)
    .limit(300);
  if (error) {
    throw new Error(error.message);
  }
  const categoryIds = [
    ...new Set(
      (data ?? []).flatMap((row) => {
        const parsed = asImport(row);
        return parsed?.category_id ? [parsed.category_id] : [];
      }),
    ),
  ];
  const categories = new Map<string, CategoryChoice>();
  if (categoryIds.length > 0) {
    const loaded = await supabase
      .from("categories")
      .select("id, name, category_type")
      .eq("user_id", userId)
      .in("id", categoryIds);
    if (loaded.error) {
      throw new Error(loaded.error.message);
    }
    for (const row of loaded.data ?? []) {
      const record = row as { id?: string; name?: string; category_type?: string };
      if (!record.id || !record.name) {
        continue;
      }
      const categoryType =
        record.category_type === "income" || record.category_type === "both" ? record.category_type : "expense";
      categories.set(record.id, { id: record.id, name: record.name, categoryType });
    }
  }
  for (const raw of data ?? []) {
    const row = asImport(raw);
    if (!row?.category_id) {
      continue;
    }
    const category = categories.get(row.category_id);
    if (!category) {
      continue;
    }
    await writeBankItem(supabase, userId, row, category);
    const { error: updateError } = await supabase
      .from("imported_transactions")
      .update({
        review_status: "committed",
        ledger_disposition: "committed_single",
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (updateError) {
      throw new Error(updateError.message);
    }
  }
}

export async function loadManualActuals(
  lines: PlannedBudgetLine[],
): Promise<Array<{ month: string; category: string; amount: number }>> {
  const grouped = new Map<string, number>();
  for (const line of lines) {
    if (line.actualAmount == null || line.type === "savings") {
      continue;
    }
    const key = `${line.month}:${line.category}`;
    grouped.set(key, (grouped.get(key) ?? 0) + absoluteMoney(line.actualAmount));
  }
  return [...grouped.entries()].map(([key, amount]) => {
    const [month, category] = key.split(":");
    return { month, category, amount };
  });
}
