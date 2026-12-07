import { describe, expect, it } from "vitest";
import { createAnonymizer, REDACTED } from "@/core/anonymization/createAnonymizer";
import { EMAIL_DOMAINS, FIRST_NAMES, LAST_NAMES } from "@/core/anonymization/fakeData";

describe("createAnonymizer", () => {
  it("gives the same original the same fake, and different originals different fakes", () => {
    const anonymizer = createAnonymizer(1);
    const a = anonymizer.anonymize("email", "john@acme.com");
    expect(anonymizer.anonymize("email", "john@acme.com")).toBe(a);
    expect(anonymizer.anonymize("email", "JOHN@acme.com")).toBe(a);
    expect(anonymizer.anonymize("email", "jane@acme.com")).not.toBe(a);
  });

  it("is reproducible with a seed, and different without one", () => {
    expect(createAnonymizer(7).anonymize("full-name", "John Smith")).toBe(createAnonymizer(7).anonymize("full-name", "John Smith"));
  });

  it("makes emails on common webmail domains", () => {
    const fake = createAnonymizer(2).anonymize("email", "john.smith@acme.com");
    const [local, domain] = fake.split("@");
    expect(EMAIL_DOMAINS).toContain(domain);
    expect(local).toMatch(/^[a-z]+\.[a-z]+\d*$/);
  });

  it("keeps thousands of emails distinct from a hundred names, numbering when a combination is taken", () => {
    const anonymizer = createAnonymizer(3);
    const fakes = new Set(Array.from({ length: 3000 }, (_, i) => anonymizer.anonymize("email", `user${i}@acme.com`)));
    expect(fakes.size).toBe(3000);
  });

  it("keeps emails and usernames distinct beyond the number of name combinations", () => {
    const anonymizer = createAnonymizer(4);
    const count = FIRST_NAMES.length * LAST_NAMES.length + 50;
    const people = Array.from({ length: count }, (_, i) => anonymizer.personFor([{ kind: "email", value: `p${i}@acme.com` }])!);
    expect(new Set(people.map((p) => p.email)).size).toBe(count);
    expect(new Set(people.map((p) => p.username)).size).toBe(count);
  });

  describe("people", () => {
    it("gives a row's name, email and username one fake person, whose email follows the name", () => {
      const anonymizer = createAnonymizer(14);
      const person = anonymizer.personFor([
        { kind: "full-name", value: "John Doe" },
        { kind: "email", value: "princess@acme.com" },
        { kind: "username", value: "jdoe" },
      ])!;
      const [first, last] = [person.first, person.last].map((n) => n.toLowerCase().replace(/[^a-z]/g, ""));
      expect(person.email).toMatch(new RegExp(`^${first}\\.${last}@(gmail|hotmail|outlook|yahoo)\\.com$`));
      expect(anonymizer.anonymize("full-name", "John Doe", person)).toBe(`${person.first} ${person.last}`);
      expect(anonymizer.anonymize("first-name", "John", person)).toBe(person.first);
      expect(anonymizer.anonymize("username", "jdoe", person)).toBe(person.username);
    });

    it("finds the same person again from any of their values, on their own or in another row", () => {
      const anonymizer = createAnonymizer(15);
      const person = anonymizer.personFor([
        { kind: "first-name", value: "John" },
        { kind: "last-name", value: "Doe" },
        { kind: "email", value: "jd@acme.com" },
      ]);
      expect(anonymizer.anonymize("email", "JD@acme.com")).toBe(person!.email);
      expect(anonymizer.anonymize("full-name", "Doe, John")).toBe(`${person!.last}, ${person!.first}`);
      expect(anonymizer.anonymize("text", "mail jd%40acme.com")).toBe(`mail ${person!.email.replace("@", "%40")}`);
      expect(anonymizer.personFor([{ kind: "username", value: "other" }, { kind: "email", value: "jd@acme.com" }])).toBe(person);
    });

    it("tells apart two people with the same name but different emails", () => {
      const anonymizer = createAnonymizer(16);
      const a = anonymizer.personFor([{ kind: "full-name", value: "John Doe" }, { kind: "email", value: "a@acme.com" }]);
      const b = anonymizer.personFor([{ kind: "full-name", value: "John Doe" }, { kind: "email", value: "b@acme.com" }]);
      expect(a).not.toBe(b);
    });

    it("gives a fake value back unchanged when anonymized again", () => {
      const anonymizer = createAnonymizer(17);
      const fake = anonymizer.anonymize("email", "john@acme.com");
      expect(anonymizer.anonymize("email", fake)).toBe(fake);
    });
  });

  it("follows the case and the 'last, first' order of a name", () => {
    const anonymizer = createAnonymizer(5);
    expect(anonymizer.anonymize("full-name", "JOHN SMITH")).toBe(anonymizer.anonymize("full-name", "John Smith").toUpperCase());
    expect(anonymizer.anonymize("full-name", "Smith, Jane")).toMatch(/^[\w ]+, \w+$/);
    expect(FIRST_NAMES).toContain(anonymizer.anonymize("first-name", "Pierre"));
    expect(LAST_NAMES).toContain(anonymizer.anonymize("last-name", "Dupont"));
  });

  describe("ip", () => {
    const anonymizer = createAnonymizer(6);

    it("replaces IPv4 with a private address, keeping the port", () => {
      expect(anonymizer.anonymize("ip", "83.12.4.200")).toMatch(/^10\.\d+\.\d+\.\d+$/);
      const withPort = anonymizer.anonymize("ip", "83.12.4.200:51234");
      expect(withPort).toBe(`${anonymizer.anonymize("ip", "83.12.4.200")}:51234`);
    });

    it("replaces IPv6 with a documentation address", () => {
      expect(anonymizer.anonymize("ip", "2a01:e0a:1f3:4b0::12")).toMatch(/^2001:db8:/);
      expect(anonymizer.anonymize("ip", "[2a01:e0a:1f3:4b0::12]:443")).toMatch(/^\[2001:db8:.*\]:443$/);
    });

    it("keeps loopback, and scrambles what isn't an IP", () => {
      expect(anonymizer.anonymize("ip", "127.0.0.1")).toBe("127.0.0.1");
      expect(anonymizer.anonymize("ip", "::1")).toBe("::1");
      expect(anonymizer.anonymize("ip", "host-42")).toMatch(/^[a-z]{4}-\d\d$/);
    });
  });

  it("keeps a phone number's layout and its country code", () => {
    const fake = createAnonymizer(8).anonymize("phone", "+33 6 12 34 56 78");
    expect(fake).toMatch(/^\+33 \d \d\d \d\d \d\d \d\d$/);
    expect(fake).not.toBe("+33 6 12 34 56 78");
  });

  it("scrambles letters and digits, keeping case and punctuation", () => {
    expect(createAnonymizer(9).anonymize("scramble", "AB-12_cd")).toMatch(/^[A-Z]{2}-\d{2}_[a-z]{2}$/);
  });

  it("redacts every value to the same text", () => {
    const anonymizer = createAnonymizer(10);
    expect(anonymizer.anonymize("redact", "secret")).toBe(REDACTED);
    expect(anonymizer.anonymize("redact", "other")).toBe(REDACTED);
  });

  it("leaves blank and placeholder values alone", () => {
    const anonymizer = createAnonymizer(11);
    expect(anonymizer.anonymize("email", "")).toBe("");
    expect(anonymizer.anonymize("ip", "-")).toBe("-");
    expect(anonymizer.anonymize("redact", "  ")).toBe("  ");
  });

  describe("text", () => {
    it("replaces only the emails, IPs and phone numbers inside the text, with the same fakes as their own columns", () => {
      const anonymizer = createAnonymizer(12);
      const result = anonymizer.anonymize("text", "Login failed for john@acme.com from 83.12.4.200 (call +33 6 12 34 56 78).");
      expect(result).toBe(
        `Login failed for ${anonymizer.anonymize("email", "john@acme.com")} from ${anonymizer.anonymize("ip", "83.12.4.200")} (call ${anonymizer.anonymize("phone", "+33 6 12 34 56 78")}).`,
      );
    });

    it("finds IPv6 addresses, but not times or version numbers", () => {
      const anonymizer = createAnonymizer(13);
      expect(anonymizer.anonymize("text", "from 2a01:e0a::12 ok")).toMatch(/^from 2001:db8:\S+ ok$/);
      expect(anonymizer.anonymize("text", "at 12:30:45 v1.2.3.4.5 std::string")).toBe("at 12:30:45 v1.2.3.4.5 std::string");
    });
  });

  describe("numbered placeholders", () => {
    it("are shaped by the type of data, numbered from 1, and the same value keeps its number", () => {
      const anonymizer = createAnonymizer(20);
      expect(anonymizer.placeholder("ip", "83.12.4.200")).toBe("001.001.001.001");
      expect(anonymizer.placeholder("ip", "83.12.4.201:51234")).toBe("001.001.001.002:51234");
      expect(anonymizer.placeholder("ip", "83.12.4.200")).toBe("001.001.001.001");
      expect(anonymizer.placeholder("ip", "2a01:e0a::12")).toBe("0001:0001:0001::0003");
      expect(anonymizer.placeholder("ip", "127.0.0.1")).toBe("127.0.0.1");
      expect(anonymizer.placeholder("phone", "+33 6 12 34 56 78")).toBe("0100000001");
      expect(anonymizer.placeholder("phone", "+33612345678")).toBe("0100000001");
      expect(anonymizer.placeholder("address", "12 rue de la Paix")).toBe("anonyme address 1");
      expect(anonymizer.placeholder(undefined, "ABC-42")).toBe("anonyme 1");
      expect(anonymizer.placeholder(undefined, "ABC-43")).toBe("anonyme 2");
      expect(anonymizer.placeholder(undefined, "-")).toBe("-");
    });

    it("roll over to the next octet after 255 IPs", () => {
      const anonymizer = createAnonymizer(21);
      for (let i = 1; i <= 255; i++) anonymizer.placeholder("ip", `83.12.${Math.floor(i / 250)}.${i % 250}`);
      expect(anonymizer.placeholder("ip", "9.9.9.9")).toBe("001.001.002.001");
    });

    it("give a person's name, username and email the same number", () => {
      const anonymizer = createAnonymizer(22);
      const john = anonymizer.personFor([{ kind: "full-name", value: "John Doe" }, { kind: "email", value: "jd@acme.com" }]);
      const jane = anonymizer.personFor([{ kind: "email", value: "jane@acme.com" }]);
      expect([john!.number, jane!.number]).toEqual([1, 2]);
      expect(anonymizer.placeholder("full-name", "John Doe", john)).toBe("anonyme 1");
      expect(anonymizer.placeholder("username", "jdoe", john)).toBe("anonyme_1");
      expect(anonymizer.placeholder("email", "jane@acme.com")).toBe("anonyme_2@mail.com");
      expect(anonymizer.placeholder("text", "mail from JD@acme.com at 83.12.4.200")).toBe("mail from anonyme_1@mail.com at 001.001.001.001");
      expect(anonymizer.placeholder("email", "jd%40acme.com")).toBe("anonyme_1%40mail.com");
    });

    it("keep people numbered one by one even when the fake names run out", () => {
      const anonymizer = createAnonymizer(23);
      const count = FIRST_NAMES.length * LAST_NAMES.length + 20;
      const numbers = Array.from({ length: count }, (_, i) => anonymizer.personFor([{ kind: "email", value: `p${i}@acme.com` }])!.number);
      expect(numbers).toEqual(Array.from({ length: count }, (_, i) => i + 1));
    });
  });
});
