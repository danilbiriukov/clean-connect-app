import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

// Только Node.js: одинаковый запуск в Windows, Linux и macOS без shell-команд.
const tsc = fileURLToPath(
  new URL("../node_modules/typescript/bin/tsc", import.meta.url),
);
const vite = fileURLToPath(
  new URL("../node_modules/vite/bin/vite.js", import.meta.url),
);
const build = spawn(process.execPath, [tsc, "-p", "tsconfig.server.json"], {
  stdio: "inherit",
});
const [code] = await once(build, "exit");
if (code !== 0) {
  process.exit(code ?? 1);
}

const children = [
  spawn(
    process.execPath,
    [tsc, "-p", "tsconfig.server.json", "--watch", "--preserveWatchOutput"],
    { stdio: "inherit" },
  ),
  spawn(process.execPath, ["--watch", "dist/server/main.js"], {
    stdio: "inherit",
  }),
  spawn(process.execPath, [vite], { stdio: "inherit" }),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const child of children) {
    child.kill();
  }
  process.exitCode = code;
}
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => stop());
}
for (const child of children) {
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) {
      stop(code ?? 1);
    }
  });
}
