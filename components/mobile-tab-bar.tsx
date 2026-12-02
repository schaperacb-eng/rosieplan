"use client";

import {
  isSectionActive,
  mobileTabSections,
  type DashboardSection,
} from "@/lib/navigation/routes";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function MobileTabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Dashboard"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-sage-100 bg-white/95 backdrop-blur-md print:hidden sm:hidden"
    >
      <ul className="pb-safe grid grid-cols-7">
        {mobileTabSections.map((section) => {
          const isActive = isSectionActive(pathname, section);

          return (
            <li key={section.href} className="min-w-0">
              <Link
                href={section.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-[3.75rem] flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-medium leading-none tracking-tight transition-colors hover:text-rosie-600 ${
                  isActive ? "text-rosie-500" : "text-sage-500"
                }`}
              >
                <SectionIcon section={section} />
                <span className="max-w-full truncate">{section.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SectionIcon({ section }: { section: DashboardSection }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "h-5 w-5 shrink-0",
  };

  const icons: Record<string, ReactNode> = {
    "/dashboard/home": (
      <svg {...common}>
        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z" />
      </svg>
    ),
    "/dashboard": (
      <svg {...common}>
        <rect x="4" y="3.5" width="16" height="17" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </svg>
    ),
    "/dashboard/savings": (
      <svg {...common}>
        <path d="M5 10h14v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-8Z" />
        <path d="M8 10V8a4 4 0 0 1 8 0v2" />
      </svg>
    ),
    "/dashboard/assets": (
      <svg {...common}>
        <path d="M4 20h16M6 20V9l6-4 6 4v11" />
        <path d="M10 20v-5h4v5" />
      </svg>
    ),
    "/dashboard/debt": (
      <svg {...common}>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M3 10h18" />
      </svg>
    ),
    "/dashboard/categories": (
      <svg {...common}>
        <path d="M4 8.5h7l1.5 2H20V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V8.5Z" />
      </svg>
    ),
    "/dashboard/print": (
      <svg {...common}>
        <path d="M7 8V4h10v4" />
        <path d="M7 16H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-1" />
        <path d="M7 14h10v6H7v-6Z" />
      </svg>
    ),
  };

  return icons[section.href] ?? null;
}
