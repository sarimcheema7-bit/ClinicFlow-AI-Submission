import { suggest } from "./assistant.js";
import { ticket } from "./operations.js";
import QR from "qrcode";
import mongoose from "mongoose";
import PDF from "pdfkit";
import mailer from "nodemailer";
import jwt from "jsonwebtoken";
import { Visit, Doctor, Support } from "./db.js";
import { day, times, valid } from "./domain.js";
const env = process.env;
export const mail = mailer.createTransport({
  host: env.SMTP || "127.0.0.1",
  port: Number(env.SMTP_PORT || 1025),
  secure: Number(env.SMTP_PORT) === 465,
  requireTLS: env.VERCEL === "1",
  auth: env.SMTP_USER
    ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
    : undefined,
  socketTimeout: 10000,
  connectionTimeout: 3000,
});
export function bill(v) {
  const doc = new PDF({ size: "A4", margin: 55 });
  doc
    .rect(0, 0, 595, 155)
    .fill("#711733")
    .fillColor("white")
    .fontSize(26)
    .text("ClinicFlow  /  Islamabad")
    .fontSize(12)
    .moveDown()
    .text("INVOICE   •   INV-" + v.ref);
  doc
    .fillColor("#401c29")
    .fontSize(16)
    .text("Billed to     " + v.name, 55, 205)
    .moveDown()
    .fontSize(12)
    .text("Visit     " + v.date + "    " + v.time + " PKT")
    .text(
      "Issued and due     " +
        new Date(
          +new Date(v.history.find((h) => h.state === "Completed").at) +
            18000000,
        )
          .toISOString()
          .slice(0, 10),
    )
    .moveDown(3);
  doc
    .text(v.department + " consultation   /   " + v.provider)
    .moveDown()
    .text("1   ×   PKR " + v.fee + "     |     Discount  0")
    .moveDown()
    .fontSize(22)
    .text("Total     PKR " + v.fee)
    .moveDown()
    .fontSize(13)
    .text(v.state === "Paid" ? "CASH PAYMENT RECORDED" : "UNPAID")
    .text("Reference   " + v.ref)
    .moveDown(6)
    .text("This document does not process a payment.");
  const qr = QR.create("INV-" + v.ref);
  doc.save().fillColor("#411929");
  for (let y = 0; y < qr.modules.size; y++)
    for (let x = 0; x < qr.modules.size; x++)
      if (qr.modules.get(y, x)) doc.rect(430 + x * 4, 190 + y * 4, 4, 4).fill();
  doc.restore();
  doc.end();
  return doc;
}
export async function answer(message, context = {}) {
  return suggest(
    message,
    async (message) => {
      const doctors = await Doctor.find({ disabled: { $ne: true } }).lean();
      let intent = "general";
      if (env.AI_KEY) {
        try {
          const res = await fetch(
            "https://api.openai.com/v1/chat/completions",
            {
              method: "POST",
              headers: {
                authorization: "Bearer " + env.AI_KEY,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: "gpt-4o-mini",
                messages: [
                  {
                    role: "system",
                    content:
                      "Classify scheduling requests. Return only hours, human, medical, cancel or one department from " +
                      doctors.map((d) => d.department).join(", "),
                  },
                  { role: "user", content: message },
                ],
              }),
              signal: AbortSignal.timeout(8000),
            },
          );
          intent = (await res.json()).choices[0].message.content;
        } catch {
          intent = "general";
        }
      }
      return intent;
    },
    context,
  );
}
export async function deliver(id, event) {
  const v = await Visit.findById(id),
    h = v?.history.id(event);
  if (!h || h.delivery === "Sent") return;
  const data = {
    from: env.MAIL_FROM || "desk@clinic.test",
    to: v.patient,
    subject: v.ref + " · " + h.state,
    text: [
      v.name,
      h.state,
      h.note,
      v.provider,
      v.date,
      v.time,
      "PKT",
      "ClinicFlow AI",
    ].join(" "),
    messageId: event + "@clinic.test",
  };
  if (h.state === "Completed")
    data.attachments = [{ filename: v.ref + ".pdf", content: bill(v) }];
  if (
    h.state === "Confirmed" &&
    v.state === "Confirmed" &&
    String(v.history.at(-1)._id) === String(event)
  )
    data.attachments = [
      {
        filename: "check-in.png",
        content: await QR.toBuffer(ticket(v), { width: 340 }),
      },
    ];
  await mail.sendMail(data);
}
const Job = mongoose.model(
  "Job",
  new mongoose.Schema(
    { _id: String, payload: Object, done: Boolean, lease: Date },
    { timestamps: true },
  ),
);
export async function dispatch(token) {
  const { key } = jwt.verify(token, env.HOOK_SECRET);
  const j = await Job.findOneAndUpdate(
    { _id: key, done: false, lease: { $lte: new Date() } },
    { lease: new Date(Date.now() + 30000) },
    { new: true },
  );
  if (!j) {
    if (await Job.exists({ _id: key, done: true })) return;
    throw Error("Busy");
  }
  try {
    const p = j.payload;
    if (p.body) await chat(p.body);
    else if (p.event) await deliver(p.id, p.event);
    else
      await mail.sendMail({ from: env.MAIL_FROM || "desk@clinic.test", ...p });
    await Job.updateOne({ _id: key }, { done: true, $unset: { payload: 1 } });
  } catch (e) {
    await Job.updateOne({ _id: key }, { lease: new Date(0) });
    throw e;
  }
}
export async function routeJob(path, key, payload) {
  const row = await Job.findOneAndUpdate(
    { _id: key },
    { $setOnInsert: { payload, done: false, lease: new Date(0) } },
    { upsert: true, new: true },
  );
  if (row.done) return;
  const token = jwt.sign({ key }, env.HOOK_SECRET, { expiresIn: 60 });
  if (!env.N8N) return dispatch(token);
  const r = await fetch(env.N8N + "/webhook/clinic-" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error("Workflow " + path + " returned HTTP " + r.status);
  const reply = await r.json().catch(() => ({}));
  if (!reply.ok || !(await Job.exists({ _id: key, done: true })))
    throw Error("Workflow " + path + " not acknowledged");
}
export async function scheduled() {
  const tomorrow = day(1);
  const due = await Visit.find({ date: tomorrow, state: "Confirmed" });
  // Each job is independent: one failure is logged and retried on the next
  // run instead of failing every other reminder and the daily report.
  const attempt = (path, key, payload) =>
    routeJob(path, key, payload).catch((e) =>
      console.warn("Scheduled " + path + " deferred: " + e.message),
    );
  for (const v of due)
    await attempt(
      "reminder",
      "reminder-" + v.ref + "-" + tomorrow + "-" + v.time,
      {
        to: v.patient,
        subject: "Visit reminder " + v.ref,
        text: v.provider + " tomorrow at " + v.time + " PKT",
      },
    );
  const yesterday = day(-1);
  const rows = await Visit.find({ date: yesterday });
  const paid = rows
    .filter((x) => x.state === "Paid")
    .reduce((sum, v) => sum + v.fee, 0);
  await attempt("report", "report-" + yesterday, {
    to: env.ADMIN_EMAIL || "admin@demo.test",
    subject: "Daily summary " + yesterday,
    text: rows.length + " visits on file. Recorded collections PKR " + paid,
  });
}
export async function tick() {
  const ready = { delivery: "Queued", retry: { $lte: new Date() } };
  const v = await Visit.findOneAndUpdate(
    { history: { $elemMatch: ready }, "history.delivery": { $ne: "Sending" } },
    {
      $set: {
        "history.$.delivery": "Sending",
        "history.$.retry": new Date(Date.now() + 60000),
      },
      $inc: { "history.$.attempts": 1 },
    },
    { new: true },
  );
  if (!v) return false;
  const h = v.history.find((h) => h.delivery === "Sending"),
    event = h.id;
  let delivery = "Sent";
  try {
    const path =
      { Pending: "approval", Completed: "invoice", Cancelled: "cancellation" }[
        h.state
      ] || "confirmation";
    await routeJob(path, event, { id: v.id, event });
  } catch (e) {
    console.warn("Delivery " + h.state + " deferred: " + e.message);
    delivery = h.attempts >= 4 ? "Failed" : "Queued";
  }
  await Visit.updateOne(
    { "history._id": h._id },
    {
      $set: {
        "history.$.delivery": delivery,
        "history.$.retry": new Date(Date.now() + 5000 * h.attempts),
      },
    },
  );
  return true;
}
export async function chat(body) {
  const id = Number(body.conversation?.id),
    mid = Number(body.id);
  if (
    !env.CHAT_TOKEN ||
    body.event !== "message_created" ||
    body.message_type !== "incoming" ||
    body.private ||
    !Number.isSafeInteger(id) ||
    !Number.isSafeInteger(mid) ||
    String(body.account?.id) !== env.CHAT_ACCOUNT
  )
    return;
  await Support.updateOne(
    { conversation: id },
    { $setOnInsert: { human: false } },
    { upsert: true },
  );
  const item = await Support.findOneAndUpdate(
    { conversation: id, human: false, seen: { $ne: mid } },
    { $addToSet: { seen: mid } },
  );
  if (!item) return;
  const post = async (path, data) => {
    const r = await fetch(
      (env.CHAT_URL || "http://chat:3000") +
        "/api/v1/accounts/" +
        env.CHAT_ACCOUNT +
        "/conversations/" +
        id +
        "/" +
        path,
      {
        method: "POST",
        headers: {
          api_access_token: env.CHAT_TOKEN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      },
    );
    if (!r.ok) throw Error("Inbox unavailable");
  };
  try {
    const {
      answer: content,
      handoff,
      context,
    } = await answer(String(body.content).slice(0, 400), {
      department: item.context?.department,
      doctor: item.context?.doctor,
    });
    if (context)
      await Support.updateOne(
        { conversation: id },
        {
          $set: {
            context: {
              department:
                typeof context.department === "string"
                  ? context.department.slice(0, 50)
                  : undefined,
              doctor: Number.isSafeInteger(context.doctor)
                ? context.doctor
                : undefined,
            },
          },
        },
      );
    if (handoff) {
      await post("toggle_status", { status: "open" });
      await Support.updateOne({ conversation: id }, { human: true });
    }
    await post("messages", {
      content,
      message_type: "outgoing",
      private: false,
    });
  } catch (e) {
    await Support.updateOne({ conversation: id }, { $pull: { seen: mid } });
    throw e;
  }
}
