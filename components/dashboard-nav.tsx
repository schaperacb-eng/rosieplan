"use client";

import { dashboardSections, isSectionActive } from "@/lib/navigation/routes";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function DashboardNav() {
  const pathname = usePathname();

  return (
    <div className="hidden items-center gap-1 sm:flex">
      {dashboardSections.map((link) => {
        const isActive = isSectionActive(pathname, link);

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
