import Link from "next/link";

type AuthShellProps = {
  title: string;
  subtitle: string;
  children: React.ReactNode;
};

export default function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="flex min-h-full flex-col bg-cream">
      <header className="pt-safe border-b border-rosie-100/70 bg-white/85 backdrop-blur-md">
        <nav className="safe-inline mx-auto flex h-16 max-w-6xl items-center">
          <Link
            href="/"
            className="text-xl font-semibold tracking-tight text-sage-700 sm:text-2xl"
          >
            Rosie<span className="text-rosie-500">Plan</span>
          </Link>
        </nav>
      </header>

      <main className="auth-main-pad safe-inline flex flex-1 items-center justify-center">
        <div className="w-full max-w-md">
          <div className="rounded-2xl border border-sage-100 bg-white p-8 shadow-sm">
            <h1 className="text-2xl font-bold text-sage-700">{title}</h1>
            <p className="mt-2 text-sage-600">{subtitle}</p>
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
