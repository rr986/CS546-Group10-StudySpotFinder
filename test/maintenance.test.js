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
