"use client";

import { useRef, useState } from "react";
import { useCategorySave } from "@/components/category-form";
import { useCategoryChoices } from "@/components/category-selection";
import { TransactionSaveStatus, type TransactionSaveFeedback } from "@/components/transactions/save-status";
import { MAX_RULE_SUBCATEGORY_LENGTH, merchantRuleKey, type RuleCategory } from "@/lib/review/merchant-rules";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import styles from "./categories.module.css";

export function SettingsCategories({ categories: base }: { categories: RuleCategory[] }) {
  const [categories, add] = useCategoryChoices(base);
  const [feedback, setFeedback] = useState<TransactionSaveFeedback | null>(null);
  const [child, setChild] = useState(false);
  const [parent, setParent] = useState("");
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const selected = categories.find(item => item.category === parent);
  const limit = child ? MAX_RULE_SUBCATEGORY_LENGTH : MAX_CATEGORY_LENGTH;
  const trimmed = name.trim();
  const siblings = child ? selected?.subcategories ?? [] : categories.map(item => item.category);
  const duplicate = siblings.some(value => merchantRuleKey(value) === merchantRuleKey(trimmed));
  const valid = trimmed.length > 0 && name.length <= limit && !duplicate && (!child || !!selected);
  const query = merchantRuleKey(search.trim());
  const visible = categories.filter(({ category, subcategories }) =>
    [category, ...subcategories].some(value => merchantRuleKey(value).includes(query))
  );

  const { busy, save } = useCategorySave(setFeedback, addition => {
    add(addition);
    setParent(addition.parent || addition.name);
    setName("");
    setSearch("");
  });

  return (
    <div className={styles.workspace}>
      <form className={styles.creator} onSubmit={event => {
        event.preventDefault();
        if (valid) void save({ name: trimmed, parent: child ? parent : "" });
      }} onChange={() => setFeedback(null)}>
        <fieldset disabled={busy}>
          <legend>Create new</legend>
          <div className={styles.switcher}>
            {["Category", "Subcategory"].map((label, index) => (
              <button key={label} type="button" aria-pressed={child === (index === 1)}
                onClick={() => { setChild(index === 1); setFeedback(null); }}>
                {label}
              </button>
            ))}
          </div>
          {child && <label>Parent category
            <select value={selected?.category ?? ""} required onChange={event => setParent(event.target.value)}>
              <option value="">Choose a category</option>
              {categories.map(({ category }) => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>}
          <label key="name">{child ? "Subcategory name" : "Category name"}
            <input ref={input} required maxLength={limit} value={name} aria-invalid={duplicate || name.length > limit}
              placeholder={child ? "e.g. Cat treats" : "e.g. Pet care"}
              onChange={event => setName(event.target.value)} />
          </label>
          {duplicate ? <p role="alert">That name is already in use here.</p>
            : name.length > limit ? <p role="alert">Use up to {limit} characters.</p>
            : child && selected && <p>{parent} › {trimmed || "New subcategory"}</p>}
          <button type="submit" className="account-action account-action--primary" disabled={!valid}>
            {busy ? "Saving…" : child ? "Add subcategory" : "Add category"}
          </button>
        </fieldset>
        <TransactionSaveStatus feedback={feedback} />
      </form>
      <div className={styles.library}>
        <input type="search" aria-label="Search categories and subcategories" placeholder="Search by name"
          value={search} onChange={event => setSearch(event.target.value)} />
        {!visible.length && <p role="status">No matches. Try another name or clear the search.</p>}
        <ul>
          {visible.map(({ category, subcategories }) => (
            <li key={category} className={child && category === parent ? styles.selected : undefined}>
              <div className={styles.row}>
                <strong>{category}</strong>
                <button type="button" disabled={busy} aria-label={`Add subcategory to ${category}`}
                  onClick={() => {
                    setChild(true);
                    setParent(category);
                    setFeedback(null);
                    input.current?.focus();
                  }}>+ Subcategory</button>
              </div>
              {subcategories.length > 0 && <div className={styles.chips}>
                {subcategories.map(value => <span key={value}>{value}</span>)}
              </div>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
