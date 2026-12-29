export type CharacterStyle = "current" | "reference";
export const CHARACTER_STYLE_KEY = "afterfall.characterStyle";

/** Explicit comparison links win over the saved preference; new players keep the original cast. */
export function resolveCharacterStyle(query: string | null, saved: string | null): CharacterStyle {
  if (query === "current" || query === "reference") return query;
  return saved === "reference" ? "reference" : "current";
}
