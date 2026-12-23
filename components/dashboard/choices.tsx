"use client";

import Link from "next/link";
import { useState } from "react";

function shortLabel(value: string) {
  return value.replace(/ ending in (\d{4})$/, " •• $1");
}

function Group({ name, options, selected, onChange }: {
  name: "card" | "category";
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  if (!options.length) return null;
  return (
    <fieldset>
      <legend>{name === "card" ? "Cards" : "Categories"}</legend>
      <div className="report-choices__options">
        {options.map(option => (
          <label key={option}>
            <input
              type="checkbox"
              name={name}
              value={option}
              aria-label={option}
              checked={selected.includes(option)}
              onChange={event => onChange(event.target.checked
                ? [...selected, option]
                : selected.filter(value => value !== option))}
            />
            {name === "card" ? shortLabel(option) : option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Choices({ month, cards, categories, cardOptions, categoryOptions }: {
  month: string;
  cards: string[];
  categories: string[];
  cardOptions: string[];
  categoryOptions: string[];
}) {
  const [pickedCards, setCards] = useState(cards);
  const [pickedCategories, setCategories] = useState(categories);
  if (!cardOptions.length && !categoryOptions.length) return null;
  const selected = [...pickedCards.map(shortLabel), ...pickedCategories];
  return (
    <details className="report-choices">
      <summary>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M3 7h4m6 0h8M3 17h8m6 0h4" />
          <circle cx="10" cy="7" r="3" /><circle cx="14" cy="17" r="3" />
        </svg>
        Filters
        <span>{selected.length ? selected.join(" · ") : "All cards and categories"}</span>
      </summary>
      <div className="report-choices__body">
        <Group name="card" options={cardOptions} selected={pickedCards} onChange={setCards} />
        <Group name="category" options={categoryOptions} selected={pickedCategories} onChange={setCategories} />
        <div className="report-choices__actions">
          <span>Leave a group empty to include all.</span>
          {cards.length || categories.length ? (
            <Link className="underline" href={`/?month=${month}`} prefetch={false}>Clear filters</Link>
          ) : null}
          <button type="submit">Apply filters</button>
        </div>
      </div>
    </details>
  );
}
