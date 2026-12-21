import { FormEvent, useEffect, useState } from "react";
import { request, Sale, Sales, send } from "./Operations";
import { Store, Plus, LogOut, RefreshCw, Eye, EyeOff, Package, ShoppingBag, ReceiptText, Search, Pencil, ImagePlus, ArrowUpLeft, Copy, Tag, ChevronLeft } from "lucide-react";
import "./merchant.css";
import { cloud } from "../storefront/cloud";
import MerchantDashboard from "./MerchantDashboard";
const swatches: Record<string,string> = {
  أسود:"#202120", أبيض:"#fff", بيج:"#dfcbab", كحلي:"#152d55", رمادي:"#96999c",
  أزرق:"#367ac1", أخضر:"#328063", وردي:"#efa5bd", أحمر:"#b33438", بني:"#89583b",
};
const choices = {
  sizes: ["XS","S","M","L","XL","2XL","3XL","مقاس موحد"],
  colors: Object.keys(swatches),
  designs: ["سادة","مخطط","مطرّز","مشجّر","منقّط","كاروهات"],
};
type ChoiceName = keyof typeof choices;
function valuesFor(name: ChoiceName, selected: string[], input: string) {
  const values = Array.from(new Set([...selected, ...input.split(/[،,]/)].map(v=>v.trim()).filter(Boolean)));
  const limit = name === "sizes" ? 16 : 48;
  if (values.length > 40) throw Error("الحد الأعلى ٤٠ خيارًا لكل مجموعة.");
  if (values.some(v=>v.length > limit || /[<>"'&:\x00-\x1f]/.test(v)))
    throw Error("اكتب الخيار دون رموز خاصة وبحد أقصى " + limit + " حرفًا.");
  return values;
}
function readChoices(form: FormData, name: ChoiceName) {
  return valuesFor(name, form.getAll(name).map(String), String(form.get(name+"Custom") || ""));
}
function ProductChoices({name,label,initial,example}: {
  name: ChoiceName; label: string; initial?: string[]; example: string;
}) {
  const [selected,setSelected] = useState<string[]>(initial ?? []);
  const [input,setInput] = useState("");
  const [error,setError] = useState("");
  function add(value:string, clear=false) {
    try {
      setSelected(valuesFor(name, selected, value));
      if (clear) setInput("");
      setError("");
    } catch (e) { setError((e as Error).message); }
  }
  return <fieldset className="mn-options">
    <legend>{label} <small>({selected.length})</small></legend>
    <div className="mn-chips">
      {Array.from(new Set([...choices[name],...selected])).map(v=>{
        const active = selected.includes(v);
        return <button type="button" key={v} aria-pressed={active} onClick={()=>{
          if (!active) return add(v);
          setSelected(selected.filter(x=>x!==v)); setError("");
        }}>
          {name==="colors" && Object.prototype.hasOwnProperty.call(swatches,v) && <i style={{backgroundColor:swatches[v]}}/>}
          <bdi>{v}</bdi>{active && <span aria-hidden="true">✓</span>}
        </button>;
      })}
    </div>
    {selected.map(v=><input key={v} type="hidden" name={name} value={v}/>)}
    <div className="mn-custom">
      <input name={name+"Custom"} aria-label={"خيارات إضافية ضمن "+label} value={input}
        placeholder={example} onChange={e=>{setInput(e.target.value);setError("")}}
        onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing){e.preventDefault();add(input,true)}}}/>
      <button type="button" aria-label={"إضافة إلى "+label} onClick={()=>add(input,true)}><Plus size={18}/></button>
    </div>
    {error && <small role="alert" className="mn-error">{error}</small>}
  </fieldset>;
}
type Listing = {
  sizes?: string[];
  colors?: string[];
  designs?: string[];
  origin?: string;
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
/** Storefront artwork scales with the header, without remote assets. */
function Boutique() {
  return <svg className="mn-art" viewBox="0 0 480 230" aria-hidden="true" direction="ltr">
    <defs>
      <linearGradient id="mn-glass" x2="0" y2="1">
        <stop stopColor="#d9ba91"/><stop offset="1" stopColor="#fff5df"/>
      </linearGradient>
      <linearGradient id="mn-wall"><stop stopColor="#e3cfb2"/><stop offset=".65" stopColor="#fcf1dc"/><stop offset="1" stopColor="#e4ceae"/></linearGradient>
      <g id="mn-plant">
        <path d="M0 0Q-5-49 6-86M-1-36L-23-62M0-22L23-55" fill="none" stroke="#786349" strokeWidth="2"/>
        {[-31,-8,12,32].map((a,i)=><g key={a} transform={`translate(${(i-1.5)*10} ${-52-(i%3)*12}) rotate(${a})`}>
          <ellipse rx="11" ry="27" fill={["#70816a","#4d6b58","#85906b","#53715b"][i]}/>
          <path d="M0 24V-20M0 1L7-7M0-6L-6-14" stroke="#e1d3a0" opacity=".6" fill="none"/>
        </g>)}
        <path d="M-16-25H16L12 0H-12Z" fill="#b66c48"/><path d="M-14-24H3L1-1H-11Z" fill="#d79164"/><path d="M-18-28H18V-22H-18Z" fill="#aa593e"/>
      </g>
    </defs>
    <circle cx="235" cy="171" r="164" fill="#eddfc7"/>
    <path d="M20 215H465M68 222H386" stroke="#cfb998" strokeLinecap="round"/>
    <path fill="#e4d6bd" d="M65 212V99q0-39 42-39h29v152M345 212V77h32q42 0 42 40v95"/>
    <rect x="106" y="28" width="268" height="183" fill="url(#mn-wall)"/>
    <path d="M100 28H380M98 209H382" stroke="#b19267" strokeWidth="6"/>
    <rect x="107" y="33" width="266" height="36" fill="#164c43"/>
    <text x="240" y="58" textAnchor="middle" fontFamily="Georgia,serif" fontSize="25" letterSpacing="7" fill="#ffe6b5">NASJ</text>
    <g stroke="#23554c" strokeWidth="5" fill="url(#mn-glass)">
      <path d="M120 94H271V197H120Z"/><path d="M286 208V94H359V208Z"/>
    </g>
    <path d="M137 198V135H252V198M151 135V110M235 135V110" stroke="#967349" strokeWidth="2" fill="none"/>
    {["#b76b4e","#e8cc9e","#446357","#f7f0db"].map((color,i)=><g key={color} transform={`translate(${155+i*25} 144)`}>
      <path d="M0-4q-5-8 1-8q5 0-1 6L-10 0H10L0-6" stroke="#785337" fill="none"/>
      <path d="M-6-3L-14 0L-20 15L-13 18L-9 8L-13 44Q0 48 13 44L9 8L13 18L20 15L14 0L6-3Q0 5-6-3" fill={color} stroke="#705436" strokeOpacity=".28"/>
      <path d="M0 2V43M-10 15H10" stroke="#765535" strokeOpacity=".4"/>
    </g>)}
    <path d="M289 185H356V206H289Z" fill="#184c43"/>
    <path d="M299 152V169" stroke="#966238" strokeWidth="4" strokeLinecap="round"/>
    <path d="M320 109L303 132H341L322 109" stroke="#765737" fill="none"/>
    <rect x="299" y="128" width="46" height="16" rx="2" fill="#fdf1d7"/>
    <text x="322" y="139" fontFamily="Georgia" textAnchor="middle" fontSize="9" fill="#184c43">OPEN</text>
    <path d="M120 99H359V117L120 126Z" fill="#6f5130" opacity=".18"/>
    {Array.from({length:14},(_,i)=><path key={i} d={`M${106+i*19} 69h19L${86+(i+1)*22} 98v4a11 10 0 0 1-22 0v-4Z`} fill={i%2?"#fbefd7":"#277265"}/>)}
    <path d="M86 98H394" stroke="#745032" opacity=".25"/>
    <use href="#mn-plant" transform="translate(85 214) scale(1.24)"/>
    <use href="#mn-plant" transform="translate(395 214) scale(.85)"/>
    <path d="M281 213H365" stroke="#947656" strokeWidth="4"/>
  </svg>
}

const money = new Intl.NumberFormat("ar-SA-u-nu-latn", { maximumFractionDigits: 2 });
export default function Merchant() {
  const basicMode = new URLSearchParams(window.location.search).get("view") !== "advanced";
  const [data, set] = useState<Dashboard | null>(null),
    [pending, wait] = useState(true),
    [message, report] = useState(""),
    [tab, choose] = useState(() => new URLSearchParams(window.location.search).get("add") === "1" ? 1 : 0),
    [draft, edit] = useState<Listing>(),
    [purchases, show] = useState<Sale[]>([]);
  const [reveal, toggle] = useState(false);
  const [search, query] = useState("");
  const [filter, select] = useState("all");
  const [photo, preview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [imageStatus, setImageStatus] = useState("");
  const [imageError, setImageError] = useState("");
  const [success, saved] = useState(false);
  const hosted = /^\/api\/photos\/[a-f0-9-]{36}$/.test(photo);
  const photoUrl = hosted ? window.location.origin + photo : photo;

  function changePhoto(value: string) {
    setImageStatus("");
    setImageError("");
    const prefix = window.location.origin + "/api/photos/";
    preview(value.startsWith(prefix) ? value.slice(window.location.origin.length) : value);
  }

  async function uploadImage(file: File) {
    if (pending) return;
    setImageStatus("");
    setImageError("");
    if (!file.size || file.size > 2097152 || !["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)) {
      setImageError("اختر صورة JPG أو PNG أو WebP أو AVIF حتى ٢ ميغابايت.");
      return;
    }
    setUploading(true);
    wait(true);
    report("");
    try {
      const { url } = await request<{url: string}>("merchant/images", {
        method: "POST", headers: { "Content-Type": file.type }, body: file,
      });
      if (!/^\/api\/photos\/[a-f0-9-]{36}$/.test(url))
        throw Error("تعذّر إنشاء رابط الصورة على الموقع.");
      preview(url);
      setImageStatus("تم رفع الصورة. رابطها جاهز للنسخ.");
    } catch (error) {
      setImageError((error as Error).message || "تعذّر رفع الصورة. حاول مجددًا.");
    } finally {
      setUploading(false);
      wait(false);
    }
  }

  async function copyPhoto() {
    const field = document.getElementById("mn-photo-url") as HTMLInputElement;
    field.focus();
    field.select();
    try {
      await navigator.clipboard.writeText(photoUrl);
      setImageStatus("تم نسخ رابط الصورة.");
    } catch {
      setImageStatus("حدّدنا الرابط لك. اختر نسخ من القائمة أو اضغط Ctrl + C.");
    }
  }
  function start(p?: Listing) {
    edit(p);
    changePhoto(p?.image || "");

    choose(1);
    report("");
    window.scrollTo(0, 0);
  }
  async function refresh() {
    set(await request<Dashboard>("merchant/dashboard"));
  }
  useEffect(() => {
    void refresh()
      .catch(() => set(null))
      .finally(() => wait(false));
  }, []);
  async function run(task: () => Promise<void>) {
    saved(false);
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
      const login = String(credentials.login).trim().toLowerCase();
      if (!/^[a-z0-9_-]{3,40}$/.test(login) || login === "owner")
        throw Error("اكتب معرّف التاجر بحروف إنجليزية أو أرقام، دون مسافات.");
      if (String(credentials.password).trim().length < 16 || String(credentials.password).length > 128)
        throw Error("كلمة مرور التاجر من 16 إلى 128 حرفًا. تأكد من نسخها كاملة.");
      await request("merchant/login", send({ login, password: credentials.password }));
      await refresh();
    });
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const f = new FormData(e.currentTarget);
    void run(async () => {
      if (f.get("before") && Number(f.get("before")) <= Number(f.get("price")))
        throw Error("السعر قبل الخصم يجب أن يكون أعلى من سعر البيع.");
      if (String(f.get("title")).trim().length < 2) throw Error("أدخل اسمًا واضحًا للسلعة.");
      const image = photo.trim();
      if (!image) throw Error("اختر صورة أو أدخل رابطها");
      await request(
        "merchant/product",
        send({
          id: draft?.id,
          title: f.get("title"),
          category: Number(f.get("category")),
          origin: String(f.get("origin") || "").trim(),
          sizes: readChoices(f,"sizes"),
          colors: readChoices(f,"colors"),
          designs: readChoices(f,"designs"),
          price: Number(f.get("price")),
          before: f.get("before") ? Number(f.get("before")) : null,
          image,
        })
      );
      choose(0);
      edit(undefined);

      query(""); select("all"); saved(true);
      report(draft ? "تم حفظ تعديلات السلعة" : "نُشرت السلعة في المتجر");
      window.scrollTo(0,0);
      try { await refresh(); } catch {
        saved(false); report("حُفظت السلعة. اضغط تحديث لإعادة تحميل القائمة.");
      }
    });
  }
  function logout() {
    void run(async () => {
      await request("merchant/logout", send({}));
      set(null);
      choose(0);
      edit(undefined);
      show([]); query(""); select("all");  toggle(false);
    });
  }
  const goods = data?.products ?? [];
  const visible = goods.filter(p => p.visible).length;
  const discounted = goods.filter(p => Number(p.before) > p.price).length;
  const results = goods.filter(p =>
    (filter === "all" || (filter === "offers" ? Number(p.before) > p.price : p.visible === (filter === "visible"))) &&
    (p.title + " " + p.id).toLowerCase().includes(search.trim().toLowerCase()));
  const notice = message && <p className={success ? "mn-ok" : "mn-error"} role="status">{message}</p>;
  const linked = /^(https:\/\/|\/api\/photos\/|\/catalog\/)/i.test(photo.trim()) ? photo.trim() : "";
  if (data && !basicMode) return <MerchantDashboard />;
  return <main dir="rtl" lang="ar" className="mn" aria-busy={pending}>
    <header><div className="mn-wrap mn-bar">
      <a href="/" className="mn-brand"><img src="/brand/nasj-512.png" alt="نَسْج"/>بوابة التاجر</a>
      <a href="/" className="mn-link">عرض المتجر <ArrowUpLeft/></a>
      {data && <button className="mn-out" aria-label="تسجيل الخروج" title="تسجيل الخروج" disabled={pending} onClick={logout}><LogOut/><span>خروج</span></button>}
    </div></header>
    {!data ? <div className="mn-access mn-wrap">
      <div className="mn-picture"><Boutique/></div>
      <form onSubmit={login} className="mn-fields">
        <h1>دخول التاجر</h1>
        <p>استخدم بيانات حساب التاجر التي أصدرتها إدارة نَسْج.</p>
        {notice}
        <label>معرّف التاجر<input name="login" autoComplete="username" dir="ltr" autoCapitalize="none" spellCheck={false} required/></label>
        <div><label htmlFor="mn-pass">كلمة المرور</label><div className="mn-pass">
          <input id="mn-pass" dir="ltr" type={reveal ? "text":"password"} name="password" autoComplete="current-password" required/>
          <button type="button" aria-label={reveal ? "إخفاء كلمة المرور":"إظهار كلمة المرور"} onClick={()=>toggle(!reveal)}>{reveal?<EyeOff/>:<Eye/>}</button>
        </div></div>
        <button className="mn-primary" disabled={pending}>{pending?"جارٍ التحقق…":"دخول التاجر"}<ChevronLeft/></button>
      </form>
    </div> : <div className="mn-wrap mn-page">
      {tab !== 1 && <>
        <section className="mn-cover">
          <div><span className="mn-kicker"><Store/> لوحة التاجر</span>
            <h1>{data.name}</h1>
            <a className="mn-link" href="/merchant-dashboard">اللوحة المتقدمة <ArrowUpLeft/></a>{" "}
            <button className="mn-primary" disabled={pending} onClick={()=>start()}><Plus/> إضافة سلعة</button>
          </div><Boutique/>
        </section>
        <section className="mn-totals" aria-label="ملخص المتجر">
          <button disabled={pending} onClick={()=>{query("");select("visible");void open(0)}}><span><Package/></span><span>سلع ظاهرة<b>{visible}</b></span></button>
          <button disabled={pending} onClick={()=>{query("");select("offers");void open(0)}}><span><Tag/></span><span>سلع مخفّضة<b>{discounted}</b></span></button>
          <button disabled={pending} onClick={()=>void open(2)}><span><ReceiptText/></span><span>طلبات العملاء<b>{data.orders.length}</b></span></button>
        </section>
        <nav aria-label="أدوات التاجر">
          {[{id:0,label:"سلعي",Icon:Package},{id:2,label:"طلبات العملاء",Icon:ReceiptText},{id:3,label:"مشترياتي",Icon:ShoppingBag}].map(({id,label,Icon})=>
            <button key={id} aria-pressed={tab===id} disabled={pending} onClick={()=>{if(id===0){select("all");query("")}void open(id)}}><Icon/>{label}</button>)}
          <button className="mn-sync" title="تحديث" aria-label="تحديث" disabled={pending} onClick={()=>void run(tab===3 ? async()=>show((await cloud.restore())?.orders??[]) : refresh)}><RefreshCw/></button>
        </nav>
      </>}
      {tab!==1 && notice}
      {tab===0 && <section className="mn-panel">
        <div className="mn-tools"><h2>سلعي <small>{goods.length}</small></h2>
          {!!goods.length && <><label className="mn-search"><Search/><input type="search" placeholder="بحث بالاسم أو الرقم" aria-label="بحث في السلع" value={search} onChange={e=>query(e.target.value)}/></label>
          <select aria-label="تصفية السلع" value={filter} onChange={e=>select(e.target.value)}>
            <option value="all">كل السلع</option><option value="visible">الظاهرة</option><option value="hidden">المخفية</option><option value="offers">المخفّضة</option>
          </select></>}
        </div>
        {!goods.length ? <div className="mn-empty"><ShoppingBag/><h3>اعرض أول سلعة في متجرك</h3><p>أضف صورة السلعة وحدّد قسمها وسعرها لتظهر للمتسوّقين.</p>
          <button className="mn-link" disabled={pending} onClick={()=>start()}>إضافة أول سلعة <ChevronLeft/></button>
        </div> : !results.length ? <div className="mn-empty"><p>لا توجد سلع تطابق البحث والتصفية.</p><button className="mn-link" onClick={()=>{query("");select("all")}}>عرض كل السلع</button></div> :
        <div className="mn-grid">{results.map(p=><article key={p.id}>
          <div className="mn-shot"><img alt={p.title} src={p.image} loading="lazy"/><span data-hidden={!p.visible}>{p.visible?"ظاهرة":"مخفية"}</span></div>
          <div className="mn-copy"><p>{data.categories.find(c=>c.id===p.category)?.name} · #{p.id}</p>
            <h3>{p.title}</h3><strong>{money.format(p.price)} ر.س</strong> {p.before!=null && p.before>p.price && <del>{money.format(p.before)} ر.س</del>}
            <button disabled={pending} onClick={()=>start(p)}><Pencil/>تعديل</button>
          </div></article>)}</div>}
      </section>}
      {tab===1 && <section className="mn-panel">
        <button className="mn-link" disabled={pending} onClick={()=>void open(0)}>سلعي <ChevronLeft/></button>
        <h1>{draft?"تعديل السلعة":"إضافة سلعة"}</h1>
        <form key={draft?.id??0} className="mn-editor" onSubmit={save}>
          <div className="mn-fields">
            <label>اسم السلعة<input name="title" placeholder="قميص كتان بأكمام طويلة" required minLength={2} maxLength={150} defaultValue={draft?.title}/></label>
            <label>القسم<select required name="category" defaultValue={draft?.category??""}><option value="" disabled>اختر القسم</option>
              {data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <div className="mn-prices"><label>سعر البيع (ر.س)<input name="price" required min="0.01" step="0.01" max="9999999" type="number" inputMode="decimal" defaultValue={draft?.price}/></label>
              <label>قبل الخصم (ر.س)<input name="before" placeholder="اختياري" min="0.01" step="0.01" max="9999999" type="number" inputMode="decimal" defaultValue={draft?.before??""}/></label></div>
            <label>بلد المنشأ<input name="origin" list="mn-origins" maxLength={80} defaultValue={draft?.origin??""} placeholder="اختر أو اكتب اسم الدولة"/></label>
            <datalist id="mn-origins">{["السعودية","تركيا","مصر","الإمارات","الصين","الهند","بنغلاديش","باكستان","المغرب","إيطاليا"].map(v=><option key={v} value={v}/>)}</datalist>
          </div>
          <div className="mn-fields">
            <label className="mn-upload">
              {linked ? <img alt="معاينة صورة السلعة" referrerPolicy="no-referrer" src={linked}/> : <ImagePlus/>}
              {uploading ? "جارٍ رفع الصورة…" : linked ? "اختر صورة أخرى" : "اختر صورة للسلعة"}
              <small>JPG · PNG · WebP · AVIF حتى ٢ ميغابايت</small>
              <small>تُرفع الصورة فور اختيارها، ويمكن لأي شخص لديه الرابط عرضها حتى قبل نشر السلعة.</small>
              <input type="file" aria-label="رفع صورة السلعة" disabled={pending}
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={e=>{
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (file) void uploadImage(file);
                }}/>
            </label>
            <div>
              <label>{hosted ? "رابط الصورة على نَسْج" : "أو رابط الصورة"}
                <input id="mn-photo-url" dir="ltr" name="image" value={photoUrl}
                  placeholder="https://" disabled={pending} readOnly={hosted}
                  onFocus={e=>{ if(hosted) e.currentTarget.select(); }}
                  onChange={e=>changePhoto(e.target.value)}/>
              </label>
              {hosted && !uploading && <div className="flex flex-wrap items-center gap-x-4">
                <button type="button" className="mn-link" disabled={pending} onClick={copyPhoto}><Copy/>نسخ الرابط</button>
                <a className="mn-link" href={photoUrl} target="_blank" rel="noopener noreferrer">فتح الصورة<ArrowUpLeft/></a>
                <button type="button" disabled={pending} onClick={()=>changePhoto("")}>استخدام رابط آخر</button>
              </div>}
              {imageStatus && <p role="status">{imageStatus}</p>}
              {imageError && <p role="alert" className="mn-error">{imageError}</p>}
            </div>
          </div>
          <section className="mn-variants">
            <p>اختر كل ما ينطبق على السلعة، أو اكتب خيارات إضافية وافصل بينها بفاصلة. اضغط مجددًا لإلغاء الاختيار.</p>
            <ProductChoices name="sizes" label="المقاسات" initial={draft?.sizes} example="مثال ٣٨، ٤٠، ٤٢"/>
            <ProductChoices name="colors" label="الألوان" initial={draft?.colors} example="مثال زيتي، عنابي"/>
            <ProductChoices name="designs" label="التصاميم" initial={draft?.designs} example="مثال قصّة واسعة، أكمام قصيرة"/>
          </section>
          <div className="mn-actions">{notice}<button className="mn-primary" disabled={pending}>{uploading?"جارٍ رفع الصورة…":pending?"جارٍ الحفظ…":draft?"حفظ التعديلات":"نشر السلعة"}</button>
            <button type="button" disabled={pending} onClick={()=>void open(0)}>إلغاء</button></div>
        </form>
      </section>}
      {tab===2 && <Sales key="clients" orders={data.orders}/>}
      {tab===3 && <><p className="mn-note">مشترياتك الشخصية مرتبطة بجلسة الضيف في هذا المتصفح وتظهر هنا فقط.</p>{!pending && <Sales key="personal" orders={purchases}/>}</>}
    </div>}
  </main>
}
