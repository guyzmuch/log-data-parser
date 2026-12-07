/**
 * How a column's values are replaced by fake ones (see Anonymization in CONTEXT.md). Every kind but "redact" keeps
 * the same original value mapped to the same fake value, so rows can still be compared and grouped.
 */
export type AnonymizationKind =
  | "email"
  | "ip"
  | "full-name"
  | "first-name"
  | "last-name"
  | "username"
  | "phone"
  | "address"
  /** Letters become random letters, digits random digits, the rest stays: for ids and anything else. */
  | "scramble"
  /** Every value becomes the same "[redacted]" text. */
  | "redact"
  /** Free text: only the emails, IP addresses and phone numbers found inside it are replaced. */
  | "text"
  /**
   * A numbered placeholder ("anonyme 1", "anonyme_1@mail.com", "001.001.001.001"…), shaped by the type of data the
   * column is detected to hold.
   */
  | "placeholder";

export const ANONYMIZATION_KINDS: readonly AnonymizationKind[] = [
  "email",
  "ip",
  "full-name",
  "first-name",
  "last-name",
  "username",
  "phone",
  "address",
  "text",
  "placeholder",
  "scramble",
  "redact",
];

export const ANONYMIZATION_LABELS: Record<AnonymizationKind, string> = {
  email: "Email",
  ip: "IP address",
  "full-name": "Full name",
  "first-name": "First name",
  "last-name": "Last name",
  username: "Username",
  phone: "Phone number",
  address: "Postal address",
  text: "Emails & IPs in text",
  placeholder: "Numbered placeholder",
  scramble: "Scramble characters",
  redact: "Redact",
};

/** Anonymized columns by Field key (base or derived). A column without an entry keeps its real values. */
export type AnonymizationRules = Record<string, AnonymizationKind>;

export function isAnonymizationKind(value: unknown): value is AnonymizationKind {
  return typeof value === "string" && (ANONYMIZATION_KINDS as readonly string[]).includes(value);
}
