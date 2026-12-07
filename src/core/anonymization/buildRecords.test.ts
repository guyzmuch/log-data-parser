import { describe, expect, it } from "vitest";
import { buildRecords } from "@/core/anonymization/buildRecords";
import { createAnonymizer } from "@/core/anonymization/createAnonymizer";
import type { ParsedRecord } from "@/core/dataset/types";

function record(index: number, email: string, url: string): ParsedRecord {
  return { index, raw: `${email} ${url}`, fields: [{ key: "email", value: email }, { key: "url", value: url }] };
}

describe("buildRecords", () => {
  it("derives as usual when nothing is anonymized", () => {
    const records = [record(0, "a@b.com", "http://83.12.4.200/x")];
    const [result] = buildRecords(records, [{ kind: "url-part", sourceFieldKey: "url", part: "hostname" }], {}, createAnonymizer(1));
    expect(result.fields.map((f) => f.value)).toEqual(["a@b.com", "http://83.12.4.200/x", "83.12.4.200"]);
  });

  it("replaces anonymized columns, the same value the same way in every row", () => {
    const records = [record(0, "a@b.com", ""), record(1, "a@b.com", ""), record(2, "c@d.com", "")];
    const result = buildRecords(records, [], { email: "email" }, createAnonymizer(2));
    const emails = result.map((r) => r.fields[0].value);
    expect(emails[0]).not.toBe("a@b.com");
    expect(emails[1]).toBe(emails[0]);
    expect(emails[2]).not.toBe(emails[0]);
  });

  it("derives from the fake values, so a derived column can't show the real one", () => {
    const records = [record(0, "", "http://83.12.4.200/x")];
    const [result] = buildRecords(
      records,
      [{ kind: "url-part", sourceFieldKey: "url", part: "hostname" }],
      { url: "text" },
      createAnonymizer(3),
    );
    const hostname = result.fields.find((f) => f.key === "url (hostname)")!.value;
    expect(hostname).toMatch(/^10\./);
    expect(result.fields.find((f) => f.key === "url")!.value).toBe(`http://${hostname}/x`);
  });

  it("anonymizes a Derived Field by its own key", () => {
    const records: ParsedRecord[] = [{ index: 0, raw: "", fields: [{ key: "payload", value: '{"mail":"a@b.com"}' }] }];
    const [result] = buildRecords(
      records,
      [{ kind: "json-key", sourceFieldKey: "payload", jsonKey: "mail" }],
      { "payload.mail": "email" },
      createAnonymizer(4),
    );
    expect(result.fields.find((f) => f.key === "payload.mail")!.value).toMatch(/@(gmail|hotmail|outlook|yahoo)\.com$/);
  });

  it("gives the name and email columns of a row the same fake person, a Derived Field's included", () => {
    const records: ParsedRecord[] = [
      { index: 0, raw: "", fields: [{ key: "name", value: "John Doe" }, { key: "payload", value: '{"mail":"princess@acme.com"}' }] },
    ];
    const [result] = buildRecords(
      records,
      [{ kind: "json-key", sourceFieldKey: "payload", jsonKey: "mail" }],
      { name: "full-name", "payload.mail": "email" },
      createAnonymizer(6),
    );
    const [first, last] = result.fields[0].value.toLowerCase().split(" ");
    expect(result.fields.find((f) => f.key === "payload.mail")!.value).toMatch(new RegExp(`^${first}\\.${last}@`));
  });

  it("keeps the real value of every cell that changed, Derived Fields of anonymized columns included", () => {
    const records = [record(0, "a@b.com", "http://83.12.4.200/x")];
    const [result] = buildRecords(
      records,
      [{ kind: "url-part", sourceFieldKey: "url", part: "pathname" }, { kind: "url-part", sourceFieldKey: "url", part: "hostname" }],
      { email: "email", url: "text" },
      createAnonymizer(7),
    );
    const real = Object.fromEntries(result.fields.map((f) => [f.key, f.real]));
    expect(real).toEqual({ email: "a@b.com", url: "http://83.12.4.200/x", "url (pathname)": undefined, "url (hostname)": "83.12.4.200" });
  });

  it("anonymizes each item of an array column, and leaves Parse Errors alone", () => {
    const records: ParsedRecord[] = [
      {
        index: 0,
        raw: "",
        fields: [
          { key: "ips", value: "1.2.3.4\n5.6.7.8", items: ["1.2.3.4", "5.6.7.8"] },
          { key: "bad", value: "x", parseError: true },
        ],
      },
    ];
    const [result] = buildRecords(records, [], { ips: "ip", bad: "redact" }, createAnonymizer(5));
    const [ips, bad] = result.fields;
    expect(ips.items).toHaveLength(2);
    expect(ips.items!.every((ip) => ip.startsWith("10."))).toBe(true);
    expect(ips.value).toBe(ips.items!.join("\n"));
    expect(bad).toEqual({ key: "bad", value: "x", parseError: true });
  });

  it("gives a placeholder column the shape of the type detected in it, numbered per value, a row's people matching", () => {
    const rows = [
      ["John Doe", "jd@acme.com", "83.12.4.200", "ok"],
      ["Jane Roe", "jane@acme.com", "83.12.4.201", "mail to jd@acme.com"],
      ["John Doe", "jd@acme.com", "83.12.4.200", "ABC-1"],
    ];
    const records: ParsedRecord[] = rows.map((values, index) => ({
      index,
      raw: "",
      fields: ["full_name", "email", "client_ip", "message"].map((key, i) => ({ key, value: values[i] })),
    }));
    const rules = { full_name: "placeholder", email: "placeholder", client_ip: "placeholder", message: "placeholder" } as const;
    const result = buildRecords(records, [], rules, createAnonymizer(8));

    expect(result.map((r) => r.fields.map((f) => f.value))).toEqual([
      ["anonyme 1", "anonyme_1@mail.com", "001.001.001.001", "ok"],
      ["anonyme 2", "anonyme_2@mail.com", "001.001.001.002", "mail to anonyme_1@mail.com"],
      ["anonyme 1", "anonyme_1@mail.com", "001.001.001.001", "ABC-1"],
    ]);
    expect(result[1].fields.map((f) => f.real)).toEqual(["Jane Roe", "jane@acme.com", "83.12.4.201", "mail to jd@acme.com"]);
  });

  it("numbers a column of no known type as plain placeholders", () => {
    const records: ParsedRecord[] = ["X-1", "X-2", "X-1"].map((value, index) => ({ index, raw: "", fields: [{ key: "ref", value }] }));
    const result = buildRecords(records, [], { ref: "placeholder" }, createAnonymizer(9));
    expect(result.map((r) => r.fields[0].value)).toEqual(["anonyme 1", "anonyme 2", "anonyme 1"]);
  });
});
