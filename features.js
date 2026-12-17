// Pakistan-focused features: learned wait times with "turn is near" alerts,
// daily token numbers, verifiable prescriptions, family booking and feedback.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import PDF from "pdfkit";
import QR from "qrcode";
import { Visit, User, Prescription, PrescriptionAccess, Feedback } from "./db.js";
import { day, consultMinutes, projectQueue, nearTurn } from "./domain.js";
import { classify } from "./feedback.js";

// ---------- Queue: learned durations, token numbers, near-turn alerts ----------

// Queue projections for the given doctors, using each doctor's learned
// average consultation time from the last 30 days.
export async function queueFor(doctorIds) {
  if (!doctorIds.length) return { queue: [], durations: {} };
  const [pending, finished] = await Promise.all([
    Visit.find({
      doctor: { $in: doctorIds },
      state: { $in: ["Waiting", "Consulting"] },
    })
      .sort({ state: 1, queued: 1, _id: 1 })
      .lean(),
    Visit.find(
      {
        doctor: { $in: doctorIds },
        state: { $in: ["Completed", "Paid"] },
        date: { $gte: day(-30) },
      },
      "doctor history",
    )
      .sort({ updatedAt: -1 })
      .limit(400)
      .lean(),
  ]);
  const durations = consultMinutes(finished);
  const queue = doctorIds.flatMap((id) =>
    projectQueue(
      pending.filter((v) => v.doctor === id),
      Date.now(),
      durations[id] ?? 30,
    ),
  );
  return { queue, pending, durations };
}

export const tokenLabel = (v) =>
  v.number ? "T-" + v.number : "T-" + v.ref.slice(3);

// Atomic per-day counter: the first patient checked in today gets T-1.
export async function assignNumber(id) {
  const counters = Visit.db.collection("counters");
  const row = await counters.findOneAndUpdate(
    { _id: "token-" + day() },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  const value = row.value;
  await Visit.updateOne({ _id: id, number: { $exists: false } }, { number: value });
  return value;
}

// Email waiting patients once when NEAR_AHEAD or fewer people are ahead.
// Sent straight through the reminder workflow (not the 30-minute queue) so it
// arrives while it is still useful. Failures are logged, never block the desk.
export async function alertNear(doctorId, send) {
  const { queue, pending } = await queueFor([doctorId]);
  for (const q of nearTurn(queue)) {
    const v = pending.find((p) => String(p._id) === q.id);
    if (!v || v.state !== "Waiting" || v.alerted) continue;
    const claimed = await Visit.findOneAndUpdate(
      { _id: v._id, state: "Waiting", alerted: { $ne: true } },
      { $set: { alerted: true } },
    );
    if (!claimed) continue;
    const ahead = q.position - 1;
    await send("reminder", "near-" + v.ref, {
      to: v.patient,
      subject: "Your turn is near · " + tokenLabel(v),
      text:
        v.name +
        ", " +
        (ahead ? ahead + " patient(s) ahead of you" : "you are next") +
        " for " +
        v.provider +
        ". Estimated wait about " +
        q.minutes +
        " minutes. Please return to the waiting area.\n\n" +
        "آپ کی باری قریب ہے۔ براہ کرم انتظار گاہ میں تشریف لائیں۔\n\nClinicFlow AI",
    }).catch((e) => console.warn("Near-turn alert deferred: " + e.message));
  }
}

// ---------- Prescriptions ----------

const sign = (p) =>
  createHmac("sha256", process.env.SECRET)
    .update(["prescription", p.code, p.ref].join(":"))
    .digest("base64url")
    .slice(0, 22);
export const rxToken = (p) => p.code + "." + sign(p);

export function checkItems(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 10)
    return null;
  const text = (s, max) =>
    typeof s === "string" && s.trim().length <= max ? s.trim() : null;
  const out = [];
  for (const i of items) {
    const medicine = text(i?.medicine, 80),
      dose = text(i?.dose ?? "", 40),
      frequency = text(i?.frequency ?? "", 40),
      days = Number(i?.days);
    if (
      !medicine ||
      medicine.length < 2 ||
      dose === null ||
      frequency === null ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > 365
    )
      return null;
    out.push({ medicine, dose, frequency, days });
  }
  return out;
}

