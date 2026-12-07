import {
  IDENTITY_KINDS,
  type Anonymizer,
  type FakePerson,
  type IdentityValue,
  type PlaceholderType,
} from "@/core/anonymization/createAnonymizer";
import { detectSensitiveColumn } from "@/core/anonymization/detectSensitiveColumn";
import type { AnonymizationKind, AnonymizationRules } from "@/core/anonymization/types";
import type { Field, ParsedRecord } from "@/core/dataset/types";
import { applyDerivedFields } from "@/core/derived-fields/applyDerivedFields";
import type { DerivedFieldSpec } from "@/core/derived-fields/types";

/** How many rows a placeholder column's type is detected from, as for the column hints. */
const TYPE_SAMPLE_SIZE = 200;

/** What a column is anonymized as: its kind, and for a "placeholder" column the type of data detected in it. */
interface ColumnRule {
  kind: AnonymizationKind;
  type?: PlaceholderType;
}

/**
 * The rule of every anonymized column. A "placeholder" column's type is detected from its real values (and its
 * name), the same way the column's "personal data" hint is: the user picks "Numbered placeholder", not its shape.
 */
function columnRules(realRecords: ParsedRecord[], rules: AnonymizationRules): Map<string, ColumnRule> {
  const result = new Map<string, ColumnRule>();
  for (const [key, kind] of Object.entries(rules)) {
    if (kind !== "placeholder") {
      result.set(key, { kind });
      continue;
    }
    const values = realRecords
      .slice(0, TYPE_SAMPLE_SIZE)
      .flatMap((record) => record.fields.filter((f) => f.key === key && !f.parseError).flatMap((f) => f.items ?? [f.value]));
    result.set(key, { kind, type: detectSensitiveColumn(key, values) as PlaceholderType });
  }
  return result;
}

/** The values of a row's anonymized name, username and email columns: they decide the row's fake person. */
function identities(fields: Field[], rules: Map<string, ColumnRule>): IdentityValue[] {
  return fields.flatMap((field) => {
    const rule = rules.get(field.key);
    // A placeholder column counts as the type it holds: "anonyme 3" in the name column goes with anonyme_3@mail.com.
    const kind = rule?.kind === "placeholder" ? rule.type : rule?.kind;
    return kind && IDENTITY_KINDS.has(kind) && !field.parseError && !field.items ? [{ kind, value: field.value }] : [];
  });
}

function anonymizeField(field: Field, rules: Map<string, ColumnRule>, anonymizer: Anonymizer, person: FakePerson | undefined): Field {
  const rule = rules.get(field.key);
  // A Parse Error's value is meaningless, and shown as "Invalid parse" anyway.
  if (!rule || field.parseError) return field;
  const replace = (value: string, rowPerson?: FakePerson) =>
    rule.kind === "placeholder"
      ? anonymizer.placeholder(rule.type, value, rowPerson)
      : anonymizer.anonymize(rule.kind, value, rowPerson);

  if (field.items) {
    // Each item of an array is its own value (several people, say), so not tied to the row's person.
    const items = field.items.map((item) => replace(item));
    return { ...field, items, value: items.join("\n") };
  }
  const fake = (value: string) => replace(value, person);
  return {
    ...field,
    value: fake(field.value),
    ...(field.jsonSplit ? { jsonSplit: { ...field.jsonSplit, before: fake(field.jsonSplit.before), after: fake(field.jsonSplit.after) } } : {}),
  };
}

/**
 * The Records the table shows and exports, from the parsed ones (real values): anonymized columns are replaced
 * first, then Derived Fields are computed — from the fake values, so a column derived from an anonymized one can't
 * bring the real value back — and last, the anonymized Derived Fields get their own replacement.
 *
 * In each row, the anonymized name, username and email columns all come from one fake person (see
 * Anonymizer.personFor), found from the row's real values, its Derived Fields' included.
 *
 * A Field whose value changed keeps its real value in `real`, for the table to show under the fake one. It is never
 * exported; the search matches it. `record.raw` (the line as read) is left as it is: it is never shown nor exported.
 */
export function buildRecords(
  baseRecords: ParsedRecord[],
  specs: DerivedFieldSpec[],
  rules: AnonymizationRules | undefined,
  anonymizer: Anonymizer,
): ParsedRecord[] {
  // What everything would be without anonymization: where the real values come from.
  const realRecords = applyDerivedFields(baseRecords, specs);
  if (!rules || Object.keys(rules).length === 0) return realRecords;

  const byColumn = columnRules(realRecords, rules);
  const people = realRecords.map((record) => anonymizer.personFor(identities(record.fields, byColumn)));
  const anonymizedBase = baseRecords.map((record, i) =>
    record.fields.some((field) => byColumn.has(field.key))
      ? { ...record, fields: record.fields.map((field) => anonymizeField(field, byColumn, anonymizer, people[i])) }
      : record,
  );

  return applyDerivedFields(anonymizedBase, specs).map((record, i) => {
    const realFields = realRecords[i].fields;
    const fields = record.fields.map((field, j) => {
      const done = field.sourceFieldKey === undefined ? field : anonymizeField(field, byColumn, anonymizer, people[i]);
      // Real and anonymized Records have the same Fields in the same order (same specs over the same columns).
      const real = realFields[j]?.key === done.key ? realFields[j] : realFields.find((f) => f.key === done.key);
      return real && !real.parseError && !done.parseError && real.value !== done.value ? { ...done, real: real.value } : done;
    });
    return { ...record, fields };
  });
}
