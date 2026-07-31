import AuthShell from "@/components/auth-shell";
import LoginForm from "@/components/login-form";

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to continue planning your budget."
    >
      <LoginForm />
    </AuthShell>
  );
}
