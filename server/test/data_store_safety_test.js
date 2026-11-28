import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testDataDir = mkdtempSync(path.join(os.tmpdir(), "prepilot-store-safety-"));
const importer = "await import('./src/db/store.js')";

try {
  const invalidFiles = [
    ["malformed-json.json", "{ this is not valid JSON"],
    ["invalid-root.json", "[]"],
    ["invalid-collection.json", JSON.stringify({ users: {} })]
  ];

  for (const [filename, contents] of invalidFiles) {
    const databasePath = path.join(testDataDir, filename);
    writeFileSync(databasePath, contents, "utf8");

    const result = spawnSync(process.execPath, ["--input-type=module", "-e", importer], {
      cwd: serverDir,
      env: { ...process.env, PREPILOT_DB_FILE: databasePath },
      encoding: "utf8",
      timeout: 10000
    });

    assert.notEqual(result.status, 0, `${filename} must prevent server store startup.`);
    assert.match(result.stderr, /refusing to overwrite/i);
    assert.equal(
      readFileSync(databasePath, "utf8"),
      contents,
      `${filename} must remain byte-for-byte unchanged.`
    );
  }

  console.log("Database safety tests passed: malformed and invalid existing JSON files are preserved.");
} finally {
  rmSync(testDataDir, { recursive: true, force: true });
}
