// Isolated throwaway MongoDB for a short classroom rehearsal.
import { MongoMemoryServer } from "mongodb-memory-server";
import { spawn } from "node:child_process";
const db = await MongoMemoryServer.create();
const child = spawn(process.execPath, ["--env-file=.env", "server.js"], {
  stdio: "inherit",
  env: {
    ...process.env,
    MONGO: db.getUri("clinicflow_university_test"),
    PORT: process.env.PORT || "14100",
    HOST: "127.0.0.1",
    SMTP: "127.0.0.1",
    SMTP_PORT: "11025",
    N8N: "",
    DEMO: "true",
  },
});
child.on("exit", async (code) => {
  await db.stop();
  process.exitCode = code || 0;
});
process.on("SIGINT", () => child.kill());
process.on("SIGTERM", () => child.kill());
