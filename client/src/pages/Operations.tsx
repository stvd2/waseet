import { FormEvent, useState } from "react";
import { policies, customerGuides } from "../storefront/policies.js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import "./operations.css";

export const tabs = [
  "طلبات العيّنات",
  "طلبات الشراء",
  "الشكاوى",
  "الأقسام",
  "إضافة سلعة",
  "الأسعار والخصومات",
  "أكواد الخصم",
  "البنود",
  "التجار",
  "مساعد الإدارة",
];
const stages = [
  "تم تأكيد الطلب",
  "قيد التجهيز",
  "بانتظار المندوب",
  "استلم المندوب الطرد",
  "في الطريق",
  "خرج للتوصيل",
  "تم التسليم",
  "مكتمل",
];
export type Sale = {
  id: string | number;
  step: number;
  city?: string;
  created_at: string;
  issue?: string | null;
  response?: string;
  resolved?: boolean;
  amount?: { total: number; discount?: number; coupon?: string };
  items: { title?: string; qty: number; price: number; size: string }[];
};
type Coupon = {
  code: string;
  percent: number;
  expiry: string;
  active: boolean;
};
type Clause = [string, string];
export type Ops = {
  orders: Sale[];
  merchants: { login: string; active: boolean; name: string; id: string }[];
  coupons: Coupon[];
  terms: { topic: string; sections: Clause[] }[];
};
export type Save = (path: string, data: unknown) => Promise<boolean>;
export const send = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch("/api/" + path, { ...init, cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw Error(data?.error || "تعذّر الاتصال بالخادم");
  return data;
}
export function Sales({
  orders,
  support = false,
  save,
}: {
  orders: Sale[];
  support?: boolean;
  save?: Save;
}) {
  const [q, filter] = useState("");
  const list = orders.filter(
    o =>
      (!support || o.issue) &&
      [o.id, o.city, o.issue, ...o.items.map(i => i.title)]
        .join(" ")
        .includes(q.trim())
  );
  return (
    <section className="desk">
      <h2>
        {support ? "شكاوى العملاء" : "متابعة الطلبات"} · {list.length}
      </h2>
      <p>الدفع والشحن تجريبيان. لا يتم تحصيل مبالغ أو إنشاء شحنات فعلية.</p>
      <Input
        placeholder="بحث برقم الطلب أو السلعة"
        value={q}
        onChange={e => filter(e.target.value)}
      />
      {!list.length && <p>لا توجد نتائج.</p>}
      {list.map(o => (
        <article key={o.id}>
          <div className="deskLine">
            <b>
              طلب #{o.id} · {stages[o.step]}
            </b>
            <span>
              {new Date(o.created_at).toLocaleDateString("ar-SA-u-ca-gregory")}{" "}
              {o.city}
            </span>
          </div>
          {o.items.map((i, n) => (
            <div key={n} className="deskLine">
              <span>
                {i.title} {i.size} × {i.qty}
              </span>
              <b>{(i.price * i.qty).toFixed(2)} ر.س</b>
            </div>
          ))}
          {o.amount && (
            <p>
              {o.amount.coupon && (
                <>
                  خصم {o.amount.coupon} بقيمة {o.amount.discount} ر.س ·{" "}
                </>
              )}
              الإجمالي {o.amount.total} ر.س
            </p>
          )}
          {save && o.issue && (
            <p>
              <b>{o.resolved ? "شكوى مغلقة" : "شكوى مفتوحة"} · </b>
              {o.issue}
            </p>
          )}
          {save && support && (
            <form
              key={o.response}
              onSubmit={e => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save("support", {
                  id: o.id,
                  issue: o.issue,
                  response: f.get("answer"),
                  resolved: f.has("closed"),
                });
              }}
            >
              <label>
                رد الإدارة الظاهر للعميل
                <textarea
                  name="answer"
                  required
                  maxLength={1500}
                  defaultValue={o.response}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  name="closed"
                  defaultChecked={o.resolved}
                />{" "}
                إغلاق الشكوى بعد الرد
              </label>
              <Button>حفظ الرد</Button>
            </form>
          )}
          {save && !support && o.step < 7 && (
            <Button
              disabled={!!o.issue && !o.resolved}
              onClick={() => void save("order", { id: o.id, step: o.step })}
            >
              نقل إلى «{stages[o.step + 1]}»
            </Button>
          )}
        </article>
      ))}
    </section>
  );
}
const topics = {
  protect: "حماية المشتري",
  return: "الإرجاع والاسترداد",
  seller: "اتفاقية البائع",
  ship: "الشحن والتوصيل",
  about: "من نحن",
};
type Topic = keyof typeof topics;
function defaults(k: Topic): Clause[] {
  if (k === "protect" || k === "return")
    return customerGuides[k].slice(2) as Clause[];
  return policies[k]
    .slice(1)
    .map((s: string, i: number) => ["البند " + (i + 1), s]);
}
function Editor({
  initial,
  save,
  topic,
}: {
  initial: Clause[];
  save: Save;
  topic: Topic;
}) {
  const [parts, set] = useState(initial);
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        void save("terms", { topic, sections: parts });
      }}
    >
      {parts.map(([title, text], i) => (
        <article key={i}>
          <label>
            عنوان البند {i + 1}
            <Input
              required
              maxLength={120}
              value={title}
              onChange={e =>
                set(parts.map((v, n) => (n === i ? [e.target.value, text] : v)))
              }
            />
          </label>
          <label>
            النص
            <textarea
              required
              maxLength={3000}
              value={text}
              onChange={e =>
                set(
                  parts.map((v, n) => (n === i ? [title, e.target.value] : v))
                )
              }
            />
          </label>
          {parts.length > 1 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => set(parts.filter((_, n) => i !== n))}
            >
              إزالة من المسودة
            </Button>
          )}
        </article>
      ))}
      <div className="deskLine">
        <Button
          type="button"
          variant="outline"
          disabled={parts.length >= 50}
          onClick={() => set([...parts, ["", ""]])}
        >
          إضافة بند
        </Button>
        <Button>نشر البنود في المتجر</Button>
      </div>
    </form>
  );
}
export function OpsPanel({
  tab,
  data,
  save,
  newSamples,
}: {
  tab: number;
  data: Ops;
  save: Save;
  newSamples: number;
}) {
  const [topic, choose] = useState<Topic>("protect"),
    [coupon, edit] = useState<Coupon>(),
    [advice, answer] = useState(""),
    [waiting, wait] = useState(false);
  async function analyze() {
    wait(true);
    answer("");
    try {
      answer(
        (await request<{ advice: string }>("admin/advice", send({}))).advice
      );
    } catch (e) {
      answer((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const ok =
      tab === 8
        ? await save("merchants", fields)
        : await save("coupons", {
            ...fields,
            percent: Number(fields.percent),
            active: true,
          });
    if (ok) {
      form.reset();
      edit(undefined);
    }
  }
  if (tab === 1 || tab === 2)
    return <Sales orders={data.orders} support={tab === 2} save={save} />;
  return (
    <section className="desk">
      <h2>{tabs[tab]}</h2>
      {tab === 6 && (
        <>
          <p>
            يُطبّق الكود على قيمة السلع بعد تخفيض السعر. ينتهي بنهاية اليوم
            المحدد بتوقيت الرياض.
          </p>
          <form onSubmit={submit} key={coupon?.code ?? "add"}>
            <label>
              الكود بالإنجليزية
              <Input
                required
                name="code"
                dir="ltr"
                pattern="[A-Za-z0-9_\-]{3,24}"
                defaultValue={coupon?.code}
              />
            </label>
            <label>
              نسبة الخصم من ١ إلى ٩٥٪
              <Input
                required
                type="number"
                name="percent"
                min={1}
                max={95}
                defaultValue={coupon?.percent}
              />
            </label>
            <label>
              صالح حتى
              <Input
                required
                type="date"
                name="expiry"
                defaultValue={coupon?.expiry}
              />
            </label>
            <Button>حفظ وتفعيل</Button>
          </form>
          {data.coupons.map(c => (
            <article key={c.code} className="deskLine">
              <b>
                {c.code} · {c.percent}% · {c.expiry}
              </b>
              <Button variant="outline" onClick={() => edit(c)}>
                تعديل
              </Button>
              <Button
                onClick={() =>
                  void save("coupons", { ...c, active: !c.active })
                }
              >
                {c.active ? "تعطيل" : "تفعيل"}
              </Button>
            </article>
          ))}
        </>
      )}
      {tab === 7 && (
        <>
          <p>تُنشر التعديلات في صفحات المتجر. ملف PDF نسخة ثابتة مستقلة.</p>
          <select
            aria-label="الوثيقة"
            value={topic}
            onChange={e => choose(e.target.value as Topic)}
          >
            {Object.entries(topics).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <Editor
            key={topic}
            topic={topic}
            initial={
              data.terms.find(t => t.topic === topic)?.sections ??
              defaults(topic)
            }
            save={save}
          />
        </>
      )}
      {tab === 8 && (
        <>
          <a href="/merchant">فتح بوابة التاجر</a>
          <form onSubmit={submit}>
            <label>
              اسم المتجر الظاهر
              <Input required name="name" minLength={2} maxLength={150} />
            </label>
            <label>
              معرّف دخول التاجر بالإنجليزية
              <Input
                required
                name="login"
                pattern="[a-zA-Z0-9_\-]{3,40}"
                autoComplete="off"
                dir="ltr"
              />
            </label>
            <label>
              كلمة مرور خاصة بالتاجر من ١٦ حرفًا على الأقل
              <Input
                required
                name="password"
                type="password"
                minLength={16}
                maxLength={128}
                autoComplete="new-password"
              />
            </label>
            <Button>إنشاء حساب تاجر</Button>
          </form>
          {data.merchants.map(m => (
            <article key={m.id} className="deskLine">
              <b>
                {m.name} · {m.login}
              </b>
              <Button
                variant="outline"
                onClick={() =>
                  void save("merchant-status", { id: m.id, active: !m.active })
                }
              >
                {m.active ? "إيقاف الدخول" : "تفعيل الدخول"}
              </Button>
            </article>
          ))}
        </>
      )}
      {tab === 9 && (
        <>
          <p>
            عيّنات جديدة {newSamples} · شكاوى مفتوحة{" "}
            {data.orders.filter(o => o.issue && !o.resolved).length} · طلبات غير
            مكتملة {data.orders.filter(o => o.step < 7).length}
          </p>
          <p>
            عند الضغط تُرسل أعداد مجمّعة فقط إلى نموذج مجاني عبر OpenRouter.
            يوصي بأولويات العمل وتبقى الموافقة والتنفيذ لك.
          </p>
          <Button disabled={waiting} onClick={analyze}>
            {waiting ? "جارٍ التحليل…" : "تحليل أولويات اليوم"}
          </Button>
          {advice && (
            <article role="status" className="whitespace-pre-wrap">
              {advice}
            </article>
          )}
        </>
      )}
    </section>
  );
}
