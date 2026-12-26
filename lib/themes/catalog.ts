import { defaultFiles, type Artwork } from "./default";
import { watercolor } from "./watercolor";

export type { Artwork };
type Files = Record<Artwork, string>;

export function resolveArtwork(id: string, overrides: Partial<Files>) {
  const result = {} as Files;
  for (const key of Object.keys(defaultFiles) as Artwork[]) {
    const file = overrides[key];
    result[key] = file ? `/themes/${id}/${file}` : `/themes/default/${defaultFiles[key]}`;
  }
  return result;
}

function theme(id: string, label: string, files: Partial<Files> = {}) {
  return { id, label, art: resolveArtwork(id, files) };
}

export const defaultTheme = theme("default", "Default");

export const themes = [
  defaultTheme,
  theme("watercolor", "Watercolor", watercolor),
];

export const themeStorageKey = "beans-counter.theme";

export function findTheme(id: string | null) {
  return themes.find(theme => theme.id === id) ?? defaultTheme;
}

const backgrounds = ["logo", "portrait", "loaf", "tail", "bean", "reaction-poses"] as const;

// CSS backgrounds and React images use the same resolved assets and fallback.
export const artworkStyles = themes.map(({ id, art }) => {
  const rules = backgrounds.map(key => `--art-${key}:url("${art[key]}");`).join("");
  return `html[data-theme="${id}"]{${rules}}`;
}).join("\n");
