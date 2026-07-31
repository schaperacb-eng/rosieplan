"use client";

import { useId, useState, type ReactNode } from "react";

type CollapsibleSectionProps = {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
  action?: ReactNode;
  collapsedSummary?: ReactNode;
  headerContent?: ReactNode | ((isOpen: boolean) => ReactNode);
  className?: string;
  contentClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

function ChevronIcon({ isOpen }: { isOpen: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={`h-5 w-5 shrink-0 text-sage-500 transition-transform duration-200 ${
        isOpen ? "rotate-180" : "rotate-0"
      }`}
    >
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.25a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.08z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export default function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
  action,
  collapsedSummary,
  headerContent,
  className = "",
  contentClassName = "px-6 pb-6 pt-0 sm:px-8 sm:pb-8",
  open,
  onOpenChange,
}: CollapsibleSectionProps) {
  const contentId = useId();
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : internalOpen;

  const setOpen = (next: boolean) => {
    if (!isControlled) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  const toggle = () => {
    setOpen(!isOpen);
  };

  const renderedHeader =
    typeof headerContent === "function" ? headerContent(isOpen) : headerContent;

  return (
    <section
      className={`rounded-2xl border border-sage-100 bg-white shadow-sm ${className}`}
    >
      <div
        className={`flex items-center justify-between gap-3 ${
          isOpen ? "px-6 py-4 sm:px-8" : "px-6 py-3 sm:px-8"
        }`}
      >
        <button
          type="button"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-controls={contentId}
          aria-label={renderedHeader ? undefined : title}
          className="-mx-2 flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1 text-left transition-colors hover:bg-sage-50/80"
        >
          <ChevronIcon isOpen={isOpen} />
          {renderedHeader ?? (
            <h2 className="text-lg font-semibold text-sage-700">{title}</h2>
          )}
        </button>
        {action && (
          <div
            className="shrink-0"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {action}
          </div>
        )}
      </div>

      {!isOpen && collapsedSummary}

      <div
        id={contentId}
        hidden={!isOpen}
        className={isOpen ? contentClassName : "sr-only"}
        aria-hidden={!isOpen}
      >
        {children}
      </div>
    </section>
  );
}
