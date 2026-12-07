/** What can be found, and replaced, inside free text. */
export type SensitiveTextKind = "email" | "ip" | "phone";

const OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";

// "%40" is an "@" encoded in a URL ("?email=john%40acme.com").
export const EMAIL_PATTERN = "[A-Za-z0-9._%+-]+(?:@|%40)(?:[A-Za-z0-9-]+\\.)+[A-Za-z]{2,}";
export const IPV4_PATTERN = `(?:${OCTET}\\.){3}${OCTET}`;
// Only a candidate: it also matches "12:30:45". isIpv6 decides.
const IPV6_CANDIDATE = "(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}";
// Only numbers written with their country code: without the "+" a phone number can't be told from an id or a count.
const PHONE_CANDIDATE = "\\+\\d[\\d\\s().-]{6,18}\\d";

// One pass over the text, so a replacement is never matched again. Around an IPv4: no digit or dot that would make it
// part of a longer version number ("1.2.3.4.5"); a dot ending a sentence is fine.
const SENSITIVE_IN_TEXT = new RegExp(
  [
    `(?<email>${EMAIL_PATTERN})`,
    `(?<![\\w:.])(?<ipv6>${IPV6_CANDIDATE})(?![\\w:])`,
    `(?<![\\w.])(?<ipv4>${IPV4_PATTERN})(?!\\.?\\d)`,
    `(?<![\\w+])(?<phone>${PHONE_CANDIDATE})(?!\\w)`,
  ].join("|"),
  "g",
);

/** A real IPv6 address, not a time: it has "::" or all 8 groups, and the URL parser accepts it. */
export function isIpv6(value: string): boolean {
  if (!value.includes("::") && value.split(":").length !== 8) return false;
  try {
    new URL(`http://[${value}]/`);
    return true;
  } catch {
    return false;
  }
}

export function isIpv4(value: string): boolean {
  return new RegExp(`^${IPV4_PATTERN}$`).test(value);
}

function isPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "").length;
  return digits >= 8 && digits <= 15;
}

/** Replaces every email, IP address and "+"-prefixed phone number found in the text. */
export function replaceSensitiveInText(text: string, replace: (kind: SensitiveTextKind, match: string) => string): string {
  return text.replace(SENSITIVE_IN_TEXT, (match, ...args) => {
    const groups = args[args.length - 1] as Record<string, string | undefined>;
    if (groups.email) return replace("email", match);
    if (groups.ipv4) return replace("ip", match);
    if (groups.ipv6) return isIpv6(match) ? replace("ip", match) : match;
    return isPhone(match) ? replace("phone", match) : match;
  });
}

/** Whether the text holds anything replaceSensitiveInText would replace. */
export function hasSensitiveInText(text: string): boolean {
  let found = false;
  replaceSensitiveInText(text, (_kind, match) => {
    found = true;
    return match;
  });
  return found;
}
