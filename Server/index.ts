import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";

export { createApp } from "./app";

const isMain = process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const portValue = Number.parseInt(process.env.PORT || "4000", 10);
  const port = Number.isFinite(portValue) && portValue > 0 && portValue <= 65_535 ? portValue : 4000;
  const host = process.env.HOST || "0.0.0.0";
  const app = createApp();
  app.listen({ port, host }).catch((error: unknown) => {
    app.log.error({ err: error }, "Backend failed to start");
    process.exitCode = 1;
  });
}
