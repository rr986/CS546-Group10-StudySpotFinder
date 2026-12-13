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
