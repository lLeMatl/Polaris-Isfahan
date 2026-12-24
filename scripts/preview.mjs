import { buildSite } from "./build.mjs";
import { createStaticServer } from "./static-server.mjs";

const port = Number(process.env.PORT || 4173);
const { outDir, siteUrl } = await buildSite({ prod: true });
const server = createStaticServer(outDir, {
  basePath: process.env.BASE_PATH ? `/${process.env.BASE_PATH.replace(/^\/+|\/+$/g, "")}` : "/Isfahan-Project",
});
server.listen(port, "0.0.0.0", () => {
  console.log(`[preview] serving ${outDir} on http://0.0.0.0:${port}/ (site: ${siteUrl || "relative"})`);
});
