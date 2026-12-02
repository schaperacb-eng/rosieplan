This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Bank connections (Plaid Sandbox)

A signed-in user can link a bank from **Accounts**, import transactions, and review them under **Transactions**. Access tokens stay on the server. Sandbox is the default; set `PLAID_ENV=production` only after Plaid approves Production access. `development` is not a valid environment.

Copy `.env.example` to `.env.local` and set `PLAID_CLIENT_ID`, `PLAID_SECRET`, and `PLAID_ENV` (`sandbox` by default), plus `SUPABASE_SERVICE_ROLE_KEY` and the existing Supabase URL and publishable key. Do not prefix the Plaid secret or the service role key with `NEXT_PUBLIC_`, and do not commit real secrets.

Apply the bank migrations through `supabase/migrations/20261202190000_plaid_account_balances.sql`. If the earlier migrations are already applied, that balances file is the only new one. Sandbox login is username `user_good` and password `pass_good` at First Platypus Bank or Tartan Bank. Then use **Sync now** if the connection was created before transaction import. Full steps are in [docs/plaid-sandbox-setup.md](docs/plaid-sandbox-setup.md).

## Setup guide

New accounts see a short setup guide after the first login. It walks through the monthly budget, connecting a bank, transactions, savings, and debt. People who already had an account are not prompted. Anyone can open it again from **Setup guide** next to Log out.

Run this file in the Supabase SQL Editor before relying on the guide:

`supabase/migrations/20261202210000_user_onboarding.sql`

The file creates `user_onboarding`, turns on row level security, leaves existing accounts unprompted, and adds a trigger so later signups are prompted. Running it again does not reset someone who already started.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
