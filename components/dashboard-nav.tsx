"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navLinks = [
  { href: "/dashboard", label: "Budget", setupTarget: "budget" },
  { href: "/dashboard/savings", label: "Savings", setupTarget: "savings" },
  { href: "/dashboard/accounts", label: "Accounts", setupTarget: "accounts" },
  { href: "/dashboard/transactions", label: "Transactions", setupTarget: "transactions" },
  { href: "/dashboard/assets", label: "Assets", setupTarget: "assets" },
  { href: "/dashboard/debt", label: "Debt", setupTarget: "debt" },
  { href: "/dashboard/categories", label: "Categories", setupTarget: "categories" },
  { href: "/dashboard/print", label: "Print", setupTarget: "print" },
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
            data-setup-target={link.setupTarget}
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
            data-setup-target={link.setupTarget}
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
