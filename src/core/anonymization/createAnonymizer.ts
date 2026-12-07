import {
  CITIES,
  EMAIL_DOMAINS,
  FIRST_NAMES,
  LAST_NAMES,
  STREET_NAMES,
  STREET_TYPES,
} from "@/core/anonymization/fakeData";
import { isIpv4, isIpv6, replaceSensitiveInText } from "@/core/anonymization/sensitiveText";
import type { AnonymizationKind } from "@/core/anonymization/types";

export const REDACTED = "[redacted]";

/** The kinds that describe a person: in one row, they all come from the same fake person. */
export const IDENTITY_KINDS: ReadonlySet<AnonymizationKind> = new Set([
  "email",
  "username",
  "full-name",
  "first-name",
  "last-name",
]);

/** A made-up person: their name, email and username go together ("Emma Martin", emma.martin@gmail.com, emartin). */
export interface FakePerson {
  first: string;
  last: string;
  email: string;
  username: string;
  /** 1 for the first person made, 2 for the next…: their number in numbered placeholders ("anonyme 3"). */
  number: number;
}

/**
 * The type of data a "placeholder" column holds, as detected (see detectSensitiveColumn): it decides what its
 * numbered placeholder looks like. Undefined for a column that isn't of any known type.
 */
export type PlaceholderType = Exclude<AnonymizationKind, "placeholder" | "scramble" | "redact"> | undefined;

export interface IdentityValue {
  kind: AnonymizationKind;
  value: string;
}

/**
 * Turns real values into fake ones. It remembers what it gave: the same original value (ignoring case for emails,
 * names and IPs) always gets the same fake one, and two different values never share one while the lists last. So
 * a user, an IP or an email can still be followed across rows — and across files, the anonymizer living for the
 * whole session. Fakes are picked at random (seeded), so they say nothing about the original or its order.
 *
 * Names, usernames and emails are not replaced one by one but through a fake *person*: the identity values of a row
 * (see personFor) all lead to the same one, so a row's fake name, email and username match each other.
 */
export interface Anonymizer {
  /** The fake value for `value`. Identity kinds use `person` when given (the row's), else the person of `value` alone. */
  anonymize: (kind: AnonymizationKind, value: string, person?: FakePerson) => string;
  /**
   * The fake person behind a row's identity values (its name, username, email…), or undefined when it has none. The
   * person already given to one of them is reused — the email first, being the most telling, then the username,
   * the name — and the others are tied to that person from then on.
   */
  personFor: (identities: IdentityValue[]) => FakePerson | undefined;
  /**
   * The numbered placeholder for `value` ("anonyme 3", "anonyme_3@mail.com", "001.001.001.003"…), shaped by the
   * column's type. The same value always gets the same number; a new value the next one. Names, usernames and
   * emails use their person's number (`person`, the row's, when given), so they match within a row.
   */
  placeholder: (type: PlaceholderType, value: string, person?: FakePerson) => string;
}

/** Small fast seeded PRNG (mulberry32): the same seed gives the same fakes, which tests rely on. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lowercase letters only: "De Vries" -> "devries", for emails and usernames. */
function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z]/g, "");
}

/** An all-caps (or all-lowercase) original gets an all-caps (or all-lowercase) fake. */
function matchCase(original: string, fake: string): string {
  const letters = original.replace(/[^\p{L}]/gu, "");
  if (letters.length < 2) return fake;
  if (letters === letters.toUpperCase()) return fake.toUpperCase();
  if (letters === letters.toLowerCase()) return fake.toLowerCase();
  return fake;
}

/** Whether a value holds any data: blank, "-" and the like don't. */
function hasData(value: string): boolean {
  return /[\p{L}\p{N}]/u.test(value);
}

const lower = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
/** "John@Acme.com" and "john%40acme.com" (in a URL) are the same email. */
const emailKey = (value: string) => lower(value).replace("%40", "@");
/** "Smith, John" and "John Smith" are the same name. */
function nameKey(value: string): string {
  const comma = value.indexOf(",");
  return lower(comma === -1 ? value : `${value.slice(comma + 1)} ${value.slice(0, comma)}`);
}

