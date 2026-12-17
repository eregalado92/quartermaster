import { createRequire } from "node:module";
import path from "node:path";
import { Router } from "express";
import { buildOpenApi } from "./openapi.js";

const require = createRequire(import.meta.url);
const scalarBundle = path.join(
  path.dirname(require.resolve("@scalar/api-reference")),
  "browser",
  "standalone.js",
);

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Quartermaster API docs</title>
  </head>
  <body>
    <div id="app"></div>
    <script src="/docs/scalar.js"></script>
    <script src="/docs/init.js"></script>
  </body>
</html>`;

const init = `Scalar.createApiReference("#app", {
  url: "/openapi.json",
  theme: "deepSpace",
  darkMode: true,
  persistAuth: true,
  showDeveloperTools: "never",
  agent: { disabled: true },
});`;

export const docsRouter = Router();
const spec = buildOpenApi();

docsRouter.get("/openapi.json", (_req, res) => {
  res.json(spec);
});

docsRouter.get("/docs", (_req, res) => {
  res.type("html").send(page);
});

docsRouter.get("/docs/init.js", (_req, res) => {
  res.type("js").send(init);
});

docsRouter.get("/docs/scalar.js", (_req, res) => {
  res.sendFile(scalarBundle, { maxAge: "1d" });
});
