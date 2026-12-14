"use client";

import { useState } from "react";
import { CategoryForm, type CategoryAddition } from "@/components/category-form";
import type { RuleCategory } from "@/lib/review/merchant-rules";
import type { CategorySelection } from "@/lib/transactions/category-overrides";

export function useCategoryChoices(base: RuleCategory[]) {
  const [additions, setAdditions] = useState<CategoryAddition[]>([]);
  const catalog = new Map(base.map(({ category, subcategories }) => [category, new Set(subcategories)]));
  for (const { name, parent } of additions) {
    if (parent) catalog.get(parent)?.add(name);
    else if (!catalog.has(name)) catalog.set(name, new Set());
  }

  const add = (addition: CategoryAddition): CategorySelection => {
    setAdditions((current) => [...current, addition]);
    return addition.parent
      ? { category: addition.parent, subcategory: addition.name }
      : { category: addition.name, subcategory: "" };
  };
  return [Array.from(catalog, ([category, subcategories]) => ({ category, subcategories: [...subcategories] })), add] as const;
}

export function CategoryFields({ categories, choice, onChange, required, emptyLabel = "Choose a category" }: {
  categories: RuleCategory[];
  choice: CategorySelection;
  onChange: (choice: CategorySelection) => void;
  required?: boolean;
  emptyLabel?: string;
}) {
  const available = categories.find(({ category }) => category === choice.category);
  const subcategories = available?.subcategories ?? [];

  return (
    <>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">Category
        <select className="account-action min-w-0" value={choice.category} required={required}
          onChange={(event) => onChange({ category: event.target.value, subcategory: "" })}>
          <option value="">{emptyLabel}</option>
          {!available && choice.category && <option value={choice.category}>{choice.category}</option>}
          {categories.map(({ category }) => <option key={category} value={category}>{category}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">Subcategory
        <select className="account-action min-w-0" value={choice.subcategory} disabled={!subcategories.length && !choice.subcategory}
          onChange={(event) => onChange({ ...choice, subcategory: event.target.value })}>
          <option value="">Optional</option>
          {choice.subcategory && !subcategories.includes(choice.subcategory) &&
            <option value={choice.subcategory}>{choice.subcategory}</option>}
          {subcategories.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
    </>
  );
}

export function InlineCategoryForm({ categories, choice, onAdded }: {
  categories: RuleCategory[];
  choice: CategorySelection;
  onAdded: (addition: CategoryAddition) => void;
}) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold">Add a category or subcategory</summary>
      <div className="mt-3">
        <CategoryForm key={choice.category} categories={categories} initialParent={choice.category} onAdded={onAdded} />
      </div>
    </details>
  );
}
