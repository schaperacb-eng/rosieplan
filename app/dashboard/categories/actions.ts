"use server";

import {
  findDuplicateCategory,
  normalizeCategoryName,
} from "@/lib/categories/utils";
import type { Category, CategoryFormData, CategoryType } from "@/lib/types/category";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

type ActionResult = {
  error?: string;
  category?: Category;
};

async function getAuthenticatedClient() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "You must be logged in to manage categories." as const };
  }

  return { supabase, userId: user.id };
}

function revalidateCategoryPages() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/categories");
}

function validateCategoryFormData(formData: CategoryFormData): string | null {
  const name = formData.name.trim().replace(/\s+/g, " ");

  if (!name) {
    return "Category name is required.";
  }

  const validTypes: CategoryType[] = ["income", "expense", "both"];
  if (!validTypes.includes(formData.category_type)) {
    return "Select a valid category type.";
  }

  return null;
}

async function loadUserCategories(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("user_id", userId)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as Category[];
}

export async function createCategory(
  formData: CategoryFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateCategoryFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const trimmedName = formData.name.trim().replace(/\s+/g, " ");

  try {
    const existingCategories = await loadUserCategories(
      auth.supabase,
      auth.userId,
    );
    const duplicate = findDuplicateCategory(existingCategories, trimmedName);
    if (duplicate) {
      return { error: "A category with this name already exists." };
    }

    const { data, error } = await auth.supabase
      .from("categories")
      .insert({
        user_id: auth.userId,
        name: trimmedName,
        category_type: formData.category_type,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return { error: "A category with this name already exists." };
      }
      return { error: error.message };
    }

    revalidateCategoryPages();
    return { category: data as Category };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not create category.",
    };
  }
}

export async function updateCategory(
  categoryId: string,
  formData: CategoryFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateCategoryFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const trimmedName = formData.name.trim().replace(/\s+/g, " ");

  try {
    const existingCategories = await loadUserCategories(
      auth.supabase,
      auth.userId,
    );
    const duplicate = findDuplicateCategory(
      existingCategories,
      trimmedName,
      categoryId,
    );
    if (duplicate) {
      return { error: "A category with this name already exists." };
    }

    const { data, error } = await auth.supabase
      .from("categories")
      .update({
        name: trimmedName,
        category_type: formData.category_type,
      })
      .eq("id", categoryId)
      .eq("user_id", auth.userId)
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return { error: "A category with this name already exists." };
      }
      return { error: error.message };
    }

    revalidateCategoryPages();
    return { category: data as Category };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not update category.",
    };
  }
}

export async function deleteCategory(categoryId: string): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { error } = await auth.supabase
    .from("categories")
    .delete()
    .eq("id", categoryId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateCategoryPages();
  return {};
}
