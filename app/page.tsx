import Link from "next/link";

const benefits = [
  {
    title: "Plan each paycheck",
    description:
      "Split every deposit into bills, savings, and spending before the money disappears.",
  },
  {
    title: "Track bills and spending",
    description:
      "Keep recurring bills and day-to-day purchases in one calm, easy-to-read place.",
  },
  {
    title: "See what is left",
    description:
      "Always know your safe-to-spend amount so you can make confident choices.",
  },
];

export default function Home() {
  return (
    <div className="flex min-h-full flex-col bg-cream">
      {/* Navigation */}
      <header className="sticky top-0 z-50 border-b border-rosie-100/70 bg-white/85 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="text-xl font-semibold tracking-tight text-sage-700 sm:text-2xl"
          >
            Rosie<span className="text-rosie-500">Plan</span>
          </Link>
          <Link
            href="/login"
            className="rounded-full px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 sm:px-5 sm:text-base"
          >
            Log In
          </Link>
        </nav>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Hero */}
        <section className="relative overflow-hidden px-4 py-20 sm:px-6 sm:py-28 lg:px-8 lg:py-32">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10"
          >
            <div className="absolute -top-20 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-rosie-100/60 blur-3xl sm:h-96 sm:w-96" />
            <div className="absolute right-0 bottom-0 h-64 w-64 translate-x-1/4 rounded-full bg-sage-100/70 blur-3xl sm:h-80 sm:w-80" />
          </div>

          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-4xl font-bold tracking-tight text-sage-700 sm:text-5xl lg:text-6xl">
              Budgeting made simple.
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-sage-600 sm:text-xl">
              Know exactly where your money is going without complicated
              spreadsheets.
            </p>

            <div className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
              <Link
                href="/signup"
                className="inline-flex items-center justify-center rounded-full bg-rosie-500 px-8 py-3.5 text-base font-semibold text-white shadow-md shadow-rosie-500/20 transition-colors hover:bg-rosie-600"
              >
                Get Started
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-full border border-sage-200 bg-white px-8 py-3.5 text-base font-semibold text-sage-700 transition-colors hover:border-sage-300 hover:bg-sage-50"
              >
                Log In
              </Link>
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section className="border-t border-rosie-100/60 bg-white px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <h2 className="text-center text-2xl font-semibold text-sage-700 sm:text-3xl">
              Everything you need to feel in control
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-center text-sage-600">
              RosiePlan keeps budgeting warm and approachable — no finance degree
              required.
            </p>

            <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
              {benefits.map((benefit, index) => (
                <li
                  key={benefit.title}
                  className="rounded-2xl border border-sage-100 bg-cream p-6 shadow-sm sm:p-8"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-rosie-100 text-sm font-bold text-rosie-600">
                    {index + 1}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-sage-700">
                    {benefit.title}
                  </h3>
                  <p className="mt-2 text-base leading-relaxed text-sage-600">
                    {benefit.description}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-sage-100 bg-sage-50 px-4 py-8 text-center sm:px-6 lg:px-8">
        <p className="text-sm text-sage-600">© 2026 RosiePlan</p>
      </footer>
    </div>
  );
}
