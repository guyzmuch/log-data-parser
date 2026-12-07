import { describe, expect, it } from "vitest";
import { detectSensitiveColumn } from "@/core/anonymization/detectSensitiveColumn";

describe("detectSensitiveColumn", () => {
  it("detects emails and IPs from the values, whatever the column is called", () => {
    expect(detectSensitiveColumn("contact", ["a@b.com", "c@d.org", ""])).toBe("email");
    expect(detectSensitiveColumn("client", ["83.12.4.200", "10.0.0.1:443", "-", "2a01:e0a::12"])).toBe("ip");
  });

  it("detects names, usernames, phones and addresses from the column name", () => {
    expect(detectSensitiveColumn("first_name", ["Pierre"])).toBe("first-name");
    expect(detectSensitiveColumn("Surname", ["Dupont"])).toBe("last-name");
    expect(detectSensitiveColumn("payload.user.lastName", ["Dupont"])).toBe("last-name");
    expect(detectSensitiveColumn("username", ["jdoe"])).toBe("username");
    expect(detectSensitiveColumn("user", ["John Smith", "Jane Doe"])).toBe("full-name");
    expect(detectSensitiveColumn("phone", ["06 12 34 56 78"])).toBe("phone");
    expect(detectSensitiveColumn("shipping_address", ["12 rue de la Paix, Paris"])).toBe("address");
  });

  it("only takes a 'name' column for person names when the values look like them", () => {
    expect(detectSensitiveColumn("name", ["John Smith", "Marie Curie"])).toBe("full-name");
    expect(detectSensitiveColumn("name", ["checkout-service", "auth-service"])).toBeUndefined();
    expect(detectSensitiveColumn("customer_name", ["GET /api/v1"])).toBeUndefined();
  });

  it("flags free text with emails or IPs inside", () => {
    expect(detectSensitiveColumn("message", ["started", "login failed for john@acme.com", "ok"])).toBe("text");
    expect(detectSensitiveColumn("message", ["started", "took 12:30:45", "ok"])).toBeUndefined();
  });

  it("says nothing about empty or ordinary columns", () => {
    expect(detectSensitiveColumn("email", ["", "-"])).toBeUndefined();
    expect(detectSensitiveColumn("status", ["200", "404"])).toBeUndefined();
  });
});
