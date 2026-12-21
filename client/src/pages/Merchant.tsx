import { FormEvent, useEffect, useState } from "react";
import { request, Sale, Sales, send } from "./Operations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cloud } from "../storefront/cloud";
type Listing = {
  id: number;
  title: string;
  image: string;
  category: number;
  price: number;
  before: number | null;
  visible: boolean;
};
type Dashboard = {
  name: string;
  products: Listing[];
  categories: { id: number; name: string }[];
  orders: Sale[];
};
export default function Merchant() {
  const [data, set] = useState<Dashboard | null>(null),
    [pending, wait] = useState(true),
    [message, report] = useState(""),
    [tab, choose] = useState(0),
    [draft, edit] = useState<Listing>(),
    [purchases, show] = useState<Sale[]>([]);
  async function refresh() {
    set(await request<Dashboard>("merchant/dashboard"));
  }
  useEffect(() => {
    void refresh()
      .catch(() => set(null))
      .finally(() => wait(false));
  }, []);
  async function run(task: () => Promise<void>) {
    wait(true);
    report("");
    try {
      await task();
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function open(i: number) {
    choose(i);
    edit(undefined);
    report("");
    if (i === 3)
      await run(async () => {
        show((await cloud.restore())?.orders ?? []);
      });
  }
  function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const credentials = Object.fromEntries(new FormData(e.currentTarget));
    void run(async () => {
      await request("merchant/login", send(credentials));
      await refresh();
    });
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      const file = f.get("file") as File;
      let image = String(f.get("image") || "").trim();
      if (file?.size) {
        if (file.size > 2097152)
          throw Error("استخدم صورة بحجم ٢ ميغابايت أو أقل");
        image = (
          await request<{ url: string }>("merchant/images", {
            method: "POST",
            headers: { "Content-Type": file.type },
            body: file,
          })
        ).url;
      }
      if (!image) throw Error("اختر صورة أو أدخل رابطها");
      await request(
        "merchant/product",
        send({
          id: draft?.id,
          title: f.get("title"),
          category: Number(f.get("category")),
          price: Number(f.get("price")),
          before: f.get("before") ? Number(f.get("before")) : null,
          image,
        })
      );
      await refresh();
      choose(0);
      edit(undefined);
      report("تم حفظ السلعة");
    });
  }
  function logout() {
    void run(async () => {
      await request("merchant/logout", send({}));
      set(null);
      choose(0);
      edit(undefined);
      show([]);
    });
  }
  return (
    <main
      dir="rtl"
      lang="ar"
      className="bg-slate-50 min-h-screen py-6 px-4 text-slate-900"
    >
      <div
        className={
          data
            ? "mx-auto max-w-5xl space-y-5"
            : "mx-auto max-w-md space-y-4 pt-10"
        }
      >
        <div className="deskLine">
          <div className="flex items-center gap-3">
            <img
              src="/brand/nasj-512.png"
              className="size-20 object-contain"
              alt="نَسْج"
            />
            <div>
              <p className="text-emerald-800">بوابة التاجر</p>
              <h1 className="text-2xl font-bold">
                {data?.name || "تسجيل الدخول"}
              </h1>
            </div>
          </div>
          <a href="/" className="underline">
            عرض المتجر
          </a>
          {data && (
            <>
              <Button
                disabled={pending}
                onClick={() =>
                  void run(
                    tab === 3
                      ? async () => show((await cloud.restore())?.orders ?? [])
                      : refresh
                  )
                }
              >
                تحديث
              </Button>
              <Button variant="outline" disabled={pending} onClick={logout}>
                خروج
              </Button>
            </>
          )}
        </div>
        {message && (
          <p className="p-3 border rounded-lg bg-white" role="status">
            {message}
          </p>
        )}
        {!data ? (
          pending ? (
            <p>جارٍ التحقق…</p>
          ) : (
            <div className="desk">
              <p>استخدم الحساب الذي أنشأته لك إدارة نَسْج.</p>
              <form onSubmit={login}>
                <label>
                  معرّف التاجر
                  <Input
                    name="login"
                    autoComplete="username"
                    dir="ltr"
                    required
                  />
                </label>
                <label>
                  كلمة المرور
                  <Input
                    type="password"
                    name="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <Button>دخول التاجر</Button>
              </form>
            </div>
          )
        ) : (
          <>
            <nav aria-label="أدوات التاجر" className="opsTabs">
              {[
                "سلعي · " + data.products.length,
                "إضافة سلعة",
                "طلبات عملائي · " + data.orders.length,
                "مشترياتي",
              ].map((name, i) => (
                <button
                  key={i}
                  disabled={pending}
                  aria-pressed={tab === i}
                  onClick={() => void open(i)}
                >
                  {name}
                </button>
              ))}
            </nav>
            {tab === 0 && (
              <section className="desk">
                <h2>سلعي المعروضة والمخفية</h2>
                {!data.products.length && <p>أضف أول سلعة لعرضها في المتجر.</p>}
                {data.products.map(p => (
                  <article key={p.id} className="deskLine">
                    <img
                      alt=""
                      className="size-20 rounded-lg object-cover"
                      src={p.image}
                    />
                    <b>{p.title}</b>
                    <span>
                      {p.price} ر.س · {p.visible ? "ظاهرة" : "مخفية"}
                    </span>
                    <Button
                      onClick={() => {
                        edit(p);
                        choose(1);
                      }}
                    >
                      تعديل
                    </Button>
                  </article>
                ))}
              </section>
            )}
            {tab === 1 && (
              <section className="desk">
                <h2>{draft ? "تعديل السلعة" : "إضافة سلعة"}</h2>
                <form key={draft?.id ?? 0} onSubmit={save}>
                  <label>
                    اسم السلعة
                    <Input
                      required
                      minLength={2}
                      maxLength={150}
                      name="title"
                      defaultValue={draft?.title}
                    />
                  </label>
                  <label>
                    القسم
                    <select
                      name="category"
                      required
                      defaultValue={draft?.category}
                    >
                      {data.categories.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    السعر بالريال
                    <Input
                      required
                      min=".01"
                      step=".01"
                      type="number"
                      name="price"
                      defaultValue={draft?.price}
                    />
                  </label>
                  <label>
                    السعر قبل الخصم (اختياري)
                    <Input
                      type="number"
                      min=".01"
                      step=".01"
                      name="before"
                      defaultValue={draft?.before ?? ""}
                    />
                  </label>
                  <label>
                    رفع صورة حتى ٢ ميغابايت
                    <Input
                      name="file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                    />
                  </label>
                  <label>
                    أو رابط الصورة
                    <Input dir="ltr" name="image" defaultValue={draft?.image} />
                  </label>
                  <Button disabled={pending}>
                    {draft ? "حفظ التعديلات" : "نشر السلعة"}
                  </Button>
                </form>
              </section>
            )}
            {tab === 2 && <Sales orders={data.orders} />}
            {tab === 3 && (
              <>
                <p>
                  مشترياتك الشخصية مرتبطة بجلسة الضيف على هذا المتصفح. لا تظهر
                  في طلبات عملائك.
                </p>
                {!pending && <Sales orders={purchases} />}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
