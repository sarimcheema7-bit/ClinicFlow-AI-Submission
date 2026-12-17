import React, { useState } from "react";
import { CalendarDays, Clock, ChevronRight } from "lucide-react";
import { day } from "./domain";
import { getLang, t } from "./i18n";
import "./welcome.css";

export default function Openings({ docs, Availability, pick, help }) {
  const [offset, choose] = useState(1);
  const ur = getLang() === "ur",
    w = (a, b) => (ur ? b : a);
  const dates = Array.from({ length: 7 }, (_, i) => day(i));
  return (
    <>
      {docs.length > 0 && (
        <section className="wrap openings" id="openings">
          <div className="openingHead">
            <div>
              <small>
                <CalendarDays /> {w("APPOINTMENTS", "ملاقاتیں")}
              </small>
              <h2>{w("Choose a time to visit", "ملاقات کا وقت منتخب کریں")}</h2>
            </div>
            <span>
              <Clock />{" "}
              {w(
                "30-minute visits · Islamabad time",
                "۳۰ منٹ کی ملاقات · اسلام آباد کا وقت",
              )}
            </span>
          </div>
          <div
            className="dateRow"
            role="group"
            aria-label={t("Appointment date")}
          >
            {dates.map((date, i) => {
              const d = new Date(date + "T12:00Z");
              const format = (opts) =>
                d.toLocaleDateString(ur ? "ur-PK" : "en-GB", opts);
              return (
                <button
                  key={date}
                  aria-pressed={i === offset}
                  onClick={() => choose(i)}
                >
                  <span>
                    {i === 0 ? w("Today", "آج") : format({ weekday: "short" })}
                  </span>
                  <b>{format({ day: "numeric", month: "short" })}</b>
                </button>
              );
            })}
          </div>
          <div className="roster" aria-live="polite">
            {docs.slice(0, 3).map((d) => (
              <Availability
                compact
                key={d.id + "-" + dates[offset]}
                d={d}
                when={dates[offset]}
                pick={pick}
              />
            ))}
          </div>
          <p>
            {w(
              "Times may change. Sign in to request a visit. Reception confirms your booking.",
              "وقت تبدیل ہو سکتا ہے۔ درخواست کے لیے سائن ان کریں۔ استقبالیہ بکنگ کی تصدیق کرے گا۔",
            )}
          </p>
        </section>
      )}
      <section className="wrap questions">
        <div>
          <h2>{w("Before your visit", "ملاقات سے پہلے")}</h2>
          <button onClick={help}>
            {t("Ask the front desk")} <ChevronRight />
          </button>
        </div>
        <div>
          {[
            [
              w("When is my booking confirmed?", "بکنگ کب پکی ہوگی؟"),
              w(
                "After you send a request, reception reviews it. Open My visits and look for Confirmed before travelling.",
                "درخواست کے بعد استقبالیہ جائزہ لیتا ہے۔ آنے سے پہلے میری ملاقاتیں میں تصدیق دیکھیں۔",
              ),
            ],
            [
              w("What should I bring?", "کیا ساتھ لانا ہے؟"),
              w(
                "Open your confirmed visit and show the QR pass at reception. After check-in, follow your queue position in My visits.",
                "تصدیق شدہ ملاقات کا کیو آر پاس استقبالیہ پر دکھائیں۔ پھر میری ملاقاتیں میں اپنی باری دیکھیں۔",
              ),
            ],
            [
              w("Where can I see the fee?", "فیس کہاں نظر آئے گی؟"),
              w(
                "Each doctor’s consultation fee is shown in PKR before you choose a time. After the visit, open Invoices for your PDF.",
                "وقت منتخب کرنے سے پہلے ڈاکٹر کی فیس روپے میں دیکھیں۔ ملاقات کے بعد رسید کھولیں۔",
              ),
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
