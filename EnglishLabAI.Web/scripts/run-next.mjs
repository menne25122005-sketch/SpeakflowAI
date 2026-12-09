import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");

const currentNodeOptions = process.env.NODE_OPTIONS ?? "";
const nextNodeOptions = currentNodeOptions.includes("--use-system-ca")
  ? currentNodeOptions
  : `${currentNodeOptions} --use-system-ca`.trim();

const child = spawn(process.execPath, [nextBin, ...process.argv.slice(2)], {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_OPTIONS: nextNodeOptions,
  },
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
