import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

function runNode(args) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

const testFiles = readdirSync("lib", { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap(({ name }) => readdirSync(join("lib", name), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.ts"))
    .map((entry) => join(name, entry.name)))
  .sort();

if (!testFiles.length) throw new Error("No TypeScript test files found in lib.");

const outputDirectory = mkdtempSync(join(tmpdir(), "beans-counter-tests-"));
try {
  // The test process is server-only. Next.js normally supplies this marker through its bundler.
  const serverOnlyDirectory = join(outputDirectory, "node_modules", "server-only");
  mkdirSync(serverOnlyDirectory, { recursive: true });
  writeFileSync(join(serverOnlyDirectory, "index.js"), "");
  const compiler = fileURLToPath(import.meta.resolve("typescript/bin/tsc"));
  const compileStatus = runNode([
    compiler,
    "--module", "commonjs",
    "--moduleResolution", "node",
    "--target", "es2022",
    "--esModuleInterop",
    "--skipLibCheck",
    "--strict",
    "--rootDir", "lib",
    "--outDir", outputDirectory,
    ...testFiles.map((name) => join("lib", name)),
  ]);

  process.exitCode = compileStatus || runNode([
    "--test",
    ...testFiles.map((name) => join(outputDirectory, name.replace(/\.ts$/, ".js"))),
  ]);
} finally {
  rmSync(outputDirectory, { recursive: true, force: true });
}
