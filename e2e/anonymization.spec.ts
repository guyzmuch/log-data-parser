import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  chooseProfile,
  exportCsvLines,
  headerCell,
  norm,
  openMenu,
  openWizard,
  pasteDataset,
  pasteWithProfile,
  setCheckbox,
  uploadSample,
} from "./helpers";

const DATA = [
  "user,email,ip,method,status,message",
  "John Smith,john@acme.com,83.12.4.200,POST,401,login failed for john@acme.com",
  "Jane Doe,jane@acme.com,83.12.4.201:51234,GET,200,ok",
  "John Smith,john@acme.com,83.12.4.200,GET,200,logout",
].join("\n");

const REAL = ["John Smith", "Jane Doe", "john@acme.com", "jane@acme.com", "83.12.4.200", "83.12.4.201"];
const WEBMAIL = /@(gmail|hotmail|outlook|yahoo)\.com$/;

/** Rows of cells, as [shown value, real value under it (or "")]. */
async function readCells(rows: Locator): Promise<[string, string][][]> {
  return rows.evaluateAll((trs) =>
    trs.map((tr) =>
      [...tr.querySelectorAll('td:not([aria-hidden="true"]):not([data-comment])')].slice(1).map((td) => {
        const real = td.querySelector("[data-real-value]");
        const copy = td.cloneNode(true) as HTMLElement;
        copy.querySelectorAll("[data-real-value]").forEach((node) => node.remove());
        return [copy.textContent ?? "", real?.textContent ?? ""] as [string, string];
      }),
    ),
  ).then((rows) => rows.map((row) => row.map(([value, real]) => [norm(value), norm(real)] as [string, string])));
}

const tableCells = (page: Page) => readCells(page.locator("main table tbody tr:not([data-spacer]):not([data-extra])"));
const previewCells = (page: Page) => readCells(page.getByRole("dialog").locator("table tbody tr"));
const shown = (cells: [string, string][][]) => cells.map((row) => row.map(([value]) => value));

function expectNoRealValue(text: string) {
  for (const real of REAL) expect(text).not.toContain(real);
}

/** The first and last name of a fake "First Last", as they appear in its email. */
function emailOf(name: string): RegExp {
  const [first, last] = name.toLowerCase().replace(/[^a-z ]/g, "").split(" ");
  return new RegExp(`^${first}\\.${last}\\d*@`);
}

test.describe("in the wizard", () => {
  test("detected columns are tagged and listed first, but nothing is anonymized until ticked", async ({ page }) => {
    await page.goto("/");
    await uploadSample(page, "customer-access-log.log");
    await openWizard(page);
    await page.getByRole("dialog").getByRole("button", { name: "Pipe", exact: true }).click();
    await setCheckbox(page, "First row is a header", true);

    const dialog = page.getByRole("dialog");
    const anonymizeBoxes = dialog.getByRole("checkbox", { name: /^Anonymize / });
    const names = await anonymizeBoxes.evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
    expect(names.slice(0, 7)).toEqual(
      ["client_ip", "url", "username", "full_name", "email", "phone", "message"].map((key) => `Anonymize ${key}`),
    );
    for (const box of await anonymizeBoxes.all()) await expect(box).not.toBeChecked();
    expect(shown(await previewCells(page)).flat().join(" ")).toContain("@");
    expect((await previewCells(page)).flat().every(([, real]) => real === "")).toBe(true);
  });

  test("a ticked column shows fake values with the real one under them, a row's name and email matching", async ({ page }) => {
    await page.goto("/");
    await pasteDataset(page, DATA);
    await openWizard(page);
    await setCheckbox(page, "First row is a header", true);
    await setCheckbox(page, "Anonymize user", true);
    await setCheckbox(page, "Anonymize email", true);

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("combobox", { name: "How to anonymize user" })).toHaveText(/Full name/);
    const rows = await previewCells(page);
    const [[name, realName], [email, realEmail]] = rows[0];
    expect(realName).toBe("└ real: John Smith");
    expect(realEmail).toBe("└ real: john@acme.com");
    expect(email).toMatch(emailOf(name));
    expect(email).toMatch(WEBMAIL);
    // The same person in another row, and the unticked columns untouched.
    expect(rows[2][0][0]).toBe(name);
    expect(rows[0][2]).toEqual(["83.12.4.200", ""]);
  });

  test("columns detected as JSON are listed first", async ({ page }) => {
    await page.goto("/");
    await uploadSample(page, "json-cell-pipe.log");
    await openWizard(page);
    await page.getByRole("dialog").getByRole("button", { name: "Pipe", exact: true }).click();
    await setCheckbox(page, "First row is a header", true);

    const names = await page
      .getByRole("dialog")
      .getByRole("checkbox", { name: /may contain JSON$/ })
      .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
    expect(names[0]).toBe("payload may contain JSON");
  });
});

