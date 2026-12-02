import { PlaidConnectError } from "@/lib/plaid/errors";
import { applySyncPage, type StoredSyncTransaction, type SyncAccount, type SyncCounts } from "@/lib/plaid/apply-sync";
import type { MappedPlaidAccount } from "@/lib/plaid/map-account";
import type { PlaidSyncPage } from "@/lib/plaid/sync-page";

const MAX_PAGES = 50;
const MUTATION_DURING_PAGINATION = "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION";

export type SyncPageSave = {
  changed: StoredSyncTransaction[];
  cursor: string;
  balances: MappedPlaidAccount[];
};

export type SyncLoopResult = SyncCounts & {
  cursor: string | null;
};

type RunSyncLoopInput = {
  initialCursor: string | null;
  accounts: SyncAccount[];
  fetchPage: (cursor: string | null) => Promise<PlaidSyncPage>;
  loadExisting: (externalIds: string[]) => Promise<StoredSyncTransaction[]>;
  savePage: (page: SyncPageSave) => Promise<void>;
  nextId?: () => string;
};

function emptyCounts(): SyncCounts {
  return { added: 0, modified: 0, removed: 0 };
}

function addCounts(total: SyncCounts, page: SyncCounts) {
  total.added += page.added;
  total.modified += page.modified;
  total.removed += page.removed;
}

function externalIds(page: PlaidSyncPage): string[] {
  const ids = new Set<string>();
  for (const transaction of [...page.added, ...page.modified]) {
    ids.add(transaction.transactionId);
    if (transaction.pendingTransactionId) {
      ids.add(transaction.pendingTransactionId);
    }
  }
  for (const transaction of page.removed) {
    ids.add(transaction.transactionId);
  }
  return [...ids];
}

async function pullPages(input: RunSyncLoopInput, cursor: string | null): Promise<SyncLoopResult> {
  const counts = emptyCounts();
  let current = cursor;
  for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber += 1) {
    const page = await input.fetchPage(current);
    const existing = await input.loadExisting(externalIds(page));
    const applied = applySyncPage({
      accounts: input.accounts,
      existing,
      added: page.added,
      modified: page.modified,
      removed: page.removed,
      nextId: input.nextId,
    });
    await input.savePage({
      changed: applied.changed,
      cursor: page.nextCursor,
      balances: page.accounts,
    });
    addCounts(counts, applied.counts);
    current = page.nextCursor;
    if (!page.hasMore) {
      return { ...counts, cursor: current };
    }
  }
  return { ...counts, cursor: current };
}

export async function runTransactionSync(input: RunSyncLoopInput): Promise<SyncLoopResult> {
  try {
    return await pullPages(input, input.initialCursor);
  } catch (error) {
    if (
      error instanceof PlaidConnectError &&
      error.plaidErrorCode === MUTATION_DURING_PAGINATION
    ) {
      return pullPages(input, input.initialCursor);
    }
    throw error;
  }
}
