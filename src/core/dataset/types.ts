/** The whole blob of content a user has uploaded or pasted in one go. */
export interface Dataset {
  rawText: string;
  /** Where it came from: a file name, a sample's name, or "Pasted text". Display only. */
  name?: string;
}

/** One line within a Dataset, before any parsing. */
export interface RecordLine {
  index: number;
  raw: string;
}

/**
 * One named value within a Record. A Field with `sourceFieldKey` set is a
 * Derived Field, computed from another Field rather than produced directly
 * by splitting a Record.
 */
export interface Field {
  key: string;
  value: string;
  sourceFieldKey?: string;
  /** Set when a Derived Field's computation failed (e.g. invalid date parse). `value` is meaningless when true. */
  parseError?: boolean;
  /**
   * Set on a column of a root-level JSON array: one value per item (every column of that array has the same
   * number of items in a Record). `value` is then the items joined with line breaks.
   */
  items?: string[];
  /**
   * Set on a "(text)" column's Field when its cell had JSON: the text before and after it. `value` is that text
   * joined, without the JSON; the table (and the CSV export) show `marker` where the JSON was.
   */
  jsonSplit?: { before: string; after: string; marker: "{…}" | "[…]" };
  /**
   * Set when anonymization changed the value (see Anonymization in CONTEXT.md): the real value, shown under the fake
   * one in the table only. Never exported; the search matches it (see matchesSearch).
   */
  real?: string;
}

/** One parsed line: the full set of Fields, independent of what a Profile currently displays. */
export interface ParsedRecord {
  index: number;
  raw: string;
  fields: Field[];
}
