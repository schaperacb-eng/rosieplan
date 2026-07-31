import { redirect } from "next/navigation";

type LegacyLoanDetailsPageProps = {
  params: Promise<{ loanId: string }>;
};

export default async function LegacyLoanDetailsPage({
  params,
}: LegacyLoanDetailsPageProps) {
  const { loanId } = await params;
  redirect(`/dashboard/debt/${loanId}`);
}
