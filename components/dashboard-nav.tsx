"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransactionsInbox } from "@/lib/transactions-inbox/inbox-context";

const navLinks = [
  { href: "/dashboard", label: "Budget" },
  { href: "/dashboard/transactions", label: "Activity", showInboxBadge: true },
  { href: "/dashboard/spending-plan", label: "Spending Plan" },
  { href: "/dashboard/accounts", label: "Accounts" },
  { href: "/dashboard/savings", label: "Savings" },
  { href: "/dashboard/assets", label: "Assets" },
  { href: "/dashboard/debt", label: "Debt" },
  { href: "/dashboard/categories", label: "Categories" },
  { href: "/dashboard/print", label: "Print" },
] as const;

function NavLink({
  href,
  label,
  showInboxBadge,
  className,
}: {
  href: string;
  label: string;
  showInboxBadge?: boolean;
  className: string;
}) {
  const { needsReviewCount } = useTransactionsInbox();
  const showBadge = showInboxBadge && needsReviewCount > 0;

  return (
    <Link href={href} className={`relative ${className}`}>
      {label}
      {showBadge && (
        <span className="ml-1.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-rosie-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
          {needsReviewCount > 99 ? "99+" : needsReviewCount}
        </span>
      )}
    </Link>
  );
}

export default function DashboardNav() {
  const pathname = usePathname();

  return (
    <div className="hidden items-center gap-1 sm:flex">
      {navLinks.map((link) => {
        const isActive =
          link.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(link.href);

        return (
          <NavLink
            key={link.href}
            href={link.href}
            label={link.label}
            showInboxBadge={"showInboxBadge" in link && link.showInboxBadge}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-rosie-100 text-rosie-600"
                : "text-sage-600 hover:bg-sage-50 hover:text-sage-700"
            }`}
          />
        );
      })}
    </div>
  );
}

export function DashboardMobileNav() {
  const pathname = usePathname();

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 sm:hidden">
      {navLinks.map((link) => {
        const isActive =
          link.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(link.href);

        return (
          <NavLink
            key={link.href}
            href={link.href}
            label={link.label}
            showInboxBadge={"showInboxBadge" in link && link.showInboxBadge}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-rosie-100 text-rosie-600"
                : "border border-sage-200 bg-white text-sage-600"
            }`}
          />
        );
      })}
    </div>
  );
}
