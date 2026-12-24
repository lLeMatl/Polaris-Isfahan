import fs from "node:fs";
import path from "node:path";
import { buildSite, ROOT } from "./build.mjs";
import { createStaticServer } from "./static-server.mjs";

const port = Number(process.env.PORT || 4173);
let building = false;
let queued = false;
let timer = null;

const server = createStaticServer(path.join(ROOT, ".dev"), { onReload: true });

async function rebuild() {
  if (building) {
    queued = true;
    return;
  }
  building = true;
  try {
    await buildSite({ prod: false });
    console.log(`[dev] rebuilt ${new Date().toLocaleTimeString()}`);
    server.notifyReload();
  } catch (error) {
    console.error("[dev] build failed:", error.message);
  } finally {
    building = false;
    if (queued) {
      queued = false;
      rebuild();
    }
  }
}

await rebuild();
for (const dir of ["src", "assets"]) {
  fs.watch(path.join(ROOT, dir), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 120);
  });
}

server.listen(port, "0.0.0.0", () => {
  console.log(`[dev] http://0.0.0.0:${port}/ (also mounted at /Isfahan-Project/)`);
});
