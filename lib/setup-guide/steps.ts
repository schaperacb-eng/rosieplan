export const SETUP_GUIDE_STEP_IDS = [
  "welcome",
  "budget",
  "bank",
  "transactions",
  "savings-debt",
  "help",
] as const;

export type SetupGuideStepId = (typeof SETUP_GUIDE_STEP_IDS)[number];

export type SetupGuideActionLink = {
  href: string;
  label: string;
};

export type SetupGuideStep = {
  id: SetupGuideStepId;
  eyebrow: string;
  title: string;
  body: string;
  /** Nav targets to ring while this step is open. Matches `data-setup-target` and the same href. */
  highlights: readonly string[];
  actions: readonly SetupGuideActionLink[];
};

export const SETUP_GUIDE_STEPS: readonly SetupGuideStep[] = [
  {
    id: "welcome",
    eyebrow: "Welcome",
    title: "Let's set up your plan",
    body: "RosiePlan is ready for this month's income, bills, and the rest of your money picture. This short guide shows where each piece lives. You can leave whenever you want and come back to the same step.",
    highlights: [],
    actions: [],
  },
  {
    id: "budget",
    eyebrow: "Monthly plan",
    title: "Add income and categories",
    body: "Budget is your plan for the month. Create the ledger, add your income, then add bills and everyday spending. Each row uses a category, so groceries stay with groceries. You can make a category while you add a row, or on the Categories page.",
    highlights: ["budget", "categories"],
    actions: [
      { href: "/dashboard", label: "Open Budget" },
      { href: "/dashboard/categories", label: "Open Categories" },
    ],
  },
  {
    id: "bank",
    eyebrow: "Accounts",
    title: "Connect a bank",
    body: "Accounts is where a bank connection lives. Linking a bank brings in balances and transactions for you to look over. You can skip this and keep typing your plan by hand.",
    highlights: ["accounts"],
    actions: [{ href: "/dashboard/accounts", label: "Open Accounts" }],
  },
  {
    id: "transactions",
    eyebrow: "Transactions",
    title: "Review what came in and went out",
    body: "After a bank is connected, Transactions shows the activity the bank reported. Those rows stay on this list. Your budget changes only when you edit it yourself.",
    highlights: ["transactions"],
    actions: [{ href: "/dashboard/transactions", label: "Review transactions" }],
  },
  {
    id: "savings-debt",
    eyebrow: "Savings and debt",
    title: "Track money set aside and money you owe",
    body: "Savings is for accounts you are putting money into. Debt is for loans and credit cards, including what you still owe. Add what you have. If you don't have one of these yet, skip ahead.",
    highlights: ["savings", "debt"],
    actions: [
      { href: "/dashboard/savings", label: "Open Savings" },
      { href: "/dashboard/debt", label: "Open Debt" },
    ],
  },
  {
    id: "help",
    eyebrow: "All set",
    title: "You can open this guide again",
    body: "Choose Setup guide, next to Log out, whenever you want a reminder. It keeps the step you were on. Budget, Accounts, Transactions, Savings, Debt, and Categories all live in the menu.",
    highlights: [],
    actions: [],
  },
];

const stepsById = new Map(SETUP_GUIDE_STEPS.map((step) => [step.id, step]));

export function isSetupGuideStepId(value: string): value is SetupGuideStepId {
  return stepsById.has(value as SetupGuideStepId);
}

export function getSetupGuideStep(stepId: string): SetupGuideStep {
  if (isSetupGuideStepId(stepId)) {
    return stepsById.get(stepId) ?? SETUP_GUIDE_STEPS[0];
  }
  return SETUP_GUIDE_STEPS[0];
}

export function setupGuideStepIndex(stepId: string): number {
  const index = SETUP_GUIDE_STEP_IDS.indexOf(
    isSetupGuideStepId(stepId) ? stepId : "welcome",
  );
  return index === -1 ? 0 : index;
}
