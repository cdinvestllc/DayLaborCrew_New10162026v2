import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const assetsDir = path.join(process.cwd(), "build", "assets");
assert.ok(fs.existsSync(assetsDir), "Production assets directory is missing");

const files = fs.readdirSync(assetsDir).filter(file => file.endsWith(".js"));
const sizeOf = pattern => {
  const matches = files.filter(file => pattern.test(file));
  assert.ok(matches.length > 0, `Expected production chunk matching ${pattern}`);
  return matches.reduce((largest, file) => Math.max(largest, fs.statSync(path.join(assetsDir, file)).size), 0);
};

const budgets = [
  { name: "AdminDashboard shell", pattern: /AdminDashboard/i, maxBytes: 40 * 1024 },
  { name: "MapLibre engine", pattern: /maplibreEngine/i, maxBytes: 1100 * 1024 },
  { name: "Initial application entry", pattern: /^index-[\w-]+\.js$/, maxBytes: 400 * 1024 },
];

for (const budget of budgets) {
  const size = sizeOf(budget.pattern);
  assert.ok(size <= budget.maxBytes, `${budget.name} is ${size} bytes; budget is ${budget.maxBytes}`);
  console.log(`PASS ${budget.name}: ${(size / 1024).toFixed(2)} KB / ${(budget.maxBytes / 1024).toFixed(0)} KB`);
}