test.describe("in the table", () => {
  test("the built-in profile anonymizes its sample: fakes in the table and the export, the real values only on screen", async ({
    page,
  }) => {
    await page.goto("/");
    await uploadSample(page, "customer-access-log.log");
    await chooseProfile(page, "Customer access log — anonymized (built-in)");

    const rows = await tableCells(page);
    // timestamp, client_ip, method, url, status, duration_ms, username, full_name, email, phone, message
    const [, ip, method, , , , username, name, email] = rows[1];
    expect(ip[0]).toMatch(/^10\.\d+\.\d+\.\d+$/);
    expect(ip[1]).toBe("└ real: 91.168.22.7");
    expect(method).toEqual(["POST", ""]);
    expect(name[1]).toBe("└ real: Matilda Grinch");
    expect(email[0]).toMatch(emailOf(name[0]));
    expect(username[1]).toBe("└ real: princess");
    expect(rows[1][rows[1].length - 1][0]).toBe(`login failed for ${email[0]} from ${ip[0]}`);

    const csv = (await exportCsvLines(page)).join("\n");
    for (const real of ["Matilda Grinch", "princess", "91.168.22.7", "k.benali", "Christopher Lambert", "+44 7700 900123"]) {
      expect(csv).not.toContain(real);
    }
    expect(csv).not.toContain("real:");
  });

  test("detected columns are flagged, and anonymized from the column menu or the dialog", async ({ page }) => {
    await pasteWithProfile(page, DATA, { delimiter: "Comma", header: true });
    expect(shown(await tableCells(page))[0]).toEqual(["John Smith", "john@acme.com", "83.12.4.200", "POST", "401", "login failed for john@acme.com"]);
    await expect(page.getByTestId("sensitive-hint")).toHaveCount(4);

    // One column, from its menu.
    await headerCell(page, 1).getByRole("button", { name: /Column options/ }).click();
    await openMenu(page).getByRole("menuitem", { name: /Anonymize as email.*detected/ }).click();
    const [, [fakeEmail, real]] = (await tableCells(page))[0];
    expect(fakeEmail).toMatch(WEBMAIL);
    expect(real).toBe("└ real: john@acme.com");
    await expect(headerCell(page, 1).getByTestId("anonymized-hint")).toBeVisible();

    // The others, from the dialog: the name now matches the email already given.
    await page.getByRole("button", { name: /^Anonymize/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /Tick detected/ }).click();
    await dialog.getByRole("button", { name: "Anonymize 4 columns" }).click();
    await expect(dialog).toBeHidden();

    const rows = shown(await tableCells(page));
    expectNoRealValue(rows.flat().join("\n"));
    expect(rows[0][1]).toBe(fakeEmail);
    expect(fakeEmail).toMatch(emailOf(rows[0][0]));
    expect(rows[0][5]).toBe(`login failed for ${fakeEmail}`);
    expectNoRealValue((await exportCsvLines(page)).join("\n"));

    // And back.
    await headerCell(page, 1).getByRole("button", { name: /Column options/ }).click();
    await openMenu(page).getByRole("menuitem", { name: /Stop anonymizing/ }).click();
    expect((await tableCells(page))[0][1]).toEqual(["john@acme.com", ""]);
  });

  test("a column can get another kind of fake value", async ({ page }) => {
    await pasteWithProfile(page, DATA, { delimiter: "Comma", header: true });
    await page.getByRole("button", { name: /^Anonymize/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "How to anonymize user" }).click();
    await page.getByRole("option", { name: /^Redact/ }).click();
    await expect(dialog.getByRole("checkbox", { name: "Anonymize user" })).toBeChecked();
    await dialog.getByRole("button", { name: "Anonymize 1 column" }).click();

    expect(shown(await tableCells(page)).map((row) => row[0])).toEqual(["[redacted]", "[redacted]", "[redacted]"]);
  });

  test("numbered placeholders follow each column's type, in the table and the export", async ({ page }) => {
    await pasteWithProfile(page, DATA, { delimiter: "Comma", header: true });
    await page.getByRole("button", { name: /^Anonymize/ }).click();
    const dialog = page.getByRole("dialog");
    for (const column of ["user", "email", "ip"]) {
      await dialog.getByRole("combobox", { name: `How to anonymize ${column}` }).click();
      await page.getByRole("option", { name: /^Numbered placeholder/ }).click();
      // One list at a time, and the mouse off where the next one opens (it would highlight an option under it).
      await expect(page.getByRole("listbox")).toBeHidden();
      await page.mouse.move(0, 0);
    }
    await dialog.getByRole("button", { name: "Anonymize 3 columns" }).click();
    await expect(dialog).toBeHidden();

    const rows = await tableCells(page);
    expect(shown(rows).map((row) => row.slice(0, 3))).toEqual([
      ["anonyme 1", "anonyme_1@mail.com", "001.001.001.001"],
      ["anonyme 2", "anonyme_2@mail.com", "001.001.001.002:51234"],
      ["anonyme 1", "anonyme_1@mail.com", "001.001.001.001"],
    ]);
    expect(rows[0][0][1]).toBe("└ real: John Smith");

    const csv = await exportCsvLines(page);
    expect(csv[1]).toBe("anonyme 1,anonyme_1@mail.com,001.001.001.001,POST,401,login failed for john@acme.com");
  });
});
