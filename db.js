import mongoose from "mongoose";
import { randomUUID, scryptSync } from "node:crypto";
import { clinicians, day, times } from "./domain.js";
const { Schema, model } = mongoose;
export const User = model(
  "User",
  new Schema({
    disabled: { type: Boolean, default: false },
    name: String,
    email: { type: String, unique: true },
    hash: String,
    role: String,
    doctor: Number,
    version: { type: Number, default: 0 },
    reset: String,
    until: Date,
    // Relatives a patient books for (children, parents, spouse).
    family: [{ name: String, relation: String, born: Number }],
  }),
);
export function hash(password, salt = randomUUID()) {
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export const Doctor = model(
  "Doctor",
  new Schema({
    id: { type: Number, unique: true },
    disabled: { type: Boolean, default: false },
    name: String,
    fee: Number,
    department: String,
    off: [String],
  }),
);
const schema = new Schema(
  {
    ref: { type: String, unique: true },
    patient: String,
    name: String,
    date: String,
    time: String,
    doctor: Number,
    provider: String,
    fee: Number,
    department: String,
    state: String,
    active: Boolean,
    queued: Date,
    // Family member the account holder booked for (name is copied to `name`).
    member: String,
    relation: String,
    // Daily token number given at check-in (T-1, T-2, … per clinic day).
    number: Number,
    // Set once the "your turn is near" alert has been sent.
    alerted: Boolean,
    revision: { type: Number, default: 0 },
    history: [
      {
        state: String,
        actor: String,
        at: Date,
        note: String,
        delivery: String,
        attempts: { type: Number, default: 0 },
        retry: Date,
      },
    ],
  },
  { timestamps: true },
);
for (const field of ["doctor", "patient"])
  schema.index(
    { date: 1, time: 1, [field]: 1 },
    { unique: true, partialFilterExpression: { active: true } },
  );
schema.index(
  { doctor: 1 },
  { unique: true, partialFilterExpression: { state: "Consulting" } },
);
export const Visit = model("Visit", schema);
export const Support = model(
  "Support",
  new Schema({
    conversation: { type: Number, unique: true },
    human: Boolean,
    seen: [Number],
    // Last department or doctor the assistant answered about, for follow-ups.
    context: { department: String, doctor: Number },
  }),
);
// Successful clinical reads only. No medicine names, clinical notes or tokens.
export const PrescriptionAccess = model("PrescriptionAccess", new Schema({
  actor: {type: Schema.Types.ObjectId, required:true},
  role: {type:String, enum:["doctor","patient"],required:true},
  ref: {type:String,required:true},
  action: {type:String, enum:["list","pdf"],required:true},
  at: {type:Date, default:Date.now}
}));
export const Prescription = model(
  "Prescription",
  new Schema(
    {
      code: { type: String, unique: true },
      ref: String,
      doctor: Number,
      provider: String,
      department: String,
      patient: String,
      name: String,
      items: [
        { medicine: String, dose: String, frequency: String, days: Number },
      ],
      advice: String,
      revoked: { type: Boolean, default: false },
      checks: { type: Number, default: 0 },
    },
    { timestamps: true },
  ),
);
export const Feedback = model(
  "Feedback",
  new Schema(
    {
      ref: { type: String, unique: true },
      patient: String,
      doctor: Number,
      provider: String,
      department: String,
      date: String,
      rating: Number,
      text: String,
      sentiment: String,
      complaint: Boolean,
      topics: [String],
    },
    { timestamps: true },
  ),
);
export const reference = () => "CF-" + randomUUID().slice(0, 8).toUpperCase();
export const demoNames = [
  "Maya",
  "Hassan",
  "Zoya",
  "Rayan",
  "Alina",
  "Daniyal",
  "Fatima",
  "Hamza",
  "Nida",
  "Ali",
];
export async function seed() {
  await Promise.all([
    User.init(),
    Visit.init(),
    Doctor.init(),
    Support.init(),
    Prescription.init(),
    Feedback.init(),
  ]);
  if (process.env.VERCEL === "1") {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    if (!email || !/^\S+@\S+\.\S+$/.test(email))
      throw Error("Configure ADMIN_EMAIL");
    if (!(await User.exists({ role: "admin" }))) {
      const password = process.env.BOOTSTRAP_PASSWORD;
      if (!password || password.length < 20 || password.length > 100)
        throw Error("Set a temporary admin password of 20–100 characters");
      const admin = await User.findOneAndUpdate(
        { email },
        {
          $setOnInsert: {
            role: "admin",
            name: "Clinic administrator",
            hash: hash(password),
          },
        },
        { upsert: true, new: true },
      );
      if (admin.role !== "admin") throw Error("Admin address unavailable");
    }
    return;
  }
  for (const d of clinicians)
    await Doctor.updateOne({ id: d.id }, { $setOnInsert: d }, { upsert: true });
  if (
    process.env.DEMO !== "true" ||
    (await User.exists({ email: "admin@demo.test" }))
  )
    return;
  const patients = Array.from({ length: 30 }, (_, i) => ({
    role: "patient",
    name:
      demoNames[i % 10] + " " + ["Khan", "Noor", "Malik"][Math.floor(i / 10)],
    email: "patient" + i + "@demo.test",
  }));
  await User.insertMany([
    ...patients,
    ...clinicians.map((d) => ({
      role: "doctor",
      name: d.name,
      email: "doctor" + d.id + "@demo.test",
      doctor: d.id,
    })),
    { role: "reception", name: "Hira Ali", email: "reception@demo.test" },
    { role: "reception", name: "Zia Shah", email: "reception2@demo.test" },
    { role: "admin", name: "Clinic Admin", email: "admin@demo.test" },
  ]);
  for (let i = 0; i < 50; i++) {
    const d = clinicians[i % 8],
      p = patients[i % 30],
      date = day(i < 20 ? -1 - (i % 7) : i < 23 ? 0 : 1 + (i % 4)),
      time = times[Math.floor(i / 8)],
      state =
        i < 15
          ? "Paid"
          : i < 20
            ? "Completed"
            : i < 23
              ? "Waiting"
              : i % 2
                ? "Pending"
                : "Confirmed";
    const path = [
      "Pending",
      "Confirmed",
      "Waiting",
      "Consulting",
      "Completed",
      "Paid",
    ];
    const at = new Date(date + "T" + time + ":00+05:00");
    await Visit.create({
      ref: reference(),
      patient: p.email,
      name: p.name,
      date,
      time,
      doctor: d.id,
      provider: d.name,
      fee: d.fee,
      department: d.department,
      state,
      active: true,
      queued: state === "Waiting" ? new Date() : undefined,
      history: path.slice(0, path.indexOf(state) + 1).map((state) => ({
        state,
        at,
        actor: "Demo seed",
        delivery: "Sample",
      })),
    });
  }
}
