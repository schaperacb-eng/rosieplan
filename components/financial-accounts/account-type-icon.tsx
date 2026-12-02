import type { FinancialAccountType } from "@/lib/types/financial-account-ui";

type AccountTypeIconProps = {
  type: FinancialAccountType;
  className?: string;
};

const iconClassName = "h-4 w-4 shrink-0 text-sage-400";

export default function AccountTypeIcon({ type, className }: AccountTypeIconProps) {
  const combined = className ? `${iconClassName} ${className}` : iconClassName;

  switch (type) {
    case "checking":
      return (
        <svg className={combined} viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect
            x="3"
            y="5"
            width="18"
            height="14"
            rx="2"
            className="stroke-current"
            strokeWidth="1.75"
          />
          <path
            d="M3 10h18M7 15h4"
            className="stroke-current"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      );
    case "savings":
      return (
        <svg className={combined} viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M12 3v18M8 7c0-2.2 1.8-4 4-4s4 1.8 4 4-1.8 4-4 4-4-1.8-4-4-4-4 1.8-4 4 4 4 4 4"
            className="stroke-current"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "credit_card":
      return (
        <svg className={combined} viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect
            x="2"
            y="5"
            width="20"
            height="14"
            rx="2"
            className="stroke-current"
            strokeWidth="1.75"
          />
          <path d="M2 10h20" className="stroke-current" strokeWidth="1.75" />
          <path
            d="M6 15h3"
            className="stroke-current"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      );
    case "cash":
      return (
        <svg className={combined} viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect
            x="4"
            y="6"
            width="16"
            height="12"
            rx="2"
            className="stroke-current"
            strokeWidth="1.75"
          />
          <circle cx="12" cy="12" r="2.5" className="stroke-current" strokeWidth="1.75" />
        </svg>
      );
    case "investment":
      return (
        <svg className={combined} viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M4 18V6M4 18h16M8 14l3-4 3 2 4-6"
            className="stroke-current"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return null;
  }
}
