import { EMAIL_PATTERN, hasSensitiveInText, isIpv4, isIpv6 } from "@/core/anonymization/sensitiveText";
import type { AnonymizationKind } from "@/core/anonymization/types";

const THRESHOLD = 0.5;

const WHOLE_EMAIL = new RegExp(`^${EMAIL_PATTERN}$`);

function isIpValue(value: string): boolean {
  const match = /^\[?([^\]]+?)\]?(:\d{1,5})?$/.exec(value);
  return match !== null && (isIpv4(match[1]) || isIpv6(match[1]) || isIpv6(value));
}

/** One to four words of letters ("Jean-Luc O'Neil", "Smith, John"): what a person's name looks like. */
const PERSON_NAME = /^[\p{Lu}\p{Ll}][\p{L}'’.-]*(?:,? [\p{Lu}\p{Ll}][\p{L}'’.-]*){0,3}$/u;

/**
 * The last part of a column's name, normalised: "payload.user.First_Name" -> "first_name". JSON columns are named
 * by their path, and it's the key that tells what the value is.
 */
function lastSegment(key: string): string {
  const parts = key.toLowerCase().replace(/\[\]/g, "").split(".");
  return parts[parts.length - 1].replace(/[\s-]+/g, "_");
}

type NameRule = { kind: AnonymizationKind; name: RegExp; values?: (value: string) => boolean };

/**
 * Column names that tell what the values are. The values must agree where the name alone is ambiguous: a "name"
 * column holds person names only if its values look like them (not "GET /api", not a service name).
 */
const NAME_RULES: NameRule[] = [
  { kind: "phone", name: /phone|mobile|msisdn|^tel$|^telephone$|^cell$|^fax$/, values: (v) => v.replace(/\D/g, "").length >= 6 },
  { kind: "first-name", name: /^(first|given|fore)_?name$|^f_?name$|^pr[eé]nom$/ },
  { kind: "last-name", name: /^(last|family|sur)_?name$|^l_?name$|^nom$/ },
  {
    kind: "full-name",
    name: /^(full|display|real|customer|client|person|contact|user|employee|patient|holder|owner)_?name$|^name$|^nom_?complet$/,
    // A bare "name" (or "user_name") is often a login or a thing's name: a person's name has two words or more.
    values: (v) => PERSON_NAME.test(v) && v.includes(" "),
  },
  {
    kind: "username",
    name: /^(user|username|user_name|login|account|uid|user_id|userid|owner|author|created_by|updated_by|modified_by|principal|actor|sam_?account_?name)$/,
  },
  { kind: "address", name: /^((street|postal|mailing|home|billing|shipping|delivery)_?)?addr(ess)?(_?line_?\d)?$|^street$/ },
];

/**
 * Which anonymization a column probably needs, from a sample of its values and its name — or undefined when it
 * doesn't look like personal data. Values come first (a "client" column full of IPs is an IP column), then the
 * name, and last free text that has emails, IPs or phone numbers inside. A suggestion only: the user confirms it.
 */
export function detectSensitiveColumn(key: string, sampleValues: string[]): AnonymizationKind | undefined {
  // "-" and the like are no data, as for the anonymizer.
  const values = sampleValues.map((v) => v.trim()).filter((v) => /[\p{L}\p{N}]/u.test(v));
  if (values.length === 0) return undefined;
  const share = (test: (value: string) => boolean) => values.filter(test).length / values.length;

  if (share((v) => WHOLE_EMAIL.test(v)) >= THRESHOLD) return "email";
  if (share(isIpValue) >= THRESHOLD) return "ip";

  const name = lastSegment(key);
  for (const rule of NAME_RULES) {
    if (!rule.name.test(name) || (rule.values && share(rule.values) < THRESHOLD)) continue;
    // A "user" or "owner" column holding "John Smith"s is a name column: its fake should be a name too.
    if (rule.kind === "username" && share((v) => PERSON_NAME.test(v) && v.includes(" ")) >= THRESHOLD) return "full-name";
    return rule.kind;
  }

  // Emails or IPs in the middle of messages: even a few rows are worth flagging.
  if (values.some(hasSensitiveInText)) return "text";
  return undefined;
}
