import {tabs,OpsPanel,send, type Ops} from "./Operations";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Category = { id: number; name: string; visible: boolean; sortOrder: number };
type Product = {
  id: number; categoryId: number; title: string; brand: string; seller: string;
  price: number; compareAtPrice: number | null; imageUrls: string[]; visible: boolean;
  searchKeywords: string; origin: string;
};
type SampleStatus = "new" | "contacted" | "fulfilled" | "cancelled";
type SampleRequest = {
  id: number; productId: number; productName: string; productImage: string; size: string; notes: string;
  designDescription?: string; designColor?: string; designPrimaryColor?: string; designFabric?: string; designOptions?: Record<string, string[]> | null;
  aiBrief?: string; designFileUrl?: string | null; designFileName?: string | null; designFileMime?: string | null;
  customerName: string; customerPhone: string; customerCity: string; status: SampleStatus; createdAt: string;
};
const designOptionLabels: Record<string, string> = {
  silhouette: "القَصّة", neckline: "الياقة", sleeves: "الأكمام", construction: "التشكيل والتفاصيل",
  closure: "الإغلاق", embellishment: "الزخرفة والتطريز", pattern: "النقشة والرسوم",
};
type NewProduct = { title: string; categoryId: string; price: string; compareAtPrice: string; imageUrl: string; searchKeywords: string };
type ProductDraft = { title?: string; price?: number | string; compareAtPrice?: number | string | null; imageUrl?: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: "include", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الطلب");
  return data as T;
}
const inputClass = "bg-white";

