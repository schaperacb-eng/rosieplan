import "server-only";

import { createClient } from "@/lib/supabase/server";

export async function getPlaidApiUser(): Promise<
  { userId: string } | { error: string; status: 401 }
> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "You must be signed in to connect a bank.", status: 401 };
  }

  return { userId: user.id };
}
