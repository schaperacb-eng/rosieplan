export type CategoryType = "income" | "expense" | "both";

export type Category = {
  id: string;
  user_id: string;
  name: string;
  category_type: CategoryType;
  created_at: string;
};

export type CategoryFormData = {
  name: string;
  category_type: CategoryType;
};