function prescriptionPdf(p, url) {
  const doc = new PDF({ size: "A4", margin: 55 });
  doc
    .rect(0, 0, 595, 130)
    .fill("#711733")
    .fillColor("white")
    .fontSize(24)
    .text("ClinicFlow  /  Prescription", 55, 45)
    .fontSize(11)
    .moveDown(0.5)
    .text("Rx " + p.code + "   •   Visit " + p.ref);
  doc
    .fillColor("#401c29")
    .fontSize(14)
    .text("Patient     " + p.name, 55, 160)
    .fontSize(11)
    .moveDown(0.4)
    .text("Doctor      " + p.provider + "  ·  " + p.department)
    .text(
      "Issued      " +
        new Date(+p.createdAt + 18000000).toISOString().slice(0, 16).replace("T", " ") +
        " PKT",
    )
    .moveDown(1.5);
  doc.fontSize(13).text("Medicines", { underline: true }).moveDown(0.5);
  p.items.forEach((i, n) =>
    doc
      .fontSize(12)
      .text(
        n +
          1 +
          ".  " +
          i.medicine +
          (i.dose ? "  —  " + i.dose : "") +
          (i.frequency ? "  ·  " + i.frequency : "") +
          "  ·  " +
          i.days +
          " day" +
          (i.days > 1 ? "s" : ""),
      )
      .moveDown(0.3),
  );
  if (p.advice)
    doc.moveDown().fontSize(12).text("Advice: " + p.advice, { width: 330 });
  doc
    .moveDown(3)
    .fontSize(10)
    .fillColor("#6b4a55")
    .text(
      "Pharmacists: scan the QR code or open the link to confirm this prescription is genuine and has not been changed or cancelled.",
      { width: 330 },
    )
    .moveDown(0.5)
    .text(url, { width: 330 });
  // Signed verification QR, drawn as vector squares (crisp when printed).
  const qr = QR.create(url, { errorCorrectionLevel: "M" });
  const size = 150 / qr.modules.size;
  doc.save().fillColor("#2b0f1a");
  for (let y = 0; y < qr.modules.size; y++)
    for (let x = 0; x < qr.modules.size; x++)
      if (qr.modules.get(y, x))
        doc.rect(400 + x * size, 160 + y * size, size, size).fill();
  doc.restore();
  doc.end();
  return doc;
}

const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + ".")
    .join(" ");

// Routes that must work without signing in (pharmacy verification).
export function publicFeatures(api, { check, throttle }) {
  api.get("/verify/:token", throttle, async (q, r) => {
    const [code, sig] = String(q.params.token).split(".");
    check(/^[A-Za-z0-9_-]{8,24}$/.test(code || "") && sig, "Invalid code", 400);
    const p = await Prescription.findOne({ code });
    const expected = p && sign(p);
    const genuine =
      expected &&
      sig.length === expected.length &&
      timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (!genuine)
      return r.json({
        valid: false,
        reason: "Not issued by ClinicFlow, or altered",
      });
    await Prescription.updateOne({ _id: p._id }, { $inc: { checks: 1 } });
    r.json({
      valid: !p.revoked,
      revoked: p.revoked,
      reason: p.revoked ? "Cancelled by the doctor" : undefined,
      code: p.code,
      patient: initials(p.name),
      provider: p.provider,
      department: p.department,
      issued: p.createdAt,
      items: p.items.map(({ medicine, dose, frequency, days }) => ({
        medicine,
        dose,
        frequency,
        days,
      })),
      advice: p.advice,
      checks: p.checks + 1,
    });
  });
}

