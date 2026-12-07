import type { ParsedRecord } from "@/core/dataset/types";

/**
 * Case-insensitive substring match against the value of any Visible Field
 * (fields not currently visible are ignored, even if their value matches).
 * An anonymized cell matches on its real value too, shown under the fake one: a real email
 * finds that person's rows, and with them the fake value they were given.
 * An empty/whitespace-only term matches every Record — "no search active".
 */
export function matchesSearch(record: ParsedRecord, visibleFieldKeys: string[], term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (needle === "") return true;

  return visibleFieldKeys.some((key) => {
    const field = record.fields.find((f) => f.key === key);
    if (field === undefined) return false;
    return field.value.toLowerCase().includes(needle) || (field.real?.toLowerCase().includes(needle) ?? false);
  });
}
