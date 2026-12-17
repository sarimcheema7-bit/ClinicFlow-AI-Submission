import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
writeFileSync(
  ".env",
  [
    "SECRET",
    "PG_PASSWORD",
    "N8N_ENCRYPTION_KEY",
    "SECRET_KEY_BASE",
    "HOOK_SECRET",
  ]
    .map((k) => k + "=" + secret())
    .join("\n") + "\nDEMO=true\n",
  { flag: "wx", mode: 0o600 },
);