/**
 * The keys a row's identity values are known by, most telling first. A first and a last name in the same row
 * together are a full name.
 */
function identityKeys(identities: IdentityValue[]): string[] {
  const of = (kind: AnonymizationKind) => identities.filter((id) => id.kind === kind && hasData(id.value)).map((id) => id.value);
  const firsts = of("first-name");
  const lasts = of("last-name");
  const pairs = firsts.length > 0 && lasts.length > 0 ? [`name:${lower(`${firsts[0]} ${lasts[0]}`)}`] : [];
  return [
    ...of("email").map((v) => `email:${emailKey(v)}`),
    ...of("username").map((v) => `username:${lower(v)}`),
    ...of("full-name").map((v) => `name:${nameKey(v)}`),
    ...pairs,
    ...(pairs.length === 0 ? [...firsts.map((v) => `first:${lower(v)}`), ...lasts.map((v) => `last:${lower(v)}`)] : []),
  ];
}

const KEEP_AS_IS_IPS = new Set(["127.0.0.1", "0.0.0.0", "::1", "::"]);

/** How many random tries before a numbered fake ("emma.martin2@…") is used instead. */
const MAX_TRIES = 25;

export function createAnonymizer(seed: number = Math.floor(Math.random() * 2 ** 32)): Anonymizer {
  const random = seededRandom(seed);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const int = (below: number) => Math.floor(random() * below);

  /** Per mapping: original (normalised) -> fake, and the fakes handed out. */
  const mappings = new Map<string, { fakes: Map<string, string>; used: Set<string> }>();

  /**
   * The fake for `key`, made with `generate` the first time. A fake already handed out is tried again; once the
   * tries run out the fake is simply shared (there are 16 million IPs, but only so many streets).
   */
  function remember(mapping: string, key: string, generate: () => string): string {
    let state = mappings.get(mapping);
    if (!state) {
      state = { fakes: new Map(), used: new Set() };
      mappings.set(mapping, state);
    }
    const known = state.fakes.get(key);
    if (known !== undefined) return known;

    let fake = generate();
    for (let i = 1; i < MAX_TRIES && state.used.has(fake); i++) fake = generate();
    state.used.add(fake);
    state.fakes.set(key, fake);
    return fake;
  }

  /** Identity key ("email:…", "name:…") -> its fake person. */
  const people = new Map<string, FakePerson>();
  const usedNames = new Set<string>();
  const usedEmails = new Set<string>();
  const usedUsernames = new Set<string>();

  /** The first of `candidate(1)`, `candidate(2)`… not in `used`. */
  function unique(used: Set<string>, candidate: (n: number) => string): string {
    let n = 1;
    while (used.has(candidate(n))) n++;
    used.add(candidate(n));
    return candidate(n);
  }

  let personCount = 0;

  function newPerson(): FakePerson {
    let first = pick(FIRST_NAMES);
    let last = pick(LAST_NAMES);
    // 10,000 name pairs: once they're nearly all taken a name is shared, the email and username stay unique.
    for (let i = 1; i < MAX_TRIES && usedNames.has(`${first} ${last}`); i++) {
      first = pick(FIRST_NAMES);
      last = pick(LAST_NAMES);
    }
    usedNames.add(`${first} ${last}`);

    const [f, l] = [slug(first), slug(last)];
    const domain = pick(EMAIL_DOMAINS);
    const handle = pick([`${f}.${l}`, `${f[0]}${l}`, `${f}${l[0]}`, `${f}_${l}`]);
    const person: FakePerson = {
      first,
      last,
      email: unique(usedEmails, (n) => `${f}.${l}${n > 1 ? n : ""}@${domain}`),
      username: unique(usedUsernames, (n) => `${handle}${n > 1 ? n : ""}`),
      number: ++personCount,
    };
    // A fake leads back to its own person, so anonymizing a value twice changes nothing.
    for (const key of [`email:${person.email}`, `username:${person.username}`, `name:${lower(`${first} ${last}`)}`]) {
      if (!people.has(key)) people.set(key, person);
    }
    return person;
  }

  /** The real emails and usernames each person was found with: a row with another one is someone else. */
  const accounts = new Map<FakePerson, Set<string>>();

  /** Whether `person` can be the one behind these keys: none of their emails or usernames is another of theirs. */
  function fits(person: FakePerson, keys: string[]): boolean {
    const known = accounts.get(person);
    if (!known) return true;
    return ["email:", "username:"].every((prefix) => {
      const mine = [...known].filter((key) => key.startsWith(prefix));
      const theirs = keys.filter((key) => key.startsWith(prefix));
      // Their own fakes are theirs too (anonymizing a fake value again).
      const own = (key: string) => known.has(key) || key === `email:${person.email}` || key === `username:${person.username}`;
      return mine.length === 0 || theirs.length === 0 || theirs.some(own);
    });
  }

  function personFor(identities: IdentityValue[]): FakePerson | undefined {
    const keys = identityKeys(identities);
    if (keys.length === 0) return undefined;
    // The same name with another email is two people: a person is reused only when the row doesn't contradict them.
    const person =
      keys.map((key) => people.get(key)).find((known): known is FakePerson => known !== undefined && fits(known, keys)) ??
      newPerson();
    // Keys already tied to someone else stay so.
    for (const key of keys) if (!people.has(key)) people.set(key, person);
    const known = accounts.get(person) ?? new Set<string>();
    for (const key of keys) if (/^(email|username):/.test(key)) known.add(key);
    accounts.set(person, known);
    return person;
  }

  function identity(kind: AnonymizationKind, value: string, person: FakePerson): string {
    switch (kind) {
      case "email":
        return value.includes("%40") ? person.email.replace("@", "%40") : person.email;
      case "username":
        return person.username;
      case "first-name":
        return matchCase(value, person.first);
      case "last-name":
        return matchCase(value, person.last);
      default:
        // "Smith, John" keeps its "last, first" order.
        return matchCase(value, value.includes(",") ? `${person.last}, ${person.first}` : `${person.first} ${person.last}`);
    }
  }

  function ipv4(address: string): string {
    return remember("ipv4", address, () => `10.${int(256)}.${int(256)}.${1 + int(254)}`);
  }

  function ipv6(address: string): string {
    const hex = () => (1 + int(0xffff)).toString(16);
    return remember("ipv6", address.toLowerCase(), () => `2001:db8:${hex()}:${hex()}::${hex()}`);
  }

  /** An IP address, with its port kept ("1.2.3.4:8080", "[::2]:443"). Loopback stays; what isn't an IP is scrambled. */
  function ip(value: string): string {
    const trimmed = value.trim();
    const v4 = /^(.+?)(:\d{1,5})?$/.exec(trimmed);
    if (v4 && isIpv4(v4[1])) return KEEP_AS_IS_IPS.has(v4[1]) ? value : ipv4(v4[1]) + (v4[2] ?? "");
    const bracketed = /^\[(.+)\](:\d{1,5})?$/.exec(trimmed);
    if (bracketed && isIpv6(bracketed[1])) {
      return KEEP_AS_IS_IPS.has(bracketed[1]) ? value : `[${ipv6(bracketed[1])}]${bracketed[2] ?? ""}`;
    }
    if (isIpv6(trimmed)) return KEEP_AS_IS_IPS.has(trimmed) ? value : ipv6(trimmed);
    return scramble(value);
  }

  /** Same layout as the original (spaces, dashes, "+"), new digits. The first digit (two after a "+") is kept. */
  function phone(value: string): string {
    const kept = value.trim().startsWith("+") ? 2 : 1;
    return remember("phone", value.replace(/\D/g, ""), () => {
      let digit = 0;
      return value.replace(/\d/g, (d) => (digit++ < kept ? d : String(int(10))));
    });
  }

  function address(value: string): string {
    return remember("address", lower(value), () => `${1 + int(199)} ${pick(STREET_NAMES)} ${pick(STREET_TYPES)}, ${pick(CITIES)}`);
  }

  /** Each letter becomes a random letter of the same case, each digit a random digit; the rest stays. */
  function scramble(value: string): string {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    return remember("scramble", value, () =>
      value.replace(/[a-zA-Z0-9]/g, (c) => {
        if (c >= "0" && c <= "9") return String(int(10));
        const letter = letters[int(26)];
        return c === c.toUpperCase() ? letter.toUpperCase() : letter;
      }),
    );
  }

  function anonymize(kind: AnonymizationKind, value: string, person?: FakePerson): string {
    // Blank, "-" and the like carry no data: kept, so "no value" still reads as no value.
    if (!hasData(value)) return value;
    if (IDENTITY_KINDS.has(kind)) return identity(kind, value, person ?? personFor([{ kind, value }])!);

    switch (kind) {
      case "ip":
        return ip(value);
      case "phone":
        return phone(value);
      case "address":
        return address(value);
      case "scramble":
        return scramble(value);
      case "redact":
        return REDACTED;
      case "placeholder":
        // Without its column's type (see buildRecords, which detects it), a plain numbered placeholder.
        return placeholder(undefined, value);
      default:
        // "text": an email found inside gets the same fake as in an email column — its person's.
        return replaceSensitiveInText(value, (found, match) =>
          found === "email" ? anonymize("email", match) : found === "ip" ? ip(match) : phone(match),
        );
    }
  }

  /** Per type of placeholder: normalised value -> its number, counting from 1. */
  const numbers = new Map<string, Map<string, number>>();

  function numberFor(type: string, key: string): number {
    let known = numbers.get(type);
    if (!known) numbers.set(type, (known = new Map()));
    let n = known.get(key);
    if (n === undefined) known.set(key, (n = known.size + 1));
    return n;
  }

  const pad = (n: number, width: number) => String(n).padStart(width, "0");

  /** "001.001.001.001", "001.001.001.002"… (port kept); an IPv6 gets "0001:0001:0001::0001". Loopback stays. */
  function placeholderIp(value: string): string {
    const trimmed = value.trim();
    const v4 = /^(.+?)(:\d{1,5})?$/.exec(trimmed);
    const bracketed = /^\[(.+)\](:\d{1,5})?$/.exec(trimmed);
    const [address, port, v6] =
      v4 && isIpv4(v4[1])
        ? [v4[1], v4[2] ?? "", false]
        : bracketed && isIpv6(bracketed[1])
          ? [bracketed[1], bracketed[2] ?? "", true]
          : isIpv6(trimmed)
            ? [trimmed, "", true]
            : [undefined, "", false];
    if (address === undefined) return `anonyme ${numberFor("text", value)}`;
    if (KEEP_AS_IS_IPS.has(address)) return value;

    const n = numberFor("ip", address.toLowerCase());
    if (!v6) return `001.001.${pad(1 + Math.floor((n - 1) / 255), 3)}.${pad(1 + ((n - 1) % 255), 3)}${port}`;
    const ipv6Placeholder = `0001:0001:0001::${n.toString(16).padStart(4, "0")}`;
    return bracketed ? `[${ipv6Placeholder}]${port}` : ipv6Placeholder;
  }

  function placeholder(type: PlaceholderType, value: string, person?: FakePerson): string {
    if (!hasData(value)) return value;
    if (type && IDENTITY_KINDS.has(type)) {
      const n = (person ?? personFor([{ kind: type, value }])!).number;
      if (type === "email") return value.includes("%40") ? `anonyme_${n}%40mail.com` : `anonyme_${n}@mail.com`;
      return type === "username" ? `anonyme_${n}` : `anonyme ${n}`;
    }
    switch (type) {
      case "ip":
        return placeholderIp(value);
      case "phone":
        return `01${pad(numberFor("phone", value.replace(/\D/g, "")), 8)}`;
      case "address":
        return `anonyme address ${numberFor("address", lower(value))}`;
      case "text":
        // Only what's found inside is replaced, by its own placeholder.
        return replaceSensitiveInText(value, (found, match) => placeholder(found, match));
      default:
        return `anonyme ${numberFor("text", value)}`;
    }
  }

  return { anonymize, personFor, placeholder };
}