export function features(api, { check, desk, notify, scope, Task, throttle }) {
  // ----- Prescriptions -----
  function clinicalReader(user) {
    check(["patient","doctor"].includes(user.role), "Clinical access required", 403);
  }
  const recordRead = (user,ref,action) => PrescriptionAccess.create({
    actor:user._id,role:user.role,ref,action
  });
  api.get("/prescriptions", async (q, r) => {
    clinicalReader(q.user);
    const ref = String(q.query.ref || "");
    const v = await Visit.findOne({ ref, ...scope(q.user) });
    check(v);
    const list = await Prescription.find({ ref }).sort({ createdAt: -1 }).lean();
    if (list.length) await recordRead(q.user,ref,"list");
    r.json(list.map((p) => ({ ...p, token: rxToken(p) })));
  });
  api.post("/prescriptions", throttle, async (q, r) => {
    const u = q.user;
    check(u.role === "doctor", "Only the treating doctor can prescribe");
    const v = await Visit.findOne({ ref: String(q.body.ref), doctor: u.doctor });
    check(v, "Visit not found", 404);
    check(
      ["Consulting", "Completed", "Paid"].includes(v.state),
      "Start the consultation first",
      409,
    );
    const items = checkItems(q.body.items);
    check(items, "Add 1–10 medicines with a name and 1–365 days", 400);
    const advice =
      typeof q.body.advice === "string" ? q.body.advice.trim().slice(0, 500) : "";
    const p = await Prescription.create({
      code: randomBytes(9).toString("base64url"),
      ref: v.ref,
      doctor: v.doctor,
      provider: v.provider,
      department: v.department,
      patient: v.patient,
      name: v.name,
      items,
      advice,
    });
    notify(r, { code: p.code, token: rxToken(p) });
  });
  api.post("/prescriptions/:code/revoke", async (q, r) => {
    const u = q.user;
    check(u.role === "doctor", "Only the treating doctor can revoke", 403);
    const p = await Prescription.findOneAndUpdate(
      {
        code: String(q.params.code),
        doctor: u.doctor,
        revoked: false,
      },
      { $set: { revoked: true } },
    );
    check(p, "Not allowed", 403);
    notify(r, { ok: true });
  });
  api.get("/prescriptions/:code/pdf", async (q, r) => {
    clinicalReader(q.user);
    const p = await Prescription.findOne({ code: String(q.params.code) });
    check(p);
    const v = await Visit.exists({ ref: p.ref, ...scope(q.user) });
    check(v);
    const origin =
      process.env.APP_URL || q.protocol + "://" + q.get("host");
    await recordRead(q.user,p.ref,"pdf");
    r.attachment("prescription-" + p.code + ".pdf");
    prescriptionPdf(p, origin + "/verify/" + rxToken(p)).pipe(r);
  });

  // ----- Family members -----
  const relations = ["Child", "Parent", "Spouse", "Sibling", "Other"];
  api.post("/family", throttle, async (q, r) => {
    const u = q.user;
    check(u.role === "patient", "Only patient accounts have family members");
    if (q.body.remove) {
      const id = String(q.body.remove);
      check(
        !(await Visit.exists({
          patient: u.email,
          member: id,
          state: { $in: ["Pending", "Confirmed", "Waiting", "Consulting"] },
        })),
        "This person has an active visit. Cancel or finish it first.",
        409,
      );
      await User.updateOne({ _id: u.id }, { $pull: { family: { _id: id } } });
      return notify(r, { ok: true });
    }
    const name = typeof q.body.name === "string" ? q.body.name.trim() : "",
      relation = q.body.relation,
      born = Number(q.body.born);
    const year = new Date().getUTCFullYear();
    check(
      name.length > 1 &&
        name.length < 60 &&
        relations.includes(relation) &&
        Number.isInteger(born) &&
        born >= year - 120 &&
        born <= year,
      "Enter a name, relation and birth year",
      400,
    );
    const updated = await User.findOneAndUpdate(
      { _id: u.id, "family.9": { $exists: false } },
      { $push: { family: { name, relation, born } } },
      { new: true },
    );
    check(updated, "You can add up to 10 family members", 409);
    notify(r, { ok: true, family: updated.family });
  });

  // ----- Feedback -----
  api.post("/feedback/:ref", throttle, async (q, r) => {
    const u = q.user;
    check(u.role === "patient", "Only the patient can leave feedback");
    const v = await Visit.findOne({ ref: String(q.params.ref), patient: u.email });
    check(v, "Visit not found", 404);
    check(
      ["Completed", "Paid"].includes(v.state),
      "Feedback opens after the consultation",
      409,
    );
    const rating = Number(q.body.rating),
      text = typeof q.body.text === "string" ? q.body.text.trim().slice(0, 500) : "";
    check(Number.isInteger(rating) && rating >= 1 && rating <= 5, "Choose 1–5 stars", 400);
    check(!(await Feedback.exists({ ref: v.ref })), "Feedback already sent", 409);
    const result = classify(text, rating);
    await Feedback.create({
      ref: v.ref,
      patient: v.patient,
      doctor: v.doctor,
      provider: v.provider,
      department: v.department,
      date: v.date,
      rating,
      text,
      ...result,
    });
    if (result.complaint)
      await Task.create({
        title: (
          "Complaint · " +
          v.ref +
          " · " +
          v.provider +
          (result.topics.length ? " · " + result.topics.join(", ") : "")
        ).slice(0, 120),
        priority: "Urgent",
        state: "Open",
        log: ["Opened automatically from patient feedback " + new Date().toISOString()],
      });
    notify(r, { ok: true, ...result });
  });
}
