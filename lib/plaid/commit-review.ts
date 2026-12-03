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
  planPendingBudgetFollowUp,
  shouldWriteBudgetItem,
  sumLinkedSpend,
  type AssignmentKind,
  type BankImportSnapshot,
  type LinkedBudgetItem,
  type PostedSuccessor,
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
  matched_budget_item_id: string | null;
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
    matched_budget_item_id:
      typeof record.matched_budget_item_id === "string" ? record.matched_budget_item_id : null,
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
      "id, amount, transaction_date, merchant_name, original_description, provider_lifecycle, review_status, ledger_disposition, category_id, matched_budget_item_id, superseded_by_imported_transaction_id",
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

async function deleteCommitLinks(supabase: Client, userId: string, importId: string) {
  const { error } = await supabase
    .from("imported_transaction_ledger_links")
    .delete()
    .eq("user_id", userId)
    .eq("imported_transaction_id", importId)
    .eq("link_kind", "commit_single");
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

async function loadPlannedLine(supabase: Client, userId: string, lineId: string): Promise<PlannedBudgetLine> {
  const { data, error } = await supabase
    .from("budget_items")
    .select("id, name, category, type, budget_amount, actual_amount, loan_id, budget_id, source")
    .eq("id", lineId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) {
    throw new Error("That planned line was not found.");
  }
  if (data.source === "bank_import") {
    throw new Error("Pick a line you entered on the budget, not a bank row.");
  }
  const budget = await supabase
    .from("budgets")
    .select("month")
    .eq("id", data.budget_id)
    .eq("user_id", userId)
    .maybeSingle();
  return {
    id: data.id,
    name: data.name,
    category: data.category,
    type: data.type,
    budgetAmount: Number(data.budget_amount),
    actualAmount: data.actual_amount == null ? null : Number(data.actual_amount),
    loanId: data.loan_id,
    month: budget.data?.month ?? "",
  };
}

export async function assignCategories(
  supabase: Client,
  userId: string,
  ids: string[],
  category: CategoryChoice,
  saveForMerchant: boolean,
  plannedBudgetItemId?: string | null,
): Promise<void> {
  const rows = await loadImports(supabase, userId, ids);
  if (rows.length === 0) {
    throw new Error("Those transactions were not found.");
  }
  const planned = plannedBudgetItemId ? await loadPlannedLine(supabase, userId, plannedBudgetItemId) : null;
  if (planned) {
    const blocked = matchLineBlockReason(planned);
    if (blocked) {
      throw new Error(blocked);
    }
  }
  for (const row of rows) {
    if (row.superseded_by_imported_transaction_id || row.provider_lifecycle === "removed") {
      continue;
    }
    if (planned && row.matched_budget_item_id) {
      throw new Error(
        "That charge already replaced a planned line. Ignore it and assign it again if you want it to add instead.",
      );
    }
    if (planned && monthKeyFromTransactionDate(row.transaction_date) !== planned.month) {
      throw new Error("That planned line is for a different month than this charge.");
    }
    const ruleKind = budgetItemTypeFor(row.amount, category.categoryType);
    const ruleId = saveForMerchant ? await saveRule(supabase, userId, row, ruleKind, category) : null;
    await deleteCommitLinks(supabase, userId, row.id);
    const countsNow = shouldWriteBudgetItem(row.provider_lifecycle);
    if (planned) {
      await deleteBankItems(supabase, userId, row.id);
      const link = await supabase.from("imported_transaction_ledger_links").insert({
        user_id: userId,
        imported_transaction_id: row.id,
        budget_item_id: planned.id,
        link_kind: "commit_single",
        created_by_user_id: userId,
      });
      if (link.error) {
        throw new Error(link.error.message);
      }
    } else if (countsNow) {
      await writeBankItem(supabase, userId, row, category);
    } else {
      await deleteBankItems(supabase, userId, row.id);
    }
    const posted = row.provider_lifecycle === "posted";
    const { error } = await supabase
      .from("imported_transactions")
      .update({
        category_id: category.id,
        review_status: countsNow ? "committed" : "categorized",
        // The posted-only ledger check still rejects committed_single while pending.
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
    await deleteCommitLinks(supabase, userId, row.id);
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
  if (row.provider_lifecycle !== "posted") {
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
  await deleteCommitLinks(supabase, userId, row.id);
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

function asLifecycle(value: unknown): BankImportSnapshot["providerLifecycle"] {
  return value === "pending" || value === "posted" || value === "removed" ? value : "posted";
}

function asBudgetType(value: unknown): "income" | "expense" {
  return value === "income" ? "income" : "expense";
}

/**
 * Move budget rows from a pending import onto the posted replacement, refresh
 * amounts, and delete rows whose pending charge never posted.
 */
export async function settlePendingBudgetItems(supabase: Client, userId: string): Promise<void> {
  await retargetAppliedLinks(supabase, userId);
  const itemsResult = await supabase
    .from("budget_items")
    .select("id, imported_transaction_id, type, actual_amount, transaction_date, budget_id")
    .eq("user_id", userId)
    .eq("source", "bank_import")
    .not("imported_transaction_id", "is", null);
  if (itemsResult.error) {
    if (/source|schema cache|does not exist/i.test(itemsResult.error.message)) {
      return;
    }
    throw new Error(itemsResult.error.message);
  }
  const rawItems = itemsResult.data ?? [];
  if (rawItems.length === 0) {
    return;
  }

  const budgetIds = [
    ...new Set(
      rawItems.flatMap((row) => (typeof row.budget_id === "string" ? [row.budget_id] : [])),
    ),
  ];
  const budgetsResult = await supabase.from("budgets").select("id, month").eq("user_id", userId).in("id", budgetIds);
  if (budgetsResult.error) {
    throw new Error(budgetsResult.error.message);
  }
  const monthByBudget = new Map(
    (budgetsResult.data ?? []).flatMap((row) => {
      const record = row as { id?: string; month?: string };
      return record.id && record.month ? [[record.id, record.month] as const] : [];
    }),
  );

  const importIds = rawItems.flatMap((row) =>
    typeof row.imported_transaction_id === "string" ? [row.imported_transaction_id] : [],
  );
  const importsResult = await supabase
    .from("imported_transactions")
    .select("id, provider_lifecycle, removal_reason, amount, transaction_date, category_id")
    .eq("user_id", userId)
    .in("id", importIds);
  if (importsResult.error) {
    throw new Error(importsResult.error.message);
  }
  const successorsResult = await supabase
    .from("imported_transactions")
    .select("id, supersedes_imported_transaction_id, amount, transaction_date, category_id, provider_lifecycle")
    .eq("user_id", userId)
    .eq("provider_lifecycle", "posted")
    .in("supersedes_imported_transaction_id", importIds);
  if (successorsResult.error) {
    throw new Error(successorsResult.error.message);
  }

  const importsById = new Map<string, BankImportSnapshot>();
  for (const row of importsResult.data ?? []) {
    const record = row as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.transaction_date !== "string") {
      continue;
    }
    const amount = Number(record.amount);
    if (!Number.isFinite(amount)) {
      continue;
    }
    importsById.set(record.id, {
      id: record.id,
      providerLifecycle: asLifecycle(record.provider_lifecycle),
      removalReason: typeof record.removal_reason === "string" ? record.removal_reason : null,
      amount,
      transactionDate: record.transaction_date,
      categoryId: typeof record.category_id === "string" ? record.category_id : null,
    });
  }

  const successorsByPendingId = new Map<string, PostedSuccessor>();
  for (const row of successorsResult.data ?? []) {
    const record = row as Record<string, unknown>;
    if (
      typeof record.id !== "string" ||
      typeof record.supersedes_imported_transaction_id !== "string" ||
      typeof record.transaction_date !== "string"
    ) {
      continue;
    }
    const amount = Number(record.amount);
    if (!Number.isFinite(amount)) {
      continue;
    }
    successorsByPendingId.set(record.supersedes_imported_transaction_id, {
      id: record.id,
      supersedesId: record.supersedes_imported_transaction_id,
      amount,
      transactionDate: record.transaction_date,
      categoryId: typeof record.category_id === "string" ? record.category_id : null,
    });
  }

  const linked: LinkedBudgetItem[] = rawItems.flatMap((row) => {
    const record = row as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.imported_transaction_id !== "string") {
      return [];
    }
    const actual = Number(record.actual_amount);
    const month = typeof record.budget_id === "string" ? monthByBudget.get(record.budget_id) : undefined;
    if (!month || !Number.isFinite(actual)) {
      return [];
    }
    return [
      {
        id: record.id,
        importedTransactionId: record.imported_transaction_id,
        type: asBudgetType(record.type),
        actualAmount: actual,
        transactionDate: typeof record.transaction_date === "string" ? record.transaction_date : null,
        month,
      },
    ];
  });

  const plan = planPendingBudgetFollowUp(linked, importsById, successorsByPendingId);

  for (const move of plan.moves) {
    const budgetId = await ensureBudget(supabase, userId, move.month);
    const { error } = await supabase
      .from("budget_items")
      .update({
        imported_transaction_id: move.toImportId,
        actual_amount: move.actualAmount,
        transaction_date: move.transactionDate,
        budget_id: budgetId,
        paid: true,
      })
      .eq("id", move.budgetItemId)
      .eq("user_id", userId);
    if (error) {
      throw new Error(error.message);
    }
    const linkUpdate = await supabase
      .from("imported_transaction_ledger_links")
      .update({ imported_transaction_id: move.toImportId })
      .eq("user_id", userId)
      .eq("budget_item_id", move.budgetItemId)
      .eq("imported_transaction_id", move.fromImportId);
    if (linkUpdate.error) {
      throw new Error(linkUpdate.error.message);
    }
  }

  for (const refresh of plan.refreshes) {
    const budgetId = await ensureBudget(supabase, userId, refresh.month);
    const { error } = await supabase
      .from("budget_items")
      .update({
        actual_amount: refresh.actualAmount,
        transaction_date: refresh.transactionDate,
        budget_id: budgetId,
      })
      .eq("id", refresh.budgetItemId)
      .eq("user_id", userId);
    if (error) {
      throw new Error(error.message);
    }
  }

  for (const budgetItemId of plan.drops) {
    const { error } = await supabase
      .from("budget_items")
      .delete()
      .eq("id", budgetItemId)
      .eq("user_id", userId)
      .eq("source", "bank_import");
    if (error) {
      throw new Error(error.message);
    }
  }

  for (const committed of plan.markCommitted) {
    const update: Record<string, string> = {
      review_status: "committed",
      ledger_disposition: "committed_single",
      updated_at: new Date().toISOString(),
    };
    if (committed.categoryId) {
      update.category_id = committed.categoryId;
    }
    const { error } = await supabase
      .from("imported_transactions")
      .update(update)
      .eq("id", committed.importId)
      .eq("user_id", userId)
      .eq("provider_lifecycle", "posted");
    if (error) {
      throw new Error(error.message);
    }
  }
}

async function retargetAppliedLinks(supabase: Client, userId: string) {
  const linksResult = await supabase
    .from("imported_transaction_ledger_links")
    .select("id, imported_transaction_id, budget_item_id, link_kind")
    .eq("user_id", userId)
    .eq("link_kind", "commit_single");
  if (linksResult.error) {
    if (/schema cache|does not exist/i.test(linksResult.error.message)) {
      return;
    }
    throw new Error(linksResult.error.message);
  }
  const links = (linksResult.data ?? []) as Array<{
    id: string;
    imported_transaction_id: string;
    budget_item_id: string;
    link_kind: string;
  }>;
  if (links.length === 0) {
    return;
  }
  const importIds = [...new Set(links.map((link) => link.imported_transaction_id))];
  const importsResult = await supabase
    .from("imported_transactions")
    .select("id, provider_lifecycle, removal_reason, superseded_by_imported_transaction_id")
    .eq("user_id", userId)
    .in("id", importIds);
  if (importsResult.error) {
    throw new Error(importsResult.error.message);
  }
  const importsById = new Map(
    (importsResult.data ?? []).flatMap((row) => {
      const record = row as {
        id?: string;
        provider_lifecycle?: string;
        removal_reason?: string | null;
        superseded_by_imported_transaction_id?: string | null;
      };
      return record.id
        ? [[record.id, record] as const]
        : [];
    }),
  );
  for (const link of links) {
    const row = importsById.get(link.imported_transaction_id);
    if (!row) {
      continue;
    }
    const supersededBy = row.superseded_by_imported_transaction_id ?? null;
    if (row.provider_lifecycle === "removed" && row.removal_reason !== "superseded_by_posted") {
      const deleted = await supabase
        .from("imported_transaction_ledger_links")
        .delete()
        .eq("id", link.id)
        .eq("user_id", userId);
      if (deleted.error) {
        throw new Error(deleted.error.message);
      }
      continue;
    }
    if (!supersededBy) {
      continue;
    }
    const duplicate = links.find(
      (other) =>
        other.id !== link.id &&
        other.imported_transaction_id === supersededBy &&
        other.budget_item_id === link.budget_item_id &&
        other.link_kind === link.link_kind,
    );
    if (duplicate) {
      const deleted = await supabase
        .from("imported_transaction_ledger_links")
        .delete()
        .eq("id", link.id)
        .eq("user_id", userId);
      if (deleted.error) {
        throw new Error(deleted.error.message);
      }
      continue;
    }
    const moved = await supabase
      .from("imported_transaction_ledger_links")
      .update({ imported_transaction_id: supersededBy })
      .eq("id", link.id)
      .eq("user_id", userId);
    if (moved.error) {
      throw new Error(moved.error.message);
    }
    link.imported_transaction_id = supersededBy;
  }
}

export async function loadLinkedSpendForItems(
  supabase: Client,
  userId: string,
  items: Array<{ id: string; type: string; source?: string | null }>,
): Promise<Record<string, number>> {
  const targets = items.filter((item) => item.source !== "bank_import");
  if (targets.length === 0) {
    return {};
  }
  // Query in chunks so long id lists don't overflow the request URL.
  const ID_CHUNK = 100;
  const targetIds = targets.map((item) => item.id);
  const linkRows: unknown[] = [];
  for (let i = 0; i < targetIds.length; i += ID_CHUNK) {
    const linksResult = await supabase
      .from("imported_transaction_ledger_links")
      .select("budget_item_id, imported_transaction_id")
      .eq("user_id", userId)
      .eq("link_kind", "commit_single")
      .in("budget_item_id", targetIds.slice(i, i + ID_CHUNK));
    if (linksResult.error) {
      if (/schema cache|does not exist/i.test(linksResult.error.message)) {
        return {};
      }
      throw new Error(linksResult.error.message);
    }
    linkRows.push(...(linksResult.data ?? []));
  }
  const links = linkRows.flatMap((row) => {
    const record = row as { budget_item_id?: string; imported_transaction_id?: string };
    if (!record.budget_item_id || !record.imported_transaction_id) {
      return [];
    }
    return [{ budgetItemId: record.budget_item_id, importId: record.imported_transaction_id }];
  });
  if (links.length === 0) {
    return {};
  }
  const importIds = [...new Set(links.map((link) => link.importId))];
  const importRows: unknown[] = [];
  for (let i = 0; i < importIds.length; i += ID_CHUNK) {
    const importsResult = await supabase
      .from("imported_transactions")
      .select("id, amount, provider_lifecycle, superseded_by_imported_transaction_id")
      .eq("user_id", userId)
      .in("id", importIds.slice(i, i + ID_CHUNK));
    if (importsResult.error) {
      throw new Error(importsResult.error.message);
    }
    importRows.push(...(importsResult.data ?? []));
  }
  const imports = importRows.flatMap((row) => {
    const record = row as {
      id?: string;
      amount?: number | string;
      provider_lifecycle?: string;
      superseded_by_imported_transaction_id?: string | null;
    };
    const amount = Number(record.amount);
    if (!record.id || !Number.isFinite(amount)) {
      return [];
    }
    return [
      {
        id: record.id,
        amount,
        providerLifecycle: record.provider_lifecycle ?? "posted",
        supersededById: record.superseded_by_imported_transaction_id ?? null,
      },
    ];
  });
  return sumLinkedSpend(
    targets.map((item) => ({ id: item.id, type: item.type, source: item.source ?? "manual" })),
    links,
    imports,
  );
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
