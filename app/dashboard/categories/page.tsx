import CategoriesDashboard from "@/components/categories-dashboard";
import type { Category } from "@/lib/types/category";
import { requireUser } from "@/lib/supabase/auth";

export default async function CategoriesPage() {
  const { supabase, user } = await requireUser();

  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("user_id", user.id)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (
    <CategoriesDashboard
      categories={(data ?? []) as Category[]}
      userEmail={user.email ?? "your account"}
    />
  );
}
