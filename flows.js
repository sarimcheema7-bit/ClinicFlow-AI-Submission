import { mkdirSync, writeFileSync } from "node:fs";
const origin = process.argv[2] && new URL(process.argv[2]);
if (
  origin &&
  (origin.protocol !== "https:" || origin.href !== origin.origin + "/")
)
  throw Error("Supply a plain HTTPS deployment origin");
const folder = origin ? "workflows-hosted" : "workflows";
mkdirSync(folder, { recursive: true });
for (const name of [
  "approval",
  "invoice",
  "cancellation",
  "confirmation",
  "assistant",
  "handoff",
  "reminder",
  "report",
]) {
  const route = "clinic-" + name;
  const webhook = {
    name: "Clinic event",
    type: "n8n-nodes-base.webhook",
    typeVersion: 2,
    webhookId: route,
    position: [0, 0],
    parameters: {
      httpMethod: "POST",
      path: route,
      responseMode: "lastNode",
      responseData: "firstEntryJson",
    },
  };
  const action = {
    name: "Dispatch " + name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: [280, 0],
    parameters: {
      method: "POST",
      url: (origin?.origin || "http://app:4100") + "/internal/dispatch",
      sendBody: true,
      contentType: "json",
      specifyBody: "json",
      jsonBody: "={{ { token: $json.body.token } }}",
      options: { timeout: 12000 },
    },
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
  };
  const workflow = {
    name: "ClinicFlow • " + name,
    nodes: [webhook, action],
    connections: {
      "Clinic event": {
        main: [[{ node: action.name, type: "main", index: 0 }]],
      },
    },
    active: false,
    settings: {
      executionOrder: "v1",
      saveDataErrorExecution: "all",
      saveDataSuccessExecution: "all",
    },
  };
  writeFileSync(
    folder + "/" + name + ".json",
    JSON.stringify(workflow, null, 2) + "\n",
  );
}
if (origin) {
  const trigger = {
    name: "Every minute",
    type: "n8n-nodes-base.scheduleTrigger",
    typeVersion: 1.2,
    position: [0, 0],
    parameters: {
      rule: { interval: [{ field: "minutes", minutesInterval: 1 }] },
    },
  };
  const job = {
    name: "Process clinic jobs",
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: [280, 0],
    parameters: {
      method: "POST",
      url: origin.origin + "/internal/jobs",
      authentication: "genericCredentialType",
      genericAuthType: "httpHeaderAuth",
      options: { timeout: 55000 },
    },
  };
  writeFileSync(
    folder + "/schedule.json",
    JSON.stringify(
      {
        name: "ClinicFlow • scheduled delivery",
        nodes: [trigger, job],
        connections: {
          [trigger.name]: {
            main: [[{ node: job.name, type: "main", index: 0 }]],
          },
        },
        active: false,
        settings: { executionOrder: "v1" },
      },
      null,
      2,
    ) + "\n",
  );
}
