"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navLinks = [
  { href: "/dashboard", label: "Budget" },
  { href: "/dashboard/transactions", label: "Transactions", badge: true },
  { href: "/dashboard/spending-plan", label: "Spending Plan" },
  { href: "/dashboard/accounts", label: "Accounts" },
  { href: "/dashboard/savings", label: "Savings" },
  { href: "/dashboard/assets", label: "Assets" },
  { href: "/dashboard/debt", label: "Debt" },
  { href: "/dashboard/categories", label: "Categories" },
  { href: "/dashboard/print", label: "Print" },
];

function NavLabel({ label, count }: { label: string; count: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {label}
      {count > 0 ? (
        <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rosie-500 px-1.5 text-[11px] font-semibold leading-none text-white">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </span>
  );
}

export default function DashboardNav({ reviewCount = 0 }: { reviewCount?: number }) {
  const pathname = usePathname();

  return (
    <div className="hidden items-center gap-1 sm:flex">
      {navLinks.map((link) => {
        const isActive =
          link.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(link.href);

        return (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-rosie-100 text-rosie-600"
                : "text-sage-600 hover:bg-sage-50 hover:text-sage-700"
            }`}
          >
            <NavLabel label={link.label} count={link.badge ? reviewCount : 0} />
          </Link>
        );
      })}
    </div>
  );
}

export function DashboardMobileNav({ reviewCount = 0 }: { reviewCount?: number }) {
  const pathname = usePathname();

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 sm:hidden">
      {navLinks.map((link) => {
        const isActive =
          link.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(link.href);

        return (
          <Link
            key={link.href}
            href={link.href}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-rosie-100 text-rosie-600"
                : "border border-sage-200 bg-white text-sage-600"
            }`}
          >
            <NavLabel label={link.label} count={link.badge ? reviewCount : 0} />
          </Link>
        );
      })}
    </div>
  );
}
