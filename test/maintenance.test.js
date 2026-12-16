import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const settings = env => spawnSync(process.execPath, ["--input-type=module", "-e",
  "import './config/settings.js'"], { cwd: new URL("../", import.meta.url),
  env: { ...process.env, MONGODB_URI: "mongodb://127.0.0.1:27017/", DB_NAME: "settings_test", ...env }, encoding: "utf8" });
test("database settings reject invalid names and connection schemes", () => {
  assert.equal(settings({}).status, 0);
  for (const DB_NAME of [" ", "bad/name", "bad.name", "x".repeat(64)])
    assert.notEqual(settings({ DB_NAME }).status, 0);
  assert.notEqual(settings({ MONGODB_URI: "https://example.test" }).status, 0);
});

import { checkString, checkPassword, easternDateTime, parseSessionDate } from "../helpers.js";
test("text allows numbered addresses and multiline descriptions but rejects control characters", () => {
  assert.equal(checkString(" 123 Room 4 ", "Address"), "123 Room 4");
  assert.equal(checkString("First line\nSecond line", "Description"), "First line\nSecond line");
  assert.throws(() => checkString("room\0name", "Name"), /control/);
});
test("password validation preserves exact input and enforces the bcrypt byte limit", () => {
  assert.equal(checkPassword("StudySpot!2026"), "StudySpot!2026");
  for (const password of [" StudySpot!2026", "StudySpot!2026 ", "Study\tSpot!2026"])
    assert.throws(() => checkPassword(password), /whitespace/);
  assert.throws(() => checkPassword("A1!" + "é".repeat(35)), /UTF-8 bytes/);
});
test("Eastern conversion rejects invalid values and handles leap days and DST independently of host timezone", () => {
  for (const value of [undefined, null, "bad date"])
    assert.throws(() => easternDateTime(value), /valid date/);
  assert.throws(() => parseSessionDate("2027-02-29T10:00", "Start"), /calendar/);
  assert.equal(parseSessionDate("2028-02-29T10:00", "Start").toISOString(), "2028-02-29T15:00:00.000Z");
  for (const value of ["2027-03-14T02:30", "2027-11-07T01:30"])
    assert.throws(() => parseSessionDate(value, "Start"), /ambiguous/);
  const result = spawnSync(process.execPath, ["--input-type=module", "-e",
    "import {parseSessionDate} from './helpers.js'; console.log(parseSessionDate('2027-07-15T10:00','Start').toISOString())"],
    { cwd: new URL("../", import.meta.url), env: { ...process.env, TZ: "Pacific/Honolulu" }, encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "2027-07-15T14:00:00.000Z");
});

import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const validationSource = readFileSync(new URL("../public/js/client_side_validation.js", import.meta.url), "utf8");
const submitForm = (action, values) => {
  let submit, prevented = false;
  const error = { textContent: "", hidden: true };
  const fields = Object.entries(values).map(([name, value]) => ({ name, id: name, value,
    type: /password/i.test(name) ? "password" : "text", required: true,
    minLength: /password/i.test(name) && action === "/register" ? 10 : 0, maxLength: 1000,
    setAttribute() {}, removeAttribute() {}, checkValidity: () => true, focus() {}, scrollIntoView() {} }));
  const form = { action, elements: Object.fromEntries(fields.map(field => [field.name, field])),
    addEventListener: (_, handler) => { submit = handler; }, querySelectorAll: () => fields,
    querySelector: selector => selector === ".client-error" ? error : null };
  runInNewContext(validationSource, { URL, TextEncoder,
    document: { baseURI: "https://example.test/", querySelectorAll: selector => selector === "form[data-validate]" ? [form] : [] } });
  submit({ preventDefault: () => { prevented = true; } });
  return { prevented, error, fields: form.elements };
};
test("browser registration rejects padded and oversized passwords without changing them", () => {
  const password = " StudySpot!2026 ";
  const padded = submitForm("/register", { password, confirmPassword: password });
  assert.equal(padded.prevented, true);
  assert.equal(padded.fields.password.value, password);
  assert.match(padded.error.textContent, /whitespace/);
  assert.equal(submitForm("/register", { password: "StudySpot!2026", confirmPassword: "StudySpot!2026" }).prevented, false);
  const oversized = "A1!" + "é".repeat(35);
  assert.match(submitForm("/register", { password: oversized, confirmPassword: oversized }).error.textContent, /UTF-8/);
});
test("browser sign-in keeps the exact password and session forms reject reversed times", () => {
  const signin = submitForm("/login", { username: " AliceChen ", password: "wrong" });
  assert.equal(signin.prevented, false);
  assert.equal(submitForm("/login", { username: "Alice", password: " padded " }).prevented, true);
  assert.equal(submitForm("/login", { username: "Ali\tce", password: "wrong" }).prevented, true);
  assert.equal(signin.fields.username.value, "AliceChen");
  assert.equal(signin.fields.password.value, "wrong");
  assert.equal(submitForm("/sessions/new", { startsAt: "2027-07-15T11:00", endsAt: "2027-07-15T10:00" }).prevented, true);
});
test("failed favorite responses restore controls and do not claim the database is unchanged", async () => {
  const source = readFileSync(new URL("../public/js/favorites.js", import.meta.url), "utf8");
  for (const outcome of ["invalid", "network", "malformed"]) {
    let submit;
    let prevented = false;
    const feedback = { textContent: "" };
    const attributes = { "aria-pressed": "false" };
    const button = { disabled: true, value: "true", dataset: { favorite: outcome === "invalid" ? "abc" : "a".repeat(24), name: "Test place" },
      closest: () => ({ querySelector: () => feedback }),
      getAttribute: key => attributes[key], setAttribute: (key, value) => { attributes[key] = value; },
      removeAttribute: key => { delete attributes[key]; } };
    const form = { elements: { saved: button }, action: "/api/favorites/" + button.dataset.favorite,
      addEventListener: (event, handler) => { if (event === "submit") submit = handler; } };
    runInNewContext(source, { AbortSignal,
      document: { querySelectorAll: () => [form], querySelector: () => ({ content: "token" }) },
      fetch: async () => {
        if (outcome === "network") throw new Error("Connection lost.");
        return { ok: true, json: async () => ({ saved: "true" }) };
      } });
    await submit({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(button.value, "true");
    assert.equal(button.disabled, false);
    assert.equal(attributes["aria-pressed"], "false");
    assert.equal(attributes["aria-busy"], undefined);
    assert.match(feedback.textContent, outcome === "invalid" ? /Invalid favorite/ : /Could not confirm/);
  }
});


test("unsaving a paginated favorite refreshes cards and clamps the last page", async () => {
  const source = readFileSync(new URL("../public/js/favorites.js", import.meta.url), "utf8");
  for (const [pageNumber, totalBefore, expectedPage] of [[1, 13, "1"], [2, 13, "1"], [2, 25, "2"]]) {
    let submit, requested, replaced = false, rebound = false, historyUrl;
    const feedback = { textContent: "" };
    const count = { dataset: { resultCount: String(totalBefore) }, textContent: "" };
    const card = { querySelector: () => feedback, remove() {} };
    const button = { disabled: false, value: "false", dataset: { favorite: "a".repeat(24), name: "Spot" },
      closest: () => card, setAttribute() {}, removeAttribute() {},
      classList: { toggle() {} }, querySelector: () => ({ textContent: "" }) };
    const form = { elements: { saved: button }, action: "/api/favorites/" + button.dataset.favorite,
      addEventListener: (_, handler) => { submit = handler; } };
    const listing = { querySelectorAll: () => { rebound = true; return []; } };
    const favoritesPage = { querySelector: selector => selector === "[data-result-count]" ? count
      : selector === ".pagination" ? {} : { replaceWith: node => { assert.equal(node, listing); replaced = true; } } };
    runInNewContext(source, { AbortSignal, URL,
      window: { location: { href: `https://example.test/favorites?search=Library&page=${pageNumber}`,
        assign: () => assert.fail("Successful refresh should not navigate") },
        history: { replaceState: (_, __, url) => { historyUrl = url; } } },
      DOMParser: class { parseFromString() { return { querySelector: () => listing }; } },
      document: { querySelectorAll: () => [form], querySelector: selector =>
        selector.includes("csrf-token") ? { content: "token" } : favoritesPage },
      fetch: async (url, options) => options.method === "POST"
        ? { ok: true, json: async () => ({ saved: false }) }
        : (requested = url, { ok: true, redirected: false, text: async () => "refreshed listing" }),
    });
    await submit({ preventDefault() {} });
    assert.equal(new URL(requested).searchParams.get("page"), expectedPage);
    assert.equal(new URL(requested).searchParams.get("search"), "Library");
    assert.equal(historyUrl, requested);
    assert.ok(replaced && rebound);
    assert.equal(button.disabled, false);
  }
});