export default function Admin() {
  const [tab,select]=useState(0),[configured,configure]=useState(true);
  const [ops,setOps]=useState<Ops|null>(null);
  const [query,searchSample]=useState("");
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sampleRequests, setSampleRequests] = useState<SampleRequest[]>([]);
  const [categoryName, setCategoryName] = useState("");
  const [newProduct, setNewProduct] = useState<NewProduct>({ title: "", categoryId: "", price: "", compareAtPrice: "", imageUrl: "", searchKeywords: "" });
  const [drafts, setDrafts] = useState<Record<number, ProductDraft>>({});
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    const [nextCategories, nextProducts, nextSampleRequests] = await Promise.all([
      api<Category[]>("/admin/categories"), api<Product[]>("/admin/products"), api<SampleRequest[]>("/admin/sample-requests"),
    ]);
    setCategories(nextCategories);
    try{setOps(await api<Ops>("/admin/operations"))}catch{setOps(null)}
    setProducts(nextProducts);
    setSampleRequests(nextSampleRequests);
    setNewProduct(current => ({ ...current, categoryId: current.categoryId || String(nextCategories.find(item => item.visible)?.id ?? "") }));
    setDrafts(Object.fromEntries(nextProducts.map(item => [item.id, { title: item.title, price: item.price, compareAtPrice: item.compareAtPrice, imageUrl: item.imageUrls[0] ?? "" }])) as Record<number, ProductDraft>);
  }, []);

  useEffect(() => {
    api<{ authenticated: boolean;configured:boolean }>("/admin/session").then(result => {
      configure(result.configured!==false);setAuthenticated(result.authenticated);
      if (result.authenticated) void loadData().catch(cause => setError(cause instanceof Error ? cause.message : "تعذر تحميل البيانات"));
    }).catch(() => setAuthenticated(false));
  }, [loadData]);

  const run = async (action: () => Promise<void>, success?: string) => {
    setBusy(true); setError(""); setMessage("");
    try { await action(); if (success) setMessage(success); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "حدث خطأ غير متوقع"); }
    finally { setBusy(false); }
  };

  const login = async (event: FormEvent) => {
    event.preventDefault();
    await run(async () => {
      await api("/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      setAuthenticated(true); setPassword(""); await loadData();
    });
  };
  const logout = () => void run(async () => {
    await api("/admin/logout", { method: "POST" });
    setAuthenticated(false);setOps(null);setSampleRequests([]);select(0); setProducts([]); setCategories([]);
  });
  const addCategory = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api("/admin/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: categoryName }) });
      setCategoryName(""); await loadData();
    }, "تمت إضافة القسم");
  };
  const saveCategory = (category: Category, visible = category.visible, name = category.name) => void run(async () => {
    await api(`/admin/categories/${category.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visible, name }) });
    await loadData();
  }, "تم تحديث القسم");

  const uploadImage = async (file: File) => {
    const result = await api<{ url: string }>("/admin/images", {
      method: "POST", headers: { "Content-Type": file.type }, body: await file.arrayBuffer(),
    });
    return result.url;
  };
  const chooseNewImage = (file?: File) => {
    if (!file) return;
    if(file.size>2097152)return setError("استخدم صورة بحجم ٢ ميغابايت أو أقل");
    void run(async () => {
      const imageUrl = await uploadImage(file);
      setNewProduct(current => ({ ...current, imageUrl }));
    }, "تم رفع الصورة إلى التخزين المركزي");
  };
  const createProduct = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api("/admin/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        title: newProduct.title, categoryId: Number(newProduct.categoryId), price: Number(newProduct.price),
        compareAtPrice: newProduct.compareAtPrice ? Number(newProduct.compareAtPrice) : null,
        imageUrls: newProduct.imageUrl ? [newProduct.imageUrl] : [], searchKeywords: newProduct.searchKeywords,
      }) });
      setNewProduct(current => ({ ...current, title: "", price: "", compareAtPrice: "", imageUrl: "", searchKeywords: "" }));
      await loadData();
    }, "تمت إضافة المنتج");
  };
  const updateDraft = (id: number, key: keyof ProductDraft, value: string | number | null) => setDrafts(current => ({ ...current, [id]: { ...current[id], [key]: value } }));
  const saveProduct = (product: Product) => void run(async () => {
    const draft = drafts[product.id] ?? {};
    const price = Number(draft.price ?? product.price);
    const compareValue = draft.compareAtPrice === "" || draft.compareAtPrice == null ? null : Number(draft.compareAtPrice);
    await api(`/admin/products/${product.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      title: draft.title ?? product.title, price, compareAtPrice: compareValue,
      ...(draft.imageUrl&&draft.imageUrl!==product.imageUrls[0]?{imageUrls:[draft.imageUrl,...product.imageUrls.slice(1)]}:{}),
    }) });
    await loadData();
  }, "تم حفظ بيانات المنتج");
  const uploadProductImage = (product: Product, file?: File) => {
    if (!file) return;
    void run(async () => updateDraft(product.id, "imageUrl", await uploadImage(file)), "تم رفع الصورة؛ احفظي المنتج لتطبيقها");
  };
  const toggleProduct = (product: Product) => void run(async () => {
    await api(`/admin/products/${product.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visible: !product.visible }) });
    await loadData();
  }, product.visible ? "تم إخفاء المنتج دون حذفه" : "تمت إعادة إظهار المنتج");
  const updateSampleStatus = (request: SampleRequest, status: SampleStatus) => void run(async () => {
    await api(`/admin/sample-requests/${request.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
    });
    await loadData();
  }, "تم تحديث حالة طلب العينة");

  if (authenticated === null) return <main dir="rtl" className="grid min-h-screen place-items-center bg-slate-50 text-slate-700">جارٍ التحقق من جلسة المالك…</main>;
  if (!authenticated) return (
    <main dir="rtl" lang="ar" className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <form onSubmit={login} className="w-full max-w-md space-y-5 rounded-2xl border bg-white p-8 shadow-sm">
        <div><p className="text-sm font-semibold text-emerald-700">نَسْج · مساحة المالك</p><h1 className="mt-2 text-2xl font-bold text-slate-900">تسجيل دخول الإدارة</h1><p className="mt-2 text-sm text-slate-500">مساحة المالك الخاصة بالطلبات والمنتجات والتجار.</p></div>
        {!configured&&<p role="status" className="p-3 text-sm rounded-lg bg-amber-50">الدخول بانتظار استكمال إعدادات المالك في Vercel.</p>}
        <label className="block space-y-2 text-sm font-medium">كلمة مرور المالك<Input className={inputClass} type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <Button className="w-full" disabled={busy}>{busy ? "جارٍ التحقق…" : "دخول"}</Button>
        <a className="block text-center text-sm text-slate-500 hover:underline" href="/">العودة إلى المتجر</a>
      </form>
    </main>
  );

  const save=async(path:string,body:unknown)=>{
    if(busy)return false;
    let saved=false;
    await run(async()=>{
      await api("/admin/"+path,send(body));
      setOps(await api<Ops>("/admin/operations"));saved=true;
    },"تم الحفظ");
    return saved;
  };
  const fresh=sampleRequests.filter(r=>r.status==="new").length;
  const results=sampleRequests.filter(r=>[r.id,r.customerName,r.customerPhone,r.productName,r.customerCity].join(" ").includes(query.trim()));
  const visibleCategories = categories.filter(category => category.visible);
  const filteredProducts = products.filter(product => `${product.title} ${product.brand} ${product.searchKeywords}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  return (
    <main dir="rtl" lang="ar" className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b bg-white"><div className="mx-auto flex flex-wrap max-w-7xl items-center justify-between gap-4 px-4 py-5 sm:px-6"><div><p className="text-sm font-semibold text-emerald-700">نَسْج · لوحة المالك</p><h1 className="text-2xl font-bold">إدارة المتجر</h1></div><div className="flex flex-wrap gap-2"><Button disabled={busy} variant="outline" onClick={()=>void run(loadData,"تم التحديث")}>تحديث</Button><Button variant="outline" asChild><a href="/">عرض المتجر</a></Button><Button variant="outline" onClick={logout}>تسجيل الخروج</Button></div></div></header>
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <nav className="opsTabs" aria-label="إدارة المتجر">{tabs.map((t,i)=><button key={t} aria-pressed={i===tab} onClick={()=>{select(i);setError("");setMessage("")}}>{t}{i===0?" · "+fresh:i===2&&ops?" · "+ops.orders.filter(o=>o.issue&&!o.resolved).length:""}</button>)}</nav>
        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
        {[1,2,6,7,8,9].includes(tab)&&(ops?<fieldset disabled={busy}><OpsPanel key={tab} tab={tab} data={ops} save={save} newSamples={fresh}/></fieldset>:<p role="alert">تعذّر تحميل بيانات التشغيل. اضغط تحديث لإعادة المحاولة.</p>)}
        <section hidden={tab!==0} className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <div><h2 className="text-xl font-semibold">طلبات العينات ({sampleRequests.length})</h2><p className="mt-1 text-sm text-slate-500">الطلبات محفوظة مركزيًا؛ بيانات التواصل لا تظهر إلا بعد دخول المالك.</p></div>
          <Input placeholder="بحث بالاسم أو الجوال أو رقم الطلب" value={query} onChange={e=>searchSample(e.target.value)}/>
          {results.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">لا توجد طلبات مطابقة.</p> :
            <div className="grid gap-4 lg:grid-cols-2">{results.map(request => <article key={request.id} className="rounded-xl border p-4">
              <div className="flex items-start gap-3"><img src={request.productImage} alt="" className="h-16 w-16 rounded-lg border object-cover" /><div className="min-w-0 flex-1"><h3 className="font-semibold">{request.productName}</h3><p className="text-xs text-slate-500">طلب #{request.id} · {new Date(request.createdAt).toLocaleString("ar-SA")}</p><div className="mt-2 grid gap-1 text-sm sm:grid-cols-2"><p>المقاس المختار: <b>{request.size}</b></p>{request.designFabric && <p>نوع القماش: <b>{request.designFabric}</b></p>}</div></div></div>
              <div className="mt-3 grid gap-1 text-sm"><p>الاسم: <b>{request.customerName}</b></p><p>الهاتف: <a className="font-medium text-emerald-700 underline" href={`tel:${request.customerPhone}`} dir="ltr">{request.customerPhone}</a></p><p>المدينة: {request.customerCity}</p>{request.notes && <p className="whitespace-pre-wrap">ملاحظات إضافية: {request.notes}</p>}</div>
              <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
                {request.designDescription && <p className="whitespace-pre-wrap"><b>وصف التصميم:</b> {request.designDescription}</p>}
                {request.designPrimaryColor && <p><b>اللون الأساسي:</b> {request.designPrimaryColor}</p>}
                {request.designColor && <p><b>الألوان الإضافية والملاحظات:</b> {request.designColor}</p>}
                {request.designFabric && <p><b>الخامة:</b> {request.designFabric}</p>}
                {Object.entries(request.designOptions ?? {}).some(([, values]) => values.length > 0) && <div><b>خصائص التصميم:</b><ul className="mt-1 list-inside list-disc">{Object.entries(request.designOptions ?? {}).filter(([, values]) => values.length > 0).map(([key, values]) => <li key={key}>{designOptionLabels[key] ?? key}: {values.join("، ")}</li>)}</ul></div>}
                {request.aiBrief && <p className="whitespace-pre-wrap"><b>موجز مساعد للمصمم:</b> {request.aiBrief}</p>}
              </div>
              {request.designFileUrl && <div className="mt-3 rounded-lg border p-3 text-sm"><p className="font-medium">مرفق التصميم الخاص: {request.designFileName || "ملف مرجعي"}</p>{request.designFileMime?.startsWith("image/") && <a href={request.designFileUrl} target="_blank" rel="noreferrer"><img src={request.designFileUrl} alt="المرفق المرجعي لطلب العينة" loading="lazy" className="mt-2 max-h-64 max-w-full rounded-lg border object-contain" /></a>}<a className="mt-2 inline-block font-medium text-emerald-700 underline" href={request.designFileUrl} target="_blank" rel="noreferrer">{request.designFileMime === "application/pdf" ? "فتح ملف PDF" : "فتح المرفق"}</a></div>}
              <label className="mt-4 flex items-center gap-3 text-sm">حالة المتابعة<select disabled={busy} value={request.status} onChange={event => updateSampleStatus(request, event.target.value as SampleStatus)} className="h-9 rounded-md border bg-white px-3"><option value="new">جديد</option><option value="contacted">تم التواصل</option><option value="fulfilled">مكتمل</option><option value="cancelled">ملغي</option></select></label>
            </article>)}</div>}
        </section>
        <section hidden={tab!==3} className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5"><h2 className="text-xl font-semibold">الأقسام</h2><p className="mt-1 text-sm text-slate-500">الإخفاء لا يحذف القسم أو منتجاته؛ ويمكن إظهاره لاحقًا.</p></div>
          <form onSubmit={addCategory} className="mb-5 flex flex-col gap-3 sm:flex-row"><Input className={inputClass} required maxLength={120} placeholder="اسم القسم الجديد" value={categoryName} onChange={event => setCategoryName(event.target.value)} /><Button disabled={busy}>إضافة قسم</Button></form>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{categories.map(category => <div key={category.id} className="flex items-center justify-between gap-3 rounded-xl border p-4"><div><form key={category.name} className="flex gap-1" onSubmit={e=>{e.preventDefault();saveCategory(category,category.visible,String(new FormData(e.currentTarget).get("name")))}}><Input aria-label="اسم القسم" name="name" defaultValue={category.name} required maxLength={120}/><Button disabled={busy} size="sm">حفظ</Button></form><p className="text-xs text-slate-500">{category.visible ? "ظاهر للزوار" : "مخفي"}</p></div><Button variant="outline" size="sm" disabled={busy} onClick={() => saveCategory(category, !category.visible)}>{category.visible ? "إخفاء" : "إظهار"}</Button></div>)}</div>
        </section>
        <section hidden={tab!==4} className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5"><h2 className="text-xl font-semibold">إضافة منتج</h2><p className="mt-1 text-sm text-slate-500">ارفع صورة المنتج أو الصق رابط صورة آمنًا. أدخل السعر السابق لإظهار الخصم.</p></div>
          <form onSubmit={createProduct} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-2 text-sm">اسم المنتج<Input className={inputClass} required maxLength={240} value={newProduct.title} onChange={event => setNewProduct({ ...newProduct, title: event.target.value })} /></label>
            <label className="space-y-2 text-sm">القسم<select required value={newProduct.categoryId} onChange={event => setNewProduct({ ...newProduct, categoryId: event.target.value })} className="h-9 w-full rounded-md border bg-white px-3">{visibleCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label className="space-y-2 text-sm">السعر الحالي (ر.س)<Input className={inputClass} type="number" min="0.01" step="0.01" required value={newProduct.price} onChange={event => setNewProduct({ ...newProduct, price: event.target.value })} /></label>
            <label className="space-y-2 text-sm">السعر قبل الخصم (اختياري)<Input className={inputClass} type="number" min="0.01" step="0.01" value={newProduct.compareAtPrice} onChange={event => setNewProduct({ ...newProduct, compareAtPrice: event.target.value })} /></label>
            <label className="space-y-2 text-sm">كلمات تساعد على البحث<Input className={inputClass} maxLength={1000} value={newProduct.searchKeywords} onChange={event => setNewProduct({ ...newProduct, searchKeywords: event.target.value })} /></label>
            <label className="space-y-2 text-sm">صورة المنتج (حتى ٢ ميغابايت)<Input className={inputClass} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => chooseNewImage(event.target.files?.[0])} /></label>
            <label>رابط الصورة<Input dir="ltr" value={newProduct.imageUrl} onChange={e=>setNewProduct({...newProduct,imageUrl:e.target.value})}/></label>
            {newProduct.imageUrl && <div className="flex items-center gap-3 text-sm"><img src={newProduct.imageUrl} alt="معاينة المنتج" className="h-16 w-16 rounded-lg border object-cover" />معاينة الصورة</div>}
            <div className="flex items-end"><Button disabled={busy || !newProduct.imageUrl || !visibleCategories.length}>حفظ المنتج</Button></div>
          </form>
        </section>
        <section hidden={tab!==5} className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><h2 className="text-xl font-semibold">المنتجات ({products.length})</h2><p className="mt-1 text-sm text-slate-500">المنتجات المخفية تبقى محفوظة ولا تظهر للزوار أو في البحث.</p></div><Input className={`${inputClass} sm:max-w-xs`} placeholder="بحث في منتجات الإدارة" value={search} onChange={event => setSearch(event.target.value)} /></div>
          <div className="grid gap-4 lg:grid-cols-2">{tab===5&&filteredProducts.map(product => {
            const draft = drafts[product.id] ?? {};
            const category = categories.find(item => item.id === product.categoryId)?.name ?? "قسم غير معروف";
            return <article key={product.id} className={`rounded-2xl border bg-white p-4 shadow-sm ${!product.visible ? "opacity-75" : ""}`}>
              <div className="mb-4 flex items-center gap-3"><img src={String(draft.imageUrl ?? product.imageUrls[0] ?? "")} alt="" className="h-16 w-16 rounded-lg border object-cover" /><div className="min-w-0"><h3 className="truncate font-semibold">{product.title}</h3><p className="text-xs text-slate-500">#{product.id} · {category} · {product.seller} · {product.visible ? "ظاهر" : "مخفي"}</p></div></div>
              <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-xs">اسم المنتج<Input className={inputClass} value={String(draft.title ?? product.title)} onChange={event => updateDraft(product.id, "title", event.target.value)} /></label><label className="space-y-1 text-xs">السعر<Input className={inputClass} type="number" min="0.01" step="0.01" value={String(draft.price ?? product.price)} onChange={event => updateDraft(product.id, "price", event.target.value === "" ? "" : Number(event.target.value))} /></label><label className="space-y-1 text-xs">قبل الخصم<Input className={inputClass} type="number" min="0.01" step="0.01" value={String(draft.compareAtPrice ?? "")} onChange={event => updateDraft(product.id, "compareAtPrice", event.target.value === "" ? "" : Number(event.target.value))} /></label><label className="space-y-1 text-xs">استبدال الصورة<Input className={inputClass} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => uploadProductImage(product, event.target.files?.[0])} /></label></div>
              <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={() => saveProduct(product)}>حفظ التعديلات</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => toggleProduct(product)}>{product.visible ? "إخفاء دون حذف" : "إظهار"}</Button></div>
            </article>;
          })}</div>
        </section>
      </div>
    </main>
  );
}
