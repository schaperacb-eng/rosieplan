import DashboardFrame from "@/components/dashboard-frame";
import { loadSetupGuide } from "@/lib/setup-guide/load";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const snapshot = await loadSetupGuide();

  return (
    <div className="flex min-h-full flex-col bg-cream">
      <script src="https://cdn.plaid.com/link/v2/stable/link-initialize.js" async />
      <DashboardFrame snapshot={snapshot}>{children}</DashboardFrame>
    </div>
  );
}
