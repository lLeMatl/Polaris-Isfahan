import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

/**
 * Serves both / and /<basePath>/ (default /Isfahan-Project/) so local preview and GitHub Pages
 * resolve identical relative URLs. Accepts any Host header for reverse-proxy previews.
 */
export function createStaticServer(rootDir, { basePath = "/Isfahan-Project", onReload = null } = {}) {
  const root = path.resolve(rootDir);
  const clients = new Set();

  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, "http://preview.invalid").pathname);
    } catch {
      res.writeHead(400).end("Bad request");
      return;
    }

    if (onReload && (pathname === "/__reload" || pathname === `${basePath}/__reload`)) {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      res.write("retry: 500\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }

    if (pathname === basePath) pathname = "/";
    else if (pathname.startsWith(basePath + "/")) pathname = pathname.slice(basePath.length);
    if (pathname.endsWith("/")) pathname += "index.html";

    const file = path.resolve(root, "." + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const immutable = /-[A-Z0-9]{8}\.(js|css)$/.test(path.basename(file));
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    });
    if (req.method === "HEAD") res.end();
    else fs.createReadStream(file).pipe(res);
  });

  server.notifyReload = () => {
    for (const client of clients) client.write("data: reload\n\n");
  };
  return server;
}
