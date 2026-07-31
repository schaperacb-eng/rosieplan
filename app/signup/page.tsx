import AuthShell from "@/components/auth-shell";
import SignUpForm from "@/components/signup-form";

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="Start budgeting with RosiePlan in minutes."
    >
      <SignUpForm />
    </AuthShell>
  );
}
