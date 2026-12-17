import swagger from "swagger-ui-express";
import { day } from "./domain.js";
export function apiDocs(app) {
  const paths = {},
    item = [];
  for (const [path, summary, body] of [
    [
      "session",
      "Sign in",
      { mode: "login", email: "{{email}}", password: "{{password}}" },
    ],
    ["assistant", "Find a department", { message: "Dentist tomorrow" }],
    ["doctors", "List clinicians"],
    ["slots", "Find openings"],
    ["desk", "View role-specific workspace"],
    ["visits", "Request a visit", { date: day(1), doctor: 0, time: "10:30" }],
    ["visits/{ref}", "Apply a transition", { state: "Confirmed", revision: 0 }],
    ["pass/{ref}", "Download check-in PNG"],
    [
      "scan",
      "Review signed pass before confirming with the matching ref",
      { code: "{{code}}" },
    ],
    ["invoice/{ref}", "Download invoice PDF"],
    ["tasks", "Add task", { title: "Review queue", priority: "Routine" }],
    ["tasks/{id}", "Claim task", { state: "Assigned" }],
    [
      "schedule",
      "Set provider availability",
      { id: 0, date: day(2), open: true },
    ],
    ["retry", "Retry failed delivery", { id: "{{event}}" }],
    ["directory", "List accounts as admin"],
    [
      "directory",
      "Create a staff account as admin",
      {
        name: "Example Reception",
        email: "front@fiction.example",
        password: "{{newPassword}}",
        role: "reception",
        disabled: false,
      },
    ],
    ["logout", "End session", {}],
  ]) {
    const method = body ? "post" : "get",
      url = "/" + path;
    const parameters = Array.from(path.matchAll(/\{(\w+)\}/g), (m) => ({
      name: m[1],
      in: "path",
      required: true,
      schema: { type: "string" },
    }));
    if (path === "slots")
      for (const [name, example] of [
        ["doctor", 0],
        ["date", day(1)],
      ])
        parameters.push({
          name,
          in: "query",
          required: true,
          schema: { type: name === "doctor" ? "integer" : "string", example },
        });
    (paths[url] ??= {})[method] = {
      summary,
      parameters,
      ...(body
        ? {
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: { type: "object" },
                  example: body,
                },
              },
            },
          }
        : {}),
      responses: {
        200: { description: "Success" },
        403: { description: "Permission denied" },
        409: { description: "State conflict" },
      },
    };
    item.push({
      name: summary,
      request: {
        method: method.toUpperCase(),
        url:
          "{{base}}" +
          url.replace(/\{(\w+)\}/g, "{{$1}}") +
          (path === "slots" ? "?doctor=0&date=" + day(1) : ""),
        ...(body
          ? {
              header: [{ key: "Content-Type", value: "application/json" }],
              body: { mode: "raw", raw: JSON.stringify(body) },
            }
          : {}),
      },
    });
  }
  const spec = {
    openapi: "3.0.3",
    info: { title: "ClinicFlow university API", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
    paths,
  };
  app.get("/openapi.json", (q, r) => r.json(spec));
  app.get("/postman.json", (q, r) =>
    r.json({
      info: {
        name: spec.info.title,
        schema:
          "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      variable: [{ key: "base", value: "http://localhost:14100/api/v1" }],
      item,
    }),
  );
  app.use("/api-docs", swagger.serve, swagger.setup(spec));
}
