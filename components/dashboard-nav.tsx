"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navLinks = [
  { href: "/dashboard", label: "Budget" },
  { href: "/dashboard/savings", label: "Savings" },
  { href: "/dashboard/accounts", label: "Accounts" },
  { href: "/dashboard/transactions", label: "Transactions" },
  { href: "/dashboard/assets", label: "Assets" },
  { href: "/dashboard/debt", label: "Debt" },
  { href: "/dashboard/categories", label: "Categories" },
  { href: "/dashboard/print", label: "Print" },
];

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
          <Link
            key={link.href}
            href={link.href}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-rosie-100 text-rosie-600"
                : "text-sage-600 hover:bg-sage-50 hover:text-sage-700"
            }`}
          >
            {link.label}
          </Link>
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
          <Link
            key={link.href}
            href={link.href}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-rosie-100 text-rosie-600"
                : "border border-sage-200 bg-white text-sage-600"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </div>
  );
}
