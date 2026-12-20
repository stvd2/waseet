import { useMemo, useState } from "react";
import { products } from "@/lib/catalog";
// @ts-expect-error plain JS inventory shared with the storefront
import { catalog } from "@/storefront/inventory.js";
// @ts-expect-error plain JS module shared with the storefront
import { loadAdmin, saveAdmin } from "@/storefront/admin.js";

const BASE_CATS = ["إلكترونيات","الجوالات","الأحذية","العطور","الحقائب","الساعات","المنزل","أزياء رجالية","الرياضة","الجمال","أزياء نسائية","ملابس أطفال"];

type Admin = {
  hiddenCats: number[];
  extraCats: string[];
  overrides: Record<string, { title?: string; price?: number; before?: number; image?: string; hidden?: boolean }>;
  extraProducts: { title: string; brand: string; price: number; before: number; cat: number; image: string; hidden?: boolean }[];
};

const baseProducts = [
  ...catalog.map((entry: unknown[], id: number) => ({ id, title: String(entry[2]), price: Number(entry[3]), before: Number(entry[4]), cat: Number(entry[5]) })),
  ...products.map((p, i) => ({ id: 45 + i, title: p.name, price: p.price, before: p.was ?? p.price, cat: [11,11,10,10,10,10,7,2,2,2][i] })),
];

export default function AdminPage() {
  const [admin, setAdmin] = useState<Admin>(() => loadAdmin());
  const [query, setQuery] = useState("");
  const [newCat, setNewCat] = useState("");
  const [draft, setDraft] = useState({ title: "", brand: "", price: "", before: "", cat: 10, image: "" });
  const cats = [...BASE_CATS, ...admin.extraCats];

  const update = (next: Admin) => { setAdmin(next); saveAdmin(next); };
  const shown = useMemo(
    () => baseProducts.filter(p => !query || p.title.includes(query)).slice(0, 30),
    [query]
  );

  const setOverride = (id: number, change: Admin["overrides"][string]) =>
    update({ ...admin, overrides: { ...admin.overrides, [id]: { ...admin.overrides[id], ...change } } });

  const readImage = (file: File, done: (dataUrl: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <main dir="rtl" lang="ar" style={{ maxWidth: 900, margin: "0 auto", padding: 20, fontFamily: "inherit" }}>
      <h1>لوحة إدارة نسج</h1>
      <p>التعديلات تُحفظ في هذا المتصفح وتظهر في المتجر فورًا. نقلها لقاعدة البيانات خطوة لاحقة حتى تظهر لكل الزوار من أي جهاز.</p>

      <h2>الأقسام</h2>
      {cats.map((name, i) => (
        <label key={i} style={{ display: "flex", gap: 8, padding: 6 }}>
          <input
            type="checkbox"
            checked={!admin.hiddenCats.includes(i)}
            onChange={e =>
              update({ ...admin, hiddenCats: e.target.checked ? admin.hiddenCats.filter(c => c !== i) : [...admin.hiddenCats, i] })
            }
          />
          {name} {admin.hiddenCats.includes(i) ? "(مخفي)" : ""}
        </label>
      ))}
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <input value={newCat} onChange={e => setNewCat(e.target.value)} placeholder="قسم جديد" />
        <button onClick={() => { if (newCat.trim()) { update({ ...admin, extraCats: [...admin.extraCats, newCat.trim()] }); setNewCat(""); } }}>
          إضافة قسم
        </button>
      </div>

      <h2>إضافة منتج</h2>
      <div style={{ display: "grid", gap: 8 }}>
        <input placeholder="اسم المنتج" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
        <input placeholder="المتجر / الماركة" value={draft.brand} onChange={e => setDraft({ ...draft, brand: e.target.value })} />
        <input placeholder="السعر" type="number" value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })} />
        <input placeholder="السعر قبل العرض (اختياري)" type="number" value={draft.before} onChange={e => setDraft({ ...draft, before: e.target.value })} />
        <select value={draft.cat} onChange={e => setDraft({ ...draft, cat: Number(e.target.value) })}>
          {cats.map((name, i) => <option key={i} value={i}>{name}</option>)}
        </select>
        <input placeholder="رابط صورة" value={draft.image.startsWith("data:") ? "" : draft.image} onChange={e => setDraft({ ...draft, image: e.target.value })} />
        <label>أو ارفع صورة <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && readImage(e.target.files[0], image => setDraft(d => ({ ...d, image })))} /></label>
        {draft.image && <img src={draft.image} alt="" style={{ width: 120 }} />}
        <button onClick={() => {
          if (!draft.title.trim() || !(Number(draft.price) > 0)) return;
          update({ ...admin, extraProducts: [...admin.extraProducts, { title: draft.title.trim(), brand: draft.brand.trim(), price: Number(draft.price), before: Number(draft.before) || Number(draft.price), cat: draft.cat, image: draft.image }] });
          setDraft({ title: "", brand: "", price: "", before: "", cat: 10, image: "" });
        }}>إضافة المنتج</button>
      </div>

      {admin.extraProducts.length > 0 && (
        <>
          <h2>منتجات أضفتها</h2>
          {admin.extraProducts.map((p, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: 6 }}>
              {p.image && <img src={p.image} alt="" style={{ width: 48 }} />}
              <span style={{ flex: 1 }}>{p.title} — {p.price} ر.س — {cats[p.cat]}</span>
              <button onClick={() => update({ ...admin, extraProducts: admin.extraProducts.map((x, j) => j === i ? { ...x, hidden: !x.hidden } : x) })}>
                {p.hidden ? "إظهار" : "إخفاء"}
              </button>
              <button onClick={() => update({ ...admin, extraProducts: admin.extraProducts.filter((_, j) => j !== i) })}>حذف</button>
            </div>
          ))}
        </>
      )}

      <h2>تعديل منتجات المتجر</h2>
      <input placeholder="ابحث عن منتج" value={query} onChange={e => setQuery(e.target.value)} style={{ width: "100%", padding: 8 }} />
      {shown.map(p => {
        const change = admin.overrides[p.id] ?? {};
        return (
          <div key={p.id} style={{ display: "grid", gap: 6, padding: 10, borderBottom: "1px solid #ddd" }}>
            <b>{change.title ?? p.title}</b>
            <span>{cats[p.cat]}</span>
            <label>السعر <input type="number" defaultValue={change.price ?? p.price} onBlur={e => setOverride(p.id, { price: Number(e.target.value) })} /></label>
            <label>قبل العرض <input type="number" defaultValue={change.before ?? p.before} onBlur={e => setOverride(p.id, { before: Number(e.target.value) })} /></label>
            <label>رابط صورة جديدة <input defaultValue={change.image?.startsWith("data:") ? "" : change.image ?? ""} onBlur={e => setOverride(p.id, { image: e.target.value })} /></label>
            <label>أو ارفع صورة <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && readImage(e.target.files[0], image => setOverride(p.id, { image }))} /></label>
            <label><input type="checkbox" checked={Boolean(change.hidden)} onChange={e => setOverride(p.id, { hidden: e.target.checked })} /> إخفاء المنتج</label>
          </div>
        );
      })}
      <p><a href="/">عودة للمتجر</a></p>
    </main>
  );
}
