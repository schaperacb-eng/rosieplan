"use client";

import Link from "next/link";
import PlaidLinkButton from "@/components/plaid-link-button";
import SyncNowButton from "@/components/sync-now-button";
import { amountToneClass, formatMoney } from "@/lib/plaid/display";
import { accountKindLabel } from "@/lib/plaid/map-account";
import {
  connectionStatusDetail,
  connectionStatusLabel,
  connectionStatusTone,
} from "@/lib/plaid/connection-status";
import type { ConnectedInstitutionView } from "@/lib/plaid/load-connections";
import { useRouter } from "next/navigation";

const toneClassName = {
  ok: "bg-sage-50 text-sage-700",
  warn: "bg-rosie-50 text-rosie-600",
  muted: "bg-cream-dark text-sage-600",
} as const;

type ConnectedAccountsProps = {
  institutions: ConnectedInstitutionView[];
  loadError: string | null;
  showSandboxHint: boolean;
  userEmail: string;
};

function AccountMask({ mask }: { mask: string | null }) {
  if (!mask) {
    return null;
  }
  return <span> · •••• {mask}</span>;
}

export default function ConnectedAccounts({
  institutions,
  loadError,
  showSandboxHint,
  userEmail,
}: ConnectedAccountsProps) {
  const router = useRouter();
  const accountCount = institutions.reduce((total, institution) => total + institution.accounts.length, 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Bank connections</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Accounts</h1>
          <p className="mt-2 text-sage-600">
            Signed in as <span className="font-medium text-sage-700">{userEmail}</span>
          </p>
        </div>
        <PlaidLinkButton onConnected={() => router.refresh()} />
      </div>

      {showSandboxHint && (
        <p className="rounded-xl bg-sage-50 px-4 py-3 text-sm text-sage-700">
          Sandbox: in Plaid Link, choose <span className="font-medium">First Platypus Bank</span> and
          sign in with username <span className="font-medium">user_good</span> and password{" "}
          <span className="font-medium">pass_good</span>. If asked for a code, use 1234.
        </p>
      )}

      {loadError ? (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600" role="alert">
          {loadError}
        </p>
      ) : (
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-sage-600">Connected institutions</p>
            <p className="mt-2 text-2xl font-bold text-sage-700">{institutions.length}</p>
          </div>
          <div className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-sage-600">Linked accounts</p>
            <p className="mt-2 text-2xl font-bold text-sage-700">{accountCount}</p>
          </div>
        </section>
      )}

      {!loadError && institutions.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-sage-700">No banks connected yet</h2>
          <p className="mt-2 text-sage-600">
            Connect a bank to import its accounts and transactions. Nothing is added to your budget
            until a later review step.
          </p>
        </section>
      ) : null}

      {!loadError && institutions.length > 0 ? (
        <div className="space-y-6">
          {institutions.map((institution) => {
            const tone = connectionStatusTone(institution.connectionStatus);
            const detail = connectionStatusDetail(institution.connectionStatus);
            return (
              <section
                key={institution.id}
                className="rounded-2xl border border-sage-100 bg-white shadow-sm"
              >
                <div className="flex flex-col gap-3 border-b border-sage-100 px-6 py-5 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-xl font-semibold text-sage-700">
                      {institution.institutionName}
                    </h2>
                    {detail && <p className="mt-1 text-sm text-sage-600">{detail}</p>}
                    {institution.syncError ? (
                      <p className="mt-1 text-sm text-rosie-600">{institution.syncError}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SyncNowButton itemId={institution.id} />
                    <span
                      className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${toneClassName[tone]}`}
                    >
                      {connectionStatusLabel(institution.connectionStatus)}
                    </span>
                  </div>
                </div>
                {institution.accounts.length === 0 ? (
                  <p className="px-6 py-5 text-sm text-sage-600">
                    No accounts were returned for this connection.
                  </p>
                ) : (
                  <ul className="divide-y divide-sage-100">
                    {institution.accounts.map((account) => (
                      <li
                        key={account.id}
                        className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6"
                      >
                        <div className="min-w-0">
                          <p className="break-words font-medium text-sage-700">{account.name}</p>
                          <p className="mt-1 text-sm text-sage-600">
                            {accountKindLabel(account.accountKind)}
                            <AccountMask mask={account.mask} />
                            {account.subtype ? <span> · {account.subtype}</span> : null}
                          </p>
                          {account.officialName && account.officialName !== account.name ? (
                            <p className="mt-1 break-words text-sm text-sage-600">{account.officialName}</p>
                          ) : null}
                          {account.currentBalance != null ? (
                            <p className="mt-2 text-sm text-sage-600">
                              Current{" "}
                              <span className={amountToneClass(account.currentBalance)}>
                                {formatMoney(account.currentBalance, account.isoCurrencyCode)}
                              </span>
                              {account.availableBalance != null ? (
                                <>
                                  {" "}
                                  · Available{" "}
                                  <span className={amountToneClass(account.availableBalance)}>
                                    {formatMoney(account.availableBalance, account.isoCurrencyCode)}
                                  </span>
                                </>
                              ) : null}
                            </p>
                          ) : (
                            <p className="mt-2 text-sm text-sage-600">Balance appears after sync.</p>
                          )}
                          <Link
                            href={`/dashboard/transactions?account=${account.id}`}
                            className="mt-2 inline-block text-sm font-medium text-rosie-600 hover:text-rosie-500"
                          >
                            View transactions
                          </Link>
                        </div>
                        {account.isHidden ? (
                          <span className="rounded-full bg-cream-dark px-3 py-1 text-xs font-medium text-sage-600">
                            Hidden
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
