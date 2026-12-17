import { createHmac } from "node:crypto";
import QR from "qrcode";
import { User, Visit, Doctor, hash } from "./db.js";
import { day, checkInOpen } from "./domain.js";
export function ticket(v) {
  return (
    v.ref +
    "." +
    createHmac("sha256", process.env.SECRET)
      .update(["checkin", v._id, v.revision, v.date, v.time].join(":"))
      .digest("base64url")
  );
}
export const queueNumber = (v) => "T-" + v.ref.slice(3);
async function nextDoctorId() {
  const counters = Doctor.db.collection("counters");
  const highest = (await Doctor.findOne().sort({ id: -1 }))?.id ?? -1;
  await counters.updateOne(
    { _id: "providers" },
    { $max: { value: highest } },
    { upsert: true },
  );
  return (
    await counters.findOneAndUpdate(
      { _id: "providers" },
      { $inc: { value: 1 } },
      { returnDocument: "after" },
    )
  ).value;
}
export function operations(
  api,
  {
    check,
    desk,
    notify,
    audit,
    scope,
    demo = false,
    throttle = (q, r, n) => n(),
    checkedIn = async () => {},
  },
) {
  api.get("/pass/:ref", async (q, r) => {
    const v = await Visit.findOne({
      ...scope(q.user),
      ref: q.params.ref,
      state: "Confirmed",
    });
    check(v && (desk(q.user) || q.user.role === "patient"));
    r.type("png").send(await QR.toBuffer(ticket(v), { width: 340, margin: 3 }));
  });
  api.post("/scan", throttle, async (q, r) => {
    check(desk(q.user));
    const code = String(q.body.code);
    const v = await Visit.findOne({
      ref: code.split(".")[0],
      state: "Confirmed",
    });
    check(
      v && ticket(v) === code,
      "Invalid, expired or already used pass",
      409,
    );
    check(
      demo || checkInOpen(v.date),
      "This pass is valid only on the visit date",
      409,
    );
    if (!q.body.confirm)
      return r.json({
        ref: v.ref,
        name: v.name,
        provider: v.provider,
        date: v.date,
        time: v.time,
      });
    check(q.body.confirm === v.ref);
    const updated = await Visit.findOneAndUpdate(
      { _id: v.id, revision: v.revision, state: "Confirmed" },
      {
        $set: { state: "Waiting", queued: new Date() },
        $inc: { revision: 1 },
        $push: { history: audit("Waiting", q.user, "QR check-in") },
      },
    );
    check(updated, "Pass has already been used", 409);
    await checkedIn(v);
    notify(r, { ref: v.ref });
  });
  api.get("/directory", async (q, r) => {
    check(q.user.role === "admin");
    r.json({
      users: await User.find({}, "email name role doctor disabled").sort({
        role: 1,
        name: 1,
      }),
      providers: await Doctor.find().sort({ id: 1 }),
    });
  });
  api.post("/directory", async (q, r) => {
    check(q.user.role === "admin");
    const { id, role, department, fee, disabled, password } = q.body;
    const name = String(q.body.name || "").trim(),
      email = String(q.body.email || "")
        .toLowerCase()
        .trim();
    check(
      name.length > 1 &&
        name.length < 60 &&
        ["doctor", "reception", "patient"].includes(role) &&
        typeof disabled === "boolean",
      "Invalid account details",
      400,
    );
    const existing = id ? await User.findById(String(id)) : null;
    check(
      !id || (existing && existing.role === role && existing.email === email),
      "Role and email cannot be changed",
      400,
    );
    if (!existing)
      check(
        /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]+$/.test(email) &&
          !email.endsWith("@demo.test") &&
          typeof password === "string" &&
          password.length >= 8 &&
          password.length <= 100,
        "Enter a valid email and a password of 8–100 characters",
        400,
      );
    if (disabled && existing) {
      const query =
        role === "doctor" ? { doctor: existing.doctor } : { patient: email };
      check(
        !(await Visit.exists({
          ...query,
          state: { $in: ["Pending", "Confirmed", "Waiting", "Consulting"] },
        })),
        "Resolve active visits before archiving",
        409,
      );
    }
    if (role === "doctor")
      check(
        typeof department === "string" &&
          department.trim().length > 1 &&
          department.length < 50 &&
          Number.isSafeInteger(fee) &&
          fee > 0 &&
          fee < 1000000,
        "Enter department and whole PKR fee",
        400,
      );
    const doctor =
      role === "doctor"
        ? (existing?.doctor ?? (await nextDoctorId()))
        : undefined;
    const record =
      existing || new User({ email, role, doctor, hash: hash(password) });
    record.name = name;
    record.disabled = disabled;
    if (disabled) record.version++;
    await record.save();
    if (role === "doctor")
      await Doctor.updateOne(
        { id: doctor },
        { $set: { name, department: department.trim(), fee, disabled } },
        { upsert: true },
      );
    notify(r, { ok: true });
  });
}
