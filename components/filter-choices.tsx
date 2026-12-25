"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { childKey, type CategoryGroup } from "@/lib/reports/category-filters";

function shortLabel(value: string) {
  return value.replace(/ ending in (\d{4})$/, " •• $1");
}

function toggle(values: string[], value: string) {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value];
}

// null includes the entire category, including rows without a subcategory.
type Selection = string[] | null;

function CategoryChoice({ group, selected, onChange }: {
  group: CategoryGroup;
  selected: Selection;
  onChange: (selection: Selection) => void;
}) {
  const { category, children } = group;
  const [open, setOpen] = useState(false);
  const id = useId();
  const partial = selected !== null && selected.length > 0;
  return (
    <div className="category-choice">
      <div className="category-choice__parent">
        <label>
          <input
            type="checkbox"
            name="category"
            value={category}
            checked={selected === null}
            ref={input => { if (input) input.indeterminate = partial; }}
            onChange={() => onChange(selected === null ? [] : null)}
          />
          {category}
        </label>
        {children.length > 0 && (
          <button type="button" aria-label={`Subcategories for ${category}`}
            aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
              <path d="M3 6Q6 8 8 11L13 6" strokeLinecap="round" strokeLinejoin="round" fill="none" stroke="currentColor" strokeWidth="1.75" />
            </svg>
          </button>
        )}
      </div>
      {children.length > 0 && (
        <div id={id} hidden={!open} className="category-choice__children" role="group" aria-label={category}>
          {children.map(child => (
            <label key={child}>
              <input type="checkbox" name={selected === null ? undefined : "child"}
                value={childKey(category, child)}
                checked={selected === null || selected.includes(child)}
                onChange={() => onChange(toggle(selected ?? children, child))} />
              {child}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function Choices({
  month, cards, categories, childKeys, cardOptions, groups, legacyChildren = [],
}: {
  month?: string;
  cards: string[];
  categories: string[];
  childKeys: string[];
  cardOptions: string[];
  groups: CategoryGroup[];
  legacyChildren?: string[];
}) {
  const [pickedCards, setCards] = useState(cards);
  const [choices, setChoices] = useState(() => {
    const initial = new Map<string, Selection>();
    for (const { category, children } of groups) {
      const whole = categories.includes(category);
      // Older transaction links applied a flat subcategory list after category matching.
      if (legacyChildren.length) {
        initial.set(category, children.filter(child => legacyChildren.includes(child) &&
          (whole || (!categories.length && !childKeys.length) || childKeys.includes(childKey(category, child)))));
      } else {
        initial.set(category, whole ? null : children.filter(child => childKeys.includes(childKey(category, child))));
      }
    }
    return initial;
  });
  if (!cardOptions.length && !groups.length) return null;
  const selected = pickedCards.map(shortLabel);
  for (const [category, children] of choices) {
    if (children === null) selected.push(category);
    else if (children.length) selected.push(`${category} (${children.join(", ")})`);
  }
  return (
    <details className="report-choices">
      <summary>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M3 7h4m6 0h8M3 17h8m6 0h4" />
          <circle cx="10" cy="7" r="3" fill="url(#bean-ochre)" />
            <circle cx="14" cy="17" r="3" fill="url(#bean-clay)" />
        </svg>
        Filters
        <span>{selected.length ? selected.join(" · ") : "All cards and categories"}</span>
      </summary>
      <div className="report-choices__body">
        {cardOptions.length > 0 && (
          <fieldset>
            <legend>Cards</legend>
            <div className="report-choices__options">
              {cardOptions.map(card => (
                <label key={card}>
                  <input type="checkbox" name="card" value={card} aria-label={card}
                    checked={pickedCards.includes(card)} onChange={() => setCards(toggle(pickedCards, card))} />
                  {shortLabel(card)}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {groups.length > 0 && (
          <fieldset>
            <legend>Categories</legend>
            <div className="category-choices">
              {groups.map(group => (
                <CategoryChoice key={group.category} group={group}
                  selected={choices.has(group.category) ? choices.get(group.category)! : []}
                  onChange={selection => setChoices(new Map(choices).set(group.category, selection))} />
              ))}
            </div>
          </fieldset>
        )}
        <div className="report-choices__actions">
          <span>Leave a group empty to include all.</span>
          {month && (cards.length || categories.length || childKeys.length) ? (
            <Link className="underline" href={`/?month=${month}`} prefetch={false}>Clear filters</Link>
          ) : null}
          {month && <button type="submit">Apply filters</button>}
        </div>
      </div>
    </details>
  );
}
