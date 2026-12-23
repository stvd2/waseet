import { catalog, photoCounts } from "./inventory.js";
import { policies, customerGuides } from "./policies.js";
import { restoreStore } from "./storage.js";
const media = {
  logo: "/brand/nasj-512.png",
  cover: "/catalog/p45.avif",
  hero: "/videos/waseet-hero.mp4",
};
const ALLOWED_SAMPLE_DESIGN_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
  ["application/pdf", "pdf"],
]);

/** Create one store session. Unmounting must also detach browser event handlers. */
export function mountStore(root, collection, storeData = null, cloud = null) {
  const synthetic = storeData?.synthetic === true || window.__MANUS_CONFIG__?.environment === "preview";
  if (synthetic) cloud = null;
  const controller = new AbortController();
  const { signal } = controller;
  const listen = (type, callback, capture = false) =>
    root.addEventListener(type, callback, { capture, signal });
  const counts = photoCounts.slice();
  const localPics = [
    ...catalog.map((_, i) => "/catalog/p" + i + (i < 40 ? ".webp" : ".avif")),
    ...Array(Math.max(0, 45 - catalog.length)).fill(""),
    ...collection.map(p => p.image),
  ];
  const $ = s => root.querySelector(s);
  const icons = {
    bag: '<path d="M4 7h16l1.5 14H2.5L4 7Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
    cart: '<path d="M1 3h3l3 13h12l3-10H5"/><circle cx="9" cy="20" r="1.25"/><circle cx="18" cy="20" r="1.25"/>',
    search: '<circle cx="10.5" cy="10.5" r="7.6"/><path d="m16.5 16.5 5 5"/>',
    user: '<circle cx="12" cy="7.5" r="4.5"/><path d="M3.5 21a8.5 7 0 0 1 17 0"/>',
    heart:
      '<path d="M20.5 5.5A5.5 5.5 0 0 0 12 6.9 5.5 5.5 0 0 0 3.5 5.5C-1.2 10.4 5.8 16.3 12 21c6.2-4.7 13.2-10.6 8.5-15.5Z"/>',
    pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>',
    down: '<path d="m5 9 7 7 7-7"/>',
    left: '<path d="m15 5-7 7 7 7"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    bolt: '<path d="M13 2 3 14h8l-1 8 11-13h-9l1-7Z"/>',
    document: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h5"/>',
    undo: '<path d="M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12h-2"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    resume: '<path d="M7 4v16l12-8Z" fill="currentColor"/>',
    truck:
      '<path d="M3 17H1V5h13v12H8m6-9h5l4 5v4h-2m-5 0h-2M2 9h6M2 12h4"/><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="17.5" r="2.5"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    star: '<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>',
    home: '<path d="M3 10 12 3l9 7v11h-6v-7H9v7H3Z"/>',
    shield:
      '<path d="m12 2 9 4v6q-1 7-9 10-8-3-9-10V6Z"/><path d="m8 12 3 3 5-6"/>',
    box: '<path d="m12 2 10 5v10l-10 5-10-5V7Z M2 7l10 5 10-5M12 12v10M7 4.5l10 5"/>',
    trash: '<path d="M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3m-5 4v7m4-7v7"/>',
    shop: '<path d="M4 11v10h16V11M3 8l2-5h14l2 5v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM9 21v-6h6v6"/>',
    tag: '<path d="M3 3h10l9 9-10 10-9-9Z"/><circle cx="8" cy="8" r="1.3"/>',
    add: '<path d="M1 4h3l3 12h12l3-9h-4M5 7h3m5-5v9M9 6.5h8"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  };
  const ico = k =>
    '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[k] + "</svg>";
  const esc = s =>
    String(s ?? "").replace(
      /[&<>"']/g,
      t =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[t]
    );
  const btn = (a, t, cl = "", label = "") =>
    `<button type="button" class="${cl}" data-do="${a}" ${label ? 'aria-label="' + esc(label) + '"' : ""}>${t}</button>`;

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let slidesPaused = false;
  let brandPaused = false;
  try {
    brandPaused = localStorage.getItem("nasj.pauseLogo") === "yes";
  } catch {}
  const logoActive = () => !brandPaused && !reducedMotion?.matches;
  const logoSrc = media.logo;
  const brand = (mast = false) => {
    const moving = mast && logoActive();

    const mark =
      '<i class="nasjIcon" aria-hidden="true"><img alt="" src="' +
      logoSrc +
      '"></i>';
    return btn(
      "home",
      mark,
      moving ? "brand isMoving" : "brand",
      "نَسْج | NASJ - الصفحة الرئيسية"
    );
  };
  function syncLogo() {
    const strip = $(".tailor-strip"),
      svg = $(".header-cut-svg");
    if (!strip || !svg) return;
    const off = !logoActive();
    strip.classList.toggle("still", off);
    if (off) {
      svg.pauseAnimations?.();
      svg.setCurrentTime?.(4.89);
    } else if (svg.animationsPaused?.()) {
      svg.setCurrentTime?.(0);
      svg.unpauseAnimations?.();
    }
  }
  function changeLogo() {
    const button = root.querySelector("#top .brand");
    if (button) button.outerHTML = brand(true);
    syncLogo();
    footer();
  }
  reducedMotion?.addEventListener?.("change", changeLogo, { signal });

  const cats = [
    "ملابس رجالية",
    "ملابس نسائية",
    "ملابس أطفال",
    "أقمشة وخامات",
    "قمصان وبلوزات",
    "فساتين وأطقم",
    "معاطف وجاكيتات",
    "ملابس رياضية",
    "ملابس منزلية",
    "مستلزمات الخياطة",
    "عروض نَسْج",
    "تفصيل حسب الطلب",
  ];
  const cities = [
    "الرياض",
    "جدة",
    "مكة المكرمة",
    "المدينة المنورة",
    "الدمام",
    "الخبر",
    "أبها",
    "تبوك",
    "الطائف",
    "بريدة",
    "جازان",
    "حائل",
    "الظهران",
    "نجران",
    "ينبع",
    "الأحساء",
    "الجبيل",
    "الباحة",
    "عرعر",
    "سكاكا",
  ];
  const sellers = [
    "نَسْج للملابس الرجالية",
    "نَسْج للملابس النسائية",
    "نَسْج لملابس الأطفال",
    "نَسْج للأقمشة والخامات",
    "دار القمصان",
    "دار الفساتين",
    "دار المعاطف",
    "نَسْج الرياضي",
    "نَسْج المنزلي",
    "مستلزمات نَسْج",
    "عروض نَسْج",
    "تفصيل نَسْج",
  ];
  const suppliedCategories = Array.isArray(storeData?.categories) ? storeData.categories : null;
  const visibleCategoryIds = new Set(suppliedCategories ? suppliedCategories.map(item => item.id) : cats.map((_, i) => i));
  suppliedCategories?.forEach(item => { cats[item.id] = esc(item.name); });
  const departments = [10, 7, 11, 2, 4, 5, 3, 9, 0, 1, 6, 8]
      .filter(id => visibleCategoryIds.has(id))
      .concat((suppliedCategories || []).map(item => item.id).filter(id => id >= 12)),
    rep = [4, 0, 54, 2, 3, 5, 6, 51, 8, 9, 48, 45],
    pastels = [
      "#f0effa",
      "#ebf5ff",
      "#ffefeb",
      "#ffedf3",
      "#f8efe5",
      "#edf3f4",
      "#fff1d7",
      "#edf4fb",
      "#e8f6ed",
      "#fdebfa",
      "#f8ece9",
    ];
  const money = v =>
    Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const price = v =>
    '<span class="price"><bdi>' + money(v) + "</bdi> <small>ر.س</small></span>";
  const records = catalog.map(
    ([path, brand, title, price, before, cat, keys], id) => ({
      id,
      brand,
      title,
      price,
      before,
      cat,
      path,
      keys,
      seller: sellers[cat],
      off: Math.round((1 - price / before) * 100),
      stars: (4.4 + ((id * 3 + 4) % 6) / 10).toFixed(1),
      count: 78 + ((id * 243 + 829) % 1877),
      used: [18, 30].includes(id),
    })
  );
  const nasjIDs = collection.map((n, i) => {
    const id = 45 + i,
      cat = [11, 11, 10, 10, 10, 10, 7, 2, 2, 2][i];
    records[id] = {
      id,
      brand: n.seller,
      title: n.name,
      price: n.price,
      before: n.was || n.price,
      cat,
      path: n.image,
      keys: [
        n.category,
        n.subcategory,
        n.origin,
        n.origin === "مصر" ? "مصري مصرية" : "تركي تركية",
        n.category === "ملابس أطفال" ? "أطفال اطفال بنات اولاد" : "",
        "نسج nasj",
      ].join(" "),
      seller: n.seller,
      origin: n.origin,
      off: n.was ? Math.round(100 * (1 - n.price / n.was)) : 0,
      stars: n.rating,
      count: n.reviews,
      used: false,
    };
    counts[id] = 1;
    return id;
  });
  const suppliedProducts = Array.isArray(storeData?.products) ? storeData.products : null;
  if (suppliedProducts) {
    const visibleIds = new Set(suppliedProducts.map(item => Number(item.id)));
    records.forEach(record => { if (record) record.visible = visibleIds.has(record.id); });
    suppliedProducts.forEach(item => {
      const id = Number(item.id);
      const row = {
        id, brand: esc(item.brand || "نَسْج"), title: esc(item.title || item.name || ""), price: Number(item.price),
        before: Number(item.compareAtPrice ?? item.before ?? item.price), cat: Number(item.categoryId ?? item.cat),
        path: item.path || item.image || "", keys: item.searchKeywords || item.keys || "", seller: esc(item.seller || item.brand || "نَسْج"),
        origin: esc(item.origin || ""),
        merchantSizes: item.merchantListing && Array.isArray(item.sizes) ? item.sizes.filter(v => typeof v === "string" && /^[^<>"'&:\x00-\x1f]{1,16}$/.test(v)) : null,
        off: Number(item.off || 0), stars: Number(item.rating ?? item.stars ?? 4.8),
        count: Number(item.reviewCount ?? item.reviews ?? item.count ?? 0), used: item.condition === "مستعمل" || item.used === true,
        imageUrls: Array.isArray(item.imageUrls) ? item.imageUrls : item.image ? [item.image] : [], visible: true,
        sizes: cleanOptions(item.sizes, 80), colors: cleanOptions(item.colors, 80), designs: cleanOptions(item.designs, 120),
      };
      records[id] = row;
      counts[id] = Math.max(1, row.imageUrls.length);
      if (id >= 45 && !nasjIDs.includes(id)) nasjIDs.push(id);
    });
    (suppliedCategories || []).filter(item => item.id >= 12).forEach(item => {
      if (!rep[item.id]) rep[item.id] = suppliedProducts.find(product => Number(product.categoryId ?? product.cat) === item.id)?.id ?? 0;
    });
  }
  const available = p => Boolean(p && p.visible !== false && visibleCategoryIds.has(p.cat));
  const oldPrice = p => (p.off ? "<del>" + money(p.before) + " ر.س</del>" : "");
  const R = id => records[+id];
  const photo = (id, k = 1) =>
    (synthetic ? (R(id)?.imageUrls?.[0] || "/brand/nasj.png") : null) ||
    R(id)?.imageUrls?.[k === "thumbnail" ? 0 : Math.max(0, Number(k) - 1)] ||
    (k === 1 || k === "thumbnail" || Number(id) >= 40
      ? localPics[id]
      : "https://cdn.dummyjson.com/product-images/" +
        R(id).path.replaceAll("'", "%27") +
        "/" +
        k +
        ".webp");
  const img = (id, k = 1, late = false) =>
    `<img ${late ? 'loading="lazy"' : ""} data-product="${id}" src="${esc(photo(id, k))}" alt="${esc(R(id).title)}" decoding="async">`;
  const stateKey = synthetic ? "waseet.synthetic.store.v1" : "waseet.store.v1";
  let db = {
    fav: [],
    cart: [],
    orders: [],
    city: "الرياض",
    name: "",
    drafts: [],
    ...read(),
  };
  function read() {
    return restoreStore(stateKey, records.length);
  }
  function save() {
    try {
      localStorage.setItem(stateKey, JSON.stringify(db));
    } catch {
      toast("التخزين المحلي غير متاح. التغييرات مؤقتة.");
    }
  }
  const pendingBasket = "nasj.pendingBasket.v2";
  const pendingOrder = "nasj.pendingOrder.v2";
  let writes = Promise.resolve(), revision = 0, placing = false;
  const serializeBasket = () => JSON.stringify({ cart: db.cart, fav: db.fav });
  function syncBasket(notifyFailure = true) {
    save();
    if (!cloud) return Promise.resolve(true);
    revision++;
    const snapshot = serializeBasket();
    try { localStorage.setItem(pendingBasket, snapshot); } catch {}
    writes = writes.catch(() => false).then(async () => {
      await cloud.save(JSON.parse(snapshot));
      try {
        if (localStorage.getItem(pendingBasket) === snapshot) localStorage.removeItem(pendingBasket);
      } catch {}
      return true;
    }).catch(() => {
      if (!signal.aborted && notifyFailure) toast("تعذرت المزامنة. احتفظنا بتعديلاتك على الجهاز وسنعيد المحاولة.");
      return false;
    });
    return writes;
  }
  async function restoreGuest() {
    const startRevision = revision;
    try {
      const previous = await cloud.restore();
      if (signal.aborted) return;
      if (previous) {
        const known = new Set(previous.orders.map(o => o.id));
        db.orders = [...previous.orders, ...db.orders.filter(o => !o.cloud && !known.has(o.id))];
      }
      if (startRevision === revision) {
        if (localStorage.getItem(pendingBasket)) syncBasket();
        else if (previous?.basket) {
          db.cart = previous.basket.cart.filter(i => available(R(i.id))).map(sanitizeCartLine);
          db.fav = previous.basket.fav.filter(id => available(R(id)));
        } else if (db.cart.length || db.fav.length) syncBasket();
      }
      if (previous) {
        save();
        header();
        if (view === "fav" && detailId === null)
          $("#main").innerHTML = resultsView();
      }
    } catch {
      if (!signal.aborted) toast("لم نتمكن من استعادة بيانات الضيف. تحقق من الاتصال.");
    }
  }
  async function placeDemo(form) {
    if (placing || !db.cart.length) return;
    const control = $("#pay button.primary");
    placing = true;
    if (control) { control.disabled = true; control.textContent = "جارٍ تأكيد الطلب التجريبي…"; }
    try {
      await restoration;
      if (signal.aborted || !db.cart.length) return;
      const issue = cartIssue();
      if (issue) { toast(issue); header(); cart(); return; }
      const city = form.get("city"), method = form.get("method"), protect = !!form.get("protect");
      const items = db.cart.map(({id, qty, size, color, design}) => ({ id, qty, size: size || "", ...(color ? { color } : {}), ...(design ? { design } : {}) }));
      const applied=coupon?.code;
      const total = totals(items, protect,coupon).total;
      const signature = JSON.stringify([items, city, method, protect, total,applied]);
      let retry;
      try { retry = JSON.parse(localStorage.getItem(pendingOrder) || "null"); } catch {}
      if (retry?.signature !== signature) {
        retry = { signature, id: crypto.randomUUID() };
        localStorage.setItem(pendingOrder, JSON.stringify(retry));
      }
      if (cloud && (await writes) === false) throw new Error("NASJ_UNAVAILABLE");
      const receipt = await cloud.checkout(retry.id, items, city, method, protect, total,...(applied?[applied]:[]));
      if (signal.aborted) return;
      db.orders = [receipt, ...db.orders.filter(o => o.id !== receipt.id)];
      db.city = city;
      db.cart = [];
      save();
      localStorage.removeItem(pendingOrder);
      localStorage.removeItem(pendingBasket);
      header();
      orderDetails(receipt.id);
    } catch (error) {
      if (!signal.aborted) toast(error?.message === "PRICE_CHANGED"
        ? "تغيّر السعر أو كود الخصم. حدّث الصفحة وراجع الإجمالي قبل التأكيد."
        : checkoutErrorMessage(error?.message));
    } finally {
      placing = false;
      if (control) { control.disabled = false; control.textContent = "تأكيد الطلب التجريبي"; }
    }
  }
  async function updateOrder(o, change) {
    if (!o) return;
    try {
      Object.assign(o, o.cloud ? await cloud.update(o.id, change) : change);
      if (!signal.aborted) { save(); orderDetails(o.id); }
    } catch { toast("تعذر حفظ تحديث الطلب. أعد المحاولة."); }
  }
  const pop = $("#pop");
  let q = "",
    cat = -1,
    sort = "relevance",
    onlyNew = false,
    view = "home",
    selected = "",
    selectedColor = "",
    selectedDesign = "",
    qty = 1;
  const count = () => db.cart.reduce((a, i) => a + i.qty, 0);
  const bundle = [
    45, 47, 50, 53, 4, 2, 5, 3, 40, 41, 43, 0, 1, 24, 10, 15, 21, 23, 7, 6, 9,
    13, 25, 17, 28, 32, 39,
  ];
  let scope = -1,
    brandChoice = "",
    priceRange = Infinity,
    sizeChoice = "";
  const winterIDs = [41, 43, 40, 42, 44];
  const lastSeen = () => (db.history || []).filter(i => R(i));
  const pills = [
    ["nasj", "وصل حديثًا"],
    ["cat:10", "نساء"],
    ["cat:7", "رجال"],
    ["cat:11", "أطفال"],
    ["winter", "معاطف الشتاء"],
    ["deals", "العروض"],
  ];
  function header() {
    const fav = db.fav.length;
    $("#top").innerHTML =
      `<div class="mast"><div class="wrap row">${brand(true)}
 ${btn("city", ico("pin") + "<span>" + esc(db.city) + "</span>" + ico("down"), "loc")}
 <form class="search grow" id="search">
 <select aria-label="قسم البحث" id="scope"><option value="-1">الكل</option>${cats.map((a, i) => visibleCategoryIds.has(i) ? '<option value="' + i + '" ' + (scope === i ? "selected" : "") + ">" + a + "</option>" : "").join("")}</select>
 <input aria-label="بحث المنتجات" name="query" role="combobox" aria-controls="choices" aria-expanded="false" aria-autocomplete="list" maxlength="90" placeholder="ابحث عن منتج أو متجر أو بلد المنشأ" value="${esc(q)}" autocomplete="off" type="search"><button aria-label="بحث">${ico("search")}</button><div class="suggest" id="choices" role="listbox" aria-label="اقتراحات البحث"></div></form>
 ${btn("account", ico("user") + "<span>حسابي</span>", "tool acct", "حسابي")}
 
 ${btn("fav", ico("heart") + (fav ? '<i class="badge">' + fav + "</i>" : ""), "tool", "المفضلة")}
 ${btn("cart", ico("bag") + (count() ? '<b class="badge">' + count() + "</b>" : ""), "tool", "سلة التسوق")}
 </div></div>
 <div class="navbar"><nav class="wrap nav">${btn("cats", ico("grid") + "كل الأقسام" + ico("down").replace("<svg ", '<svg class="tiny" '))}<i></i>${pills.filter(([k]) => !k.startsWith("cat:") || visibleCategoryIds.has(Number(k.slice(4)))).map(([k, t]) => btn(k, k === "sample" ? sampleShirt + t : t, (k === "sample" ? "sampleEntry " : "") + (k === "deals" ? "sale " : "") + (k === view || k === "cat:" + cat ? "active" : ""))).join("")}${btn("sell", ico("shop") + "بع على نَسْج", "sell")}</nav></div>`;
    syncLogo();
    $("#mobile").innerHTML = [
      ["home", "home", "الرئيسية"],
      ["cats", "grid", "الأقسام"],
      ["fav", "heart", "المفضلة"],
      ["orders", "box", "طلباتي"],
      ["account", "user", "حسابي"],
    ]
      .map(([a, i, t]) => btn(a, ico(i) + t, view === a ? "on" : ""))
      .join("");
  }
  function slideToggle() {
    return btn("slides", ico(slidesPaused ? "resume" : "pause"), "slideToggle",
      slidesPaused ? "تشغيل تبديل الصور" : "إيقاف تبديل الصور");
  }
  function storefront() {
    return `<section class="feature" aria-label="تشكيلة نَسْج">
 <div><p class="eyebrow">أزياء من تركيا ومصر</p><h1>أزياء عائلتك،<br><span>من المصنع لبابك</span></h1>${btn("nasj", "تسوّق التشكيلة" + ico("left"), "primary")}</div>
 <section class="heroPhotos${slidesPaused ? " paused" : ""}" aria-label="صور التشكيلة">
 <button class="cover" type="button" data-do="movie:hero" aria-label="شاهد فيديو التشكيلة"><img src="${media.cover}" alt="تشكيلة المعاطف النسائية والرجالية" fetchpriority="high"><img src="/catalog/p40.avif" alt="" decoding="async"><img src="/catalog/p43.avif" alt="" decoding="async"><span class="play"><svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M6 3L21 12L6 21Z"/></svg>شاهد الفيديو</span></button>
 ${slideToggle()}
 </section>
 </section>`;
  }
  function heart(id, cls = "heart") {
    return btn(
      "like:" + id,
      ico("heart"),
      cls + (db.fav.includes(id) ? " liked" : ""),
      db.fav.includes(id) ? "حذف من المفضلة" : "حفظ في المفضلة"
    );
  }
  function stars(p) {
    return (
      '<span class="rating">' +
      ico("star") +
      p.stars +
      " <small>(" +
      p.count +
      ")</small></span>"
    );
  }
  function card(id, late = false) {
    const p = R(id);
    if (!available(p)) return "";
    return `<article class="card"><div class="visual${id >= 45 ? " nasjpic" : id >= 40 ? " editorialpic" : ""}"><button type="button" class="card-media" data-do="product:${id}" aria-label="عرض تفاصيل المنتج رقم ${id}">${img(id, 1, late)}</button>${heart(id)}${btn("quick:" + id, ico("plus"), "add", "أضف للسلة")}${btn("peek:" + id, "نظرة سريعة", "peek")}</div>
 <div class="detail"><div class="labelrow">${p.brand}${p.origin ? " · " + p.origin : ""}${p.used ? " · مستعمل" : ""}</div><h3><button data-do="product:${id}">${p.title}</button></h3><div class="amount">${price(p.price)}${oldPrice(p)}</div></div></article>`;
  }
  const grid = (ids, home = false, late = false) =>
    '<div class="grid ' +
    (home ? "homeGrid" : "") +
    '">' +
    ids.filter(i => available(R(i))).map((i, j) => card(i, late || j > 7)).join("") +
    "</div>";
  const rail = (t, ids, a) =>
    `<section class="block"><div class="head"><h2>${t}</h2>${btn(a, "عرض الكل", "more")}</div>${grid(ids.slice(0, 4))}</section>`;
  function home() {
    let featured = [48, 51, 45, 53],
      popular = [41, 43, 42, 44],
      recent = lastSeen().filter(i => ![...featured, ...popular].includes(i));
    return (
      '<div class="wrap quiet">' +
      storefront() +
      rail("وصل حديثًا", featured, "nasj") +
      rail("معاطف الشتاء", popular, "winter") +
      (recent.length ? rail("شاهدتها مؤخراً", recent, "history") : "") +
      '<div class="catalogLink">' +
      btn("all", "تصفح كل المنتجات", "secondary") +
      "</div></div>"
    );
  }
  const norm = s =>
    s
      .toLowerCase()
      .replace(/[إآأ]/g, "ا")
      .replace(/[ة]/g, "ه")
      .replace(/[\u064b-\u065f]/g, "")
      .replace(/ى/g, "ي")
      .replace(/ـ/g, "")
      .trim();
  function matches(p, t) {
    let text = norm(
      [
        p.brand,
        p.title,
        cats[p.cat],
        p.keys,
        p.seller,
        p.path.replace(/[-/]/g, " "),
        p.used ? "مستعمل" : "جديد",
      ].join(" ")
    );
    return norm(t)
      .split(/\s+/)
      .every(w => text.includes(w));
  }
  function filtered() {
    let list = records.filter(
      p => available(p) &&
        (cat === -1 || p.cat === cat) &&
        (!q || matches(p, q)) &&
        (!onlyNew || !p.used) &&
        p.price <= priceRange &&
        (!brandChoice || p.brand === brandChoice) &&
        (!sizeChoice || sizes(p).includes(sizeChoice))
    );
    let seq =
      view === "nasj"
        ? nasjIDs
        : view === "all"
          ? [...nasjIDs, ...catalog.map((_, i) => i)]
          : view === "fav"
            ? db.fav
            : view === "history"
              ? lastSeen()
              : view === "deals"
                ? bundle
                : view === "winter"
                  ? winterIDs
                  : null;
    if (!seq && sort === "relevance")
      list.sort((a, b) => Number(!!b.origin) - Number(!!a.origin));
    if (seq)
      list = list
        .filter(p => seq.includes(p.id))
        .sort((a, b) => seq.indexOf(a.id) - seq.indexOf(b.id));
    if (view === "fashion")
      list = list.filter(p => [11, 7, 10, 4, 5, 2].includes(p.cat));
    if (view === "tech") list = list.filter(p => [0, 1].includes(p.cat));
    const cmp = {
      low: (a, b) => a.price - b.price,
      high: (a, b) => b.price - a.price,
      discount: (a, b) => b.off - a.off,
      stars: (a, b) => b.stars - a.stars,
    };
    if (cmp[sort]) list.sort(cmp[sort]);
    return list.map(p => p.id);
  }
  const empty = (icon, t, s, a = "home", label = "العودة للتسوق") =>
    '<div class="empty">' +
    ico(icon) +
    "<h3>" +
    t +
    '</h3><p class="muted">' +
    s +
    "</p>" +
    btn(a, label, "primary") +
    "</div>";
  const resetFilters = () => {
    sort = "relevance";
    onlyNew = false;
    brandChoice = "";
    priceRange = Infinity;
    sizeChoice = "";
  };
  function resultsView() {
    const ids = filtered(),
      title =
        {
          nasj: "تشكيلة تركيا ومصر",
          fav: "المفضلة",
          deals: "عروض اليوم",
          history: "شاهدتها مؤخراً",
          winter: "تشكيلة الشتاء",
          tech: "إلكترونيات مختارة",
          fashion: "الأزياء والإكسسوارات",
          search: "نتائج البحث عن «" + esc(q) + "»",
        }[view] ||
        cats[cat] ||
        "كل المنتجات";
    const select = (id, title, items, active) =>
      '<select id="' +
      id +
      '" aria-label="' +
      title +
      '">' +
      items
        .map(
          ([k, t]) =>
            '<option value="' +
            esc(k) +
            '" ' +
            (k === active ? "selected" : "") +
            ">" +
            esc(t) +
            "</option>"
        )
        .join("") +
      "</select>";
    const allowed = records.filter(
      p => available(p) &&
        (cat === -1 || p.cat === cat) &&
        (!q || matches(p, q)) &&
        (view !== "winter" || winterIDs.includes(p.id)) &&
        (view !== "nasj" || p.origin)
    );
    const brands = [...new Set(allowed.map(p => p.brand))],
      opts = [...new Set(allowed.flatMap(sizes))];
    const emptyFavorites = view === "fav" && !db.fav.length;
    const filters = emptyFavorites ? "" : `<div class="filters">
 ${select("category", "القسم", [[-1, "جميع الأقسام"], ...cats.map((a, i) => [i, a]).filter(([i]) => visibleCategoryIds.has(i) && (view === "nasj" ? [11, 10, 7, 2].includes(i) || i >= 12 : view === "winter" ? [10, 7].includes(i) : true))], cat)}
 ${select("label", "المتجر أو الماركة", [["", "المتجر أو الماركة"], ...brands.map(b => [b, b])], brandChoice)}
 ${select("budget", "السعر", [[Infinity, "السعر"], ...[100, 250, 500, 1000, 2000].map(b => [b, "حتى " + b + " ر.س"])], priceRange)}
 ${opts.length ? select("fit", "المقاس", [["", "المقاس"], ...opts.map(t => [t, t])], sizeChoice) : ""}
 <label><input id="new" type="checkbox" ${onlyNew ? "checked" : ""}>جديد فقط</label>
 <div class="grow"></div>
 ${select("sort", "ترتيب حسب", Object.entries({ relevance: "ترتيب حسب", low: "السعر من الأقل", high: "السعر من الأعلى", discount: "أعلى خصم", stars: "الأعلى تقييماً" }), sort)}
 ${btn("clear", "مسح الفلاتر", "link")}</div>`;
    return `<div class="wrap browse"><div class="crumb">${btn("home", "الرئيسية")} / ${title}</div><div class="pair"><h1>${title}</h1><span class="muted">${ids.length} منتج</span></div>
 ${filters}
 ${ids.length ? grid(ids) : emptyFavorites ? empty("heart", "مفضلتك فارغة", "اضغط على القلب بجانب أي منتج لحفظه.") : empty("search", "ما لقينا منتجات مطابقة", "جرّب تغيير القسم أو مسح الفلاتر أو البحث باسم مختصر.", "all", "عرض كل المنتجات")}</div>`;
  }
  function render() {
    header();
    $("#main").innerHTML = view === "home" ? home() : resultsView();
    syncPageMetadata();
  }
  const PUBLIC_SITE_ORIGIN = synthetic ? (window.location?.origin || "https://preview-fixture.invalid") : "https://nasj-store.vercel.app";
  const metadataSelectors = {
    description: 'meta[name="description"]',
    ogTitle: 'meta[property="og:title"]',
    ogDescription: 'meta[property="og:description"]',
    ogUrl: 'meta[property="og:url"]',
    twitterTitle: 'meta[name="twitter:title"]',
    twitterDescription: 'meta[name="twitter:description"]',
    canonical: 'link[rel="canonical"]',
  };
  const initialPageMetadata = {
    title: document.title,
    ...Object.fromEntries(
      Object.entries(metadataSelectors).map(([key, selector]) => {
        const node = document.querySelector(selector);
        return [key, key === "canonical" ? node?.href || "" : node?.content || ""];
      })
    ),
  };
  const setPageMetadata = values => {
    document.title = values.title;
    Object.entries(metadataSelectors).forEach(([key, selector]) => {
      const meta = document.querySelector(selector);
      if (meta) meta[key === "canonical" ? "href" : "content"] = values[key];
    });
  };
  const demoDisclosure = "البيانات والأسعار توضيحية؛ لا تتوفر عمليات شراء أو دفع فعلية.";
  const pageMetadataUrl = () => {
    const url = new URL(window.location?.pathname || "/", PUBLIC_SITE_ORIGIN);
    const params = new URLSearchParams(window.location?.search || "");
    storeUrlKeys.forEach(key => {
      const value = params.get(key);
      if (value !== null) url.searchParams.set(key, value);
    });
    return url.href;
  };
  function syncPageMetadata(product = null) {
    if (window.location?.pathname !== "/") return;
    const pageUrl = pageMetadataUrl();
    if (product) {
      const productTitle = String(product.title || "منتج").trim().slice(0, 42);
      const seller = String(product.seller || product.brand || "").trim().slice(0, 30);
      const title = `${productTitle} — نَسْج (نسخة تجريبية)`;
      const summary = `تفاصيل ${productTitle}${seller ? " من " + seller : ""} في نموذج نَسْج التجريبي. `;
      const description = summary.slice(0, 160 - demoDisclosure.length) + demoDisclosure;
      setPageMetadata({
        title,
        description,
        ogTitle: title,
        ogDescription: description,
        ogUrl: pageUrl,
        twitterTitle: title,
        twitterDescription: description,
        canonical: pageUrl,
      });
      return;
    }
    if (detailId !== null) {
      const currentProduct = R(detailId);
      if (currentProduct) return syncPageMetadata(currentProduct);
    }
    if (view === "home") {
      setPageMetadata({ ...initialPageMetadata, ogUrl: pageUrl, canonical: pageUrl });
      return;
    }
    const viewTitles = {
      nasj: "تشكيلة تركيا ومصر",
      fav: "المفضلة",
      deals: "العروض",
      history: "شوهدت مؤخرًا",
      winter: "تشكيلة الشتاء",
      tech: "إلكترونيات مختارة",
      fashion: "الأزياء والإكسسوارات",
      search: `نتائج البحث عن ${q.trim() || "منتجات"}`,
      all: "كل المنتجات",
    };
    const label = String(
      view === "list" ? cats[cat] || "كل المنتجات" : viewTitles[view] || cats[cat] || "المنتجات"
    ).trim();
    const title = `${label.slice(0, 44)} — نَسْج (نسخة تجريبية)`;
    const summary = `استكشف ${label} في نموذج نَسْج التجريبي. `;
    const description = summary.slice(0, 160 - demoDisclosure.length) + demoDisclosure;
    setPageMetadata({
      title,
      description,
      ogTitle: title,
      ogDescription: description,
      ogUrl: pageUrl,
      twitterTitle: title,
      twitterDescription: description,
      canonical: pageUrl,
    });
  }
  function nav(next, id = -1, query = "") {
    if (pop.open) pop.close();
    q = query;
    resetFilters();
    detailId = null;
    cat = +id;
    scope = next === "search" ? cat : -1;
    view = next;
    syncStoreUrl("push");
    render();
    window.scrollTo(0, 0);
  }
  function footer() {
    $("#foot").innerHTML =
      `<div class="wrap"><div class="footgrid"><div>${brand()}<p>نَسْج متجر متخصص في الأقمشة والمنسوجات والملابس.</p></div>
 <div><h3>حسابي</h3>${btn("account", "الملف الشخصي")}${btn("orders", "طلباتي")}${btn("fav", "المفضلة")}</div>
 <div><h3>عن نَسْج</h3>${btn("terms:about", "من نحن")}${btn("sample", "اطلب عيّنة")}</div>
 <div><h3>خدمة العملاء</h3>${btn("track", "تتبّع طلبك")}${btn("terms:ship", "الشحن والتوصيل")}${btn("terms:return", "الإرجاع والاسترداد")}${btn("terms:protect", "حماية المشتري")}</div>
 <div><h3>البيع على نَسْج</h3>${btn("sell", "أضف منتجك")}${btn("terms:seller", "اتفاقية البائع")}${btn("pdf", "بنود نَسْج وآلية العمل PDF")}</div></div>
 <div class="footnote">نَسْج | NASJ • نسخة تجريبية • بيانات المنتجات والبائعين والتقييمات والأسعار والعروض توضيحية. لا يتم تحصيل أموال أو إرسال طلبات للناقل. تُحفظ السلة والطلبات التجريبية في حساب ضيف مرتبط بهذا المتصفح. المقاسات المعروضة أمثلة توضيحية. صور التشكيلة من مشروع نَسْج، وصور المنتجات الأخرى من DummyJSON وصور حملة الشتاء من Unsplash.</div></div>`;
  }
  function dialog(t, s, cl = "") {
    pop.className = cl;
    pop.innerHTML =
      '<div class="pair bar"><h2 id="panelTitle">' +
      t +
      "</h2>" +
      btn("close", ico("close"), "round", "إغلاق") +
      '</div><div class="body">' +
      s +
      "</div>";
    if (!pop.open) pop.showModal();
    pop.scrollTop = 0;
  }
  let timer;
  function toast(str) {
    clearTimeout(timer);
    $(".popmsg")?.remove();
    $("#msg").style.display = "none";
    let m = $("#msg");
    if (pop.open) {
      m = document.createElement("div");
      m.className = "popmsg";
      m.role = "status";
      pop.append(m);
    }
    m.textContent = str;
    m.style.display = "block";
    timer = setTimeout(() => (m.style.display = "none"), 2300);
  }

  const sizes = p =>
    Array.isArray(p?.sizes) ? p.sizes :
    p.cat === 11
      ? ["2–3", "4–5", "6–7", "8–9"]
      : p.id === 52
        ? ["26", "27", "28", "29", "30"]
        : p.cat === 2
          ? [25, 53].includes(p.id)
            ? ["36", "37", "38", "39", "40"]
            : ["40", "41", "42", "43", "44", "45"]
          : [7, 10].includes(p.cat)
          ? ["XS", "S", "M", "L", "XL", "2XL", "3XL"]
            : [];
  const colors = p => (Array.isArray(p?.colors) ? p.colors : []);
  const designs = p => (Array.isArray(p?.designs) ? p.designs : []);
  const picker = (kind, label, list, current) =>
    list.length
      ? "<div><b>" + label + '</b><div class="row wrapline" style="margin-top:7px">' + list.map(v => btn(kind + ":" + v, esc(v), "size option-" + kind + (v === current ? " active" : ""))).join("") + "</div></div>"
      : "";
  const markPicked = (selector, el) =>
    root.querySelectorAll(selector).forEach(b => b.classList.toggle("active", b === el));
  function sanitizeCartLine(line) {
    const p = R(line.id);
    if (!p) return line;
    const out = { ...line, size: sizes(p).includes(line.size) ? line.size : "" };
    if (line.color) out.color = colors(p).includes(line.color) ? line.color : "";
    if (line.design) out.design = designs(p).includes(line.design) ? line.design : "";
    return out;
  }
  function cartIssue() {
    for (const line of db.cart) {
      const p = R(line.id), title = p?.title || "أحد المنتجات";
      if (!p) return "أحد المنتجات لم يعد متاحًا. احذفه من السلة ثم أعد المحاولة.";
      if (sizes(p).length && !sizes(p).includes(line.size)) return "اختر مقاس " + title + " قبل التأكيد.";
      if (colors(p).length && !colors(p).includes(line.color)) return "اختر لون " + title + " قبل التأكيد.";
      if (designs(p).length && !designs(p).includes(line.design)) return "اختر تصميم " + title + " قبل التأكيد.";
    }
    return "";
  }
  function stepper(key, n) {
    return (
      '<div class="num">' +
      btn("plus:" + key, ico("plus"), "", "زيادة الكمية") +
      "<b>" +
      n +
      "</b>" +
      btn("minus:" + key, ico("minus"), "", "تقليل الكمية") +
      "</div>"
    );
  }
  let detailId = null,
    previousY = 0;
  const storeViews = new Set(["home", "list", "all", "fav", "deals", "fashion", "nasj", "winter", "history", "tech", "search"]);
  const storeUrlKeys = ["view", "cat", "scope", "q", "product", "sort", "new", "brand", "max", "size"];
  function syncStoreUrl(mode = "push") {
    if (window.location?.pathname !== "/") return;
    const params = new URLSearchParams(window.location.search || "");
    storeUrlKeys.forEach(key => params.delete(key));
    if (view !== "home") params.set("view", view);
    if (cat !== -1) params.set("cat", String(cat));
    if (scope !== -1) params.set("scope", String(scope));
    if (q) params.set("q", q.slice(0, 90));
    if (detailId !== null) params.set("product", String(detailId));
    if (sort !== "relevance") params.set("sort", sort);
    if (onlyNew) params.set("new", "1");
    if (brandChoice) params.set("brand", brandChoice);
    if (Number.isFinite(priceRange)) params.set("max", String(priceRange));
    if (sizeChoice) params.set("size", sizeChoice);
    const query = params.toString();
    const path = window.location.pathname || "/";
    const url = path + (query ? "?" + query : "") + (window.location.hash || "");
    const current = path + (window.location.search || "") + (window.location.hash || "");
    const method = mode === "replace" ? "replaceState" : "pushState";
    if (url !== current && typeof window.history?.[method] === "function")
      window.history[method]({ source: "nasj-store" }, "", url);
  }
  function restoreStoreUrl() {
    if (window.location?.pathname !== "/") return false;
    const params = new URLSearchParams(window.location.search || "");
    const requestedView = params.get("view") || "home";
    view = storeViews.has(requestedView) ? requestedView : "home";
    const requestedCategory = Number(params.get("cat"));
    cat = params.has("cat") && visibleCategoryIds.has(requestedCategory) ? requestedCategory : -1;
    const requestedScope = Number(params.get("scope"));
    scope = params.has("scope") && visibleCategoryIds.has(requestedScope) ? requestedScope : -1;
    q = (params.get("q") || "").slice(0, 90);
    const requestedSort = params.get("sort");
    sort = ["relevance", "low", "high", "discount", "stars"].includes(requestedSort) ? requestedSort : "relevance";
    onlyNew = params.get("new") === "1";
    brandChoice = (params.get("brand") || "").slice(0, 100);
    const requestedPrice = Number(params.get("max"));
    priceRange = params.has("max") && Number.isFinite(requestedPrice) && requestedPrice >= 0 ? requestedPrice : Infinity;
    sizeChoice = (params.get("size") || "").slice(0, 80);
    detailId = null;
    const productId = Number(params.get("product"));
    if (params.has("product") && Number.isInteger(productId) && available(R(productId)))
      details(productId, false, false);
    else render();
    return true;
  }
  function details(id, quick = false, syncHistory = true) {
    const p = R(id);
    selected = "";
    selectedColor = "";
    selectedDesign = "";
    qty = 1;
    const opts = sizes(p);
    const colorOpts = colors(p), designOpts = designs(p);
    if (opts.length === 1) selected = opts[0];
    if (colorOpts.length === 1) selectedColor = colorOpts[0];
    if (designOpts.length === 1) selectedDesign = designOpts[0];
    db.history = [p.id, ...lastSeen().filter(i => i !== p.id)].slice(0, 12);
    save();
    const photos = Array.from({ length: counts[id] }, (_, i) =>
      btn(
        "thumb:" + id + ":" + (i + 1),
        img(id, i + 1),
        i ? "" : "active",
        "الصورة " + (i + 1)
      )
    ).join("");
    const gallery =
      '<div class="gallery"><div class="stage ' +
      (id >= 45 ? "nasjStage" : id >= 40 ? "coat" : "") +
      '">' +
      img(id) +
      '</div><div class="thumbs">' +
      photos +
      "</div></div>";
    const info = `<div class="stack productInfo"><div class="pair">${btn("brand:" + id, p.brand, "link")}${stars(p)}</div><h2>${p.title}</h2><div class="amount">${price(p.price)}${oldPrice(p)}${p.off ? '<span class="tag">وفر ' + p.off + "٪</span>" : ""}</div>
 <p class="muted">الحالة • ${p.used ? "مستعمل بحالة جيدة، آثار استخدام خفيفة على الإطار" : "جديد"}<br>يباع بواسطة ${btn("seller:" + id, p.seller, "link")}${p.origin && !p.merchantSizes ? "<br>الشحن من المصنع مباشرة إلى بابك" : ""}</p>
 ${opts.length ? "<div><b>اختر المقاس" + (!p.merchantSizes && p.cat === 11 ? " بالعمر (سنوات)" : "") + '</b><div class="row wrapline" style="margin-top:7px" dir="ltr">' + opts.map(s => btn("size:" + esc(s), esc(s), "size option-size")).join("") + "</div></div>" : ""}
 ${picker("color", "اختر اللون", colorOpts, selectedColor)}
 ${picker("design", "اختر التصميم", designOpts, selectedDesign)}
 <div class="prodMeta"><div><span>القسم</span><b>${cats[p.cat]}</b></div><div><span>رقم المنتج</span><b>NS-${1000 + p.id}</b></div>${p.origin ? "<div><span>بلد المنشأ</span><b>" + p.origin + "</b></div>" : '<div><span>التوفير</span><b class="green">' + money(p.before - p.price) + " ر.س</b></div>"}</div></div>`;
    const actions = `<div class="stack buyPanel">
 <div><div class="row">${ico("truck")}<strong>التوصيل إلى ${esc(db.city)}</strong></div><p>خلال يومين إلى 5 أيام عمل بعد الشحن</p><small>أجرة الشحن 25 ر.س لكل بائع</small></div>
 <div class="pair">الكمية <div id="qty">${stepper("item", 1)}</div></div>
 <div class="row">${btn("add:" + id, ico("cart") + "أضف إلى السلة", "primary grow")}${heart(id, "secondary")}</div>
 ${btn("buy:" + id, "اشتر الآن", "black full")}${garments.some(g => g.id === id) ? btn("sample:" + id, sampleShirt + "طلب عيّنة", "secondary full") : ""}<div class="row">${ico("shield")}${btn("terms:return", "شروط الإرجاع وحماية المشتري", "link")}</div>
 ${quick ? btn("product:" + id, "التفاصيل والمنتجات المشابهة", "link") : ""}</div>`;
    if (quick) {
      dialog(
        cats[p.cat],
        '<div class="pf peekPane">' +
          gallery +
          '<div class="stack">' +
          info +
          actions +
          "</div></div>",
        "wide"
      );
      return;
    }
    if (pop.open) pop.close();
    if (detailId === null) previousY = window.scrollY;
    detailId = p.id;
    if (syncHistory) syncStoreUrl("push");
    syncPageMetadata(p);
    const others = records
      .filter(b => available(b) && b.id !== p.id)
      .sort(
        (a, b) =>
          (b.cat === p.cat) - (a.cat === p.cat) ||
          Number(!!b.origin) - Number(!!a.origin)
      )
      .slice(0, 8);
    $("#main").innerHTML =
      '<div class="wrap single"><div class="crumb">' +
      btn("returnlist", "رجوع", "link") +
      " / " +
      btn("home", "الرئيسية") +
      " / " +
      btn("cat:" + p.cat, cats[p.cat]) +
      " / " +
      p.brand +
      '</div><div class="pf pageInfo">' +
      gallery +
      info +
      actions +
      "</div>" +
      rail(
        "قد يعجبك أيضاً",
        others.map(b => b.id),
        "all"
      ) +
      "</div>";
    window.scrollTo(0, 0);
  }
  function product(id, syncHistory = true) {
    if (!available(R(id))) return toast("هذا المنتج غير متاح حاليًا");
    details(id, false, syncHistory);
  }
  function add(id, size, n = 1, color = "", design = "") {
    let p = R(id);
    if (sizes(p).length && !sizes(p).includes(size)) {
      toast("اختر المقاس أولا");
      return false;
    }
    if (colors(p).length && !colors(p).includes(color)) {
      toast("اختر اللون أولا");
      return false;
    }
    if (designs(p).length && !designs(p).includes(design)) {
      toast("اختر التصميم أولا");
      return false;
    }
    size = size || "";
    color = color || "";
    design = design || "";
    const prev = db.cart.find(i => i.id === p.id && i.size === size && (i.color || "") === color && (i.design || "") === design);
    if ((prev?.qty || 0) + n > 10) {
      toast("الحد الأقصى 10 قطع من الخيار نفسه");
      return false;
    }
    if (prev) prev.qty += n;
    else db.cart.push({ id: p.id, size, ...(color ? { color } : {}), ...(design ? { design } : {}), qty: n });
    syncBasket();
    header();
    return true;
  }
  function totals(cart = db.cart, protect = false, promo=null) {
    const goods = cart.reduce((sum, i) => sum + Math.round(R(i.id).price * 100) * i.qty, 0) / 100,
      ship = new Set(cart.map(i => R(i.id).seller)).size * 25,
      fee = protect && goods ? 5 : 0;
    const discount=promo?Math.round(Math.round(goods*100)*promo.percent/100)/100:0;
    return {goods,ship,fee,discount,total:Math.round((goods+ship+fee-discount)*100)/100};
  }
  function summary(b) {
    return (
      '<div class="summary">' +
      [
        ["قيمة المنتجات", b.goods],
        ...(b.discount?[["خصم الكود",-b.discount]]:[]),
        ["الشحن من الباب إلى الباب", b.ship],
        ...(b.fee ? [["حماية المشتري الاختيارية", b.fee]] : []),
        ["الإجمالي", b.total],
      ]
        .map(
          ([s, v], i, a) =>
            '<div class="pair ' +
            (i === a.length - 1 ? "total" : "") +
            '">' +
            s +
            price(v) +
            "</div>"
        )
        .join("") +
      "</div>"
    );
  }
  function cart() {
    let lines = db.cart
      .map((it, i) => {
        const p = R(it.id);
        const options = [it.size ? "المقاس " + esc(it.size) : "", it.color ? "اللون " + esc(it.color) : "", it.design ? "التصميم " + esc(it.design) : ""].filter(Boolean).map(s => " • " + s).join("");
        return `<div class="lineitem"><div class="pic">${img(p.id)}</div><div><strong>${p.brand} • ${p.title}</strong><div class="muted">${p.seller}${options}</div><div class="pair">${price(p.price * it.qty)}${btn("remove:" + i, ico("trash"), "muted", "إزالة المنتج")}</div>${stepper(i, it.qty)}</div></div>`;
      })
      .join("");
    dialog(
      "سلة التسوق (" + count() + ")",
      lines
        ? lines +
            summary(totals()) +
            '<p class="muted">يحتسب الشحن مرة واحدة لكل بائع بقيمة 25 ر.س.</p>' +
            btn("checkout", "إتمام الشراء", "primary full margin") +
            btn("close", "متابعة التسوق", "ghost full")
        : empty("cart", "سلتك فارغة", "اختر منتجاتك المفضلة وأضفها إلى السلة."),
      "side"
    );
  }
  const cityOptions = () =>
    cities
      .map(
        c =>
          "<option " + (c === db.city ? "selected" : "") + ">" + c + "</option>"
      )
      .join("");
  let coupon=null;
  async function checkCoupon(){
    const field=$("#promo");
    const code=field.value.trim().toUpperCase();
    const result=$("#couponResult");
    if(!code||placing)return;
    coupon=null;
    result.textContent="جارٍ التحقق…";
    try{
      const res=await fetch("/api/coupon",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code}),signal});
      const data=await res.json();
      if(field!==$("#promo")||code!==field.value.trim().toUpperCase())return;
      if(!res.ok||data.code!==code||!Number.isInteger(data.percent))throw Error();
      coupon=data;
      result.textContent="تم تطبيق خصم "+data.percent+"٪ على المنتجات";
    }catch{result.textContent="تعذّر تطبيق الكود. تحقق من الكود وصلاحيته."}
    if(field===$("#promo"))$("#breakdown").innerHTML=summary(totals(db.cart,$("#protection").checked,coupon));
  }
  function checkout() {
    coupon=null;
    if (!db.cart.length) return cart();
    dialog(
      "مراجعة الطلب",
      `<form class="stack" id="pay"><div class="notice">تجربة شراء فقط. لا تدخل أي بيانات بنكية أو عنوان شخصي. لن تخصم أي أموال.</div>
 <label>مدينة التوصيل<select name="city" class="full">${cityOptions()}</select></label><p class="muted">عنوان تجريبي • التوصيل إلى الباب خلال يومين إلى 5 أيام عمل بعد الشحن.</p>
 <div><b>طريقة الدفع التجريبية</b><div class="row wrapline margin">${["مدى", "Apple Pay", "Visa"].map((s, i) => '<label class="check"><input type="radio" name="method" value="' + s + '" ' + (!i ? "checked" : "") + ">" + s + "</label>").join("")}</div></div>
 <div class="info"><label class="check"><input id="protection" type="checkbox" name="protect"><span><b>حماية إضافية للطلب مقابل 5 ر.س</b>متابعة خاصة لمطالبة النقل. حقوقك النظامية محفوظة دون الاشتراك.</span></label></div>
 <label>نتيجة محاكاة الدفع<select name="scenario" class="full"><option value="approved">قبول الدفع التجريبي</option><option value="declined">رفض الدفع واختبار إعادة المحاولة</option></select></label>
 ${cloud?'<label>كود الخصم (اختياري)</label><div class="row"><input id="promo" name="promo" class="field" aria-label="كود الخصم" maxlength="24" dir="ltr">'+btn("coupon","تطبيق","secondary")+'</div><div role="status" id="couponResult"></div>':""}
 <div id="breakdown">${summary(totals())}</div><label class="check"><input type="checkbox" required name="ok"><span>راجعت الإجمالي وأوافق على شروط الشحن والإرجاع.</span></label>
 <div class="pair">${btn("terms:ship", "الشحن", "link")}${btn("terms:return", "الإرجاع", "link")}${btn("pdf", "كامل البنود", "link")}</div><button class="primary full">تأكيد الطلب التجريبي</button>${btn("cart", "تعديل السلة", "link")}</form>`,
      "side"
    );
  }
  function order(form) {
    if (!db.cart.length) return;
    if (form.get("promo")?.trim()&&!coupon)return toast("طبّق الكود أو امسح الحقل قبل التأكيد");
    if (form.get("scenario") === "declined") return toast("رفض الدفع التجريبي. لم يُنشأ طلب وسلتك محفوظة.");
    if (cloud) return placeDemo(form);
    db.city = form.get("city");
    let id = Date.now().toString().slice(-8);
    db.orders.unshift({
      id,
      city: db.city,
      method: form.get("method"),
      items: db.cart,
      when: new Date().toLocaleDateString("ar-SA-u-ca-gregory"),
      amount: totals(db.cart, !!form.get("protect")),
      step: 0,
    });
    db.cart = [];
    save();
    header();
    orderDetails(id);
  }
  const statuses = [
    "تم تأكيد الطلب",
    "قيد التجهيز",
    "بانتظار المندوب",
    "استلم المندوب الطرد",
    "في الطريق",
    "خرج للتوصيل",
    "تم التسليم",
    "مكتمل",
  ];
  function orders() {
    dialog(
      "طلباتي",
      db.orders.length
        ? db.orders
            .map(o =>
              btn(
                "order:" + o.id,
                "<div><b>طلب رقم " +
                  o.id +
                  '</b><p class="muted">' +
                  esc(o.when) +
                  " • " +
                  esc(o.city) +
                  '</p><div class="status">' +
                  (o.issue ? (o.reply?.resolved?"تم حل الاعتراض":o.reply?"ردّت الإدارة":"اعتراض قيد المراجعة") : statuses[o.step]) +
                  "</div></div>" +
                  price(o.amount.total),
                "option"
              )
            )
            .join("")
        : empty(
            "box",
            "لا توجد طلبات بعد",
            "ستظهر هنا الطلبات التي تؤكدها في هذا المتصفح."
          ),
      "side"
    );
  }
  function orderDetails(id) {
    let o = db.orders.find(o => o.id === id);
    if (!o) return orders();
    const parcels = o.amount.parcels || Math.round(o.amount.ship / 25);
    const demo = o.amount.simulation
      ? '<div class="info stack"><b>دفع تجريبي مقبول</b><bdi>' + esc(o.amount.payment) + '</bdi>' +
        Array.from({ length: parcels }, (_, i) => '<div class="pair">شحنة تجريبية ' + (i + 1) +
          ' <bdi>SIM-' + o.id + '-' + (i + 1) + '</bdi></div>').join("") + '</div>'
      : "";
    let lines = o.items
      .map(
        i =>
          '<div class="row"><div class="miniPic">' +
          (R(i.id) ? img(i.id) : "") +
          '</div><div class="grow">' +
          esc(i.title || R(i.id)?.title || "منتج سابق") +
          '<div class="muted">الكمية ' +
          i.qty +
          (i.size ? " • المقاس " + esc(i.size) : "") +
          (i.color ? " • اللون " + esc(i.color) : "") +
          (i.design ? " • التصميم " + esc(i.design) : "") +
          "</div></div>" +
          price((i.price ?? R(i.id)?.price ?? 0) * i.qty) +
          "</div>"
      )
      .join("");
    dialog(
      "طلب رقم " + o.id,
      `<div class="stack"><div class="notice">محاكاة فقط • لم يُخصم أي مبلغ ولم تُرسل شحنة حقيقية.</div>${demo}<div class="pair"><b>${esc(o.city)}</b><span>${esc(o.method)} • ${esc(o.when)}</span></div>
 <div class="info stack">${statuses.map((s, j) => '<div class="row ' + (j <= o.step ? "status" : "muted") + '">' + (j <= o.step ? ico("check") : '<span style="width:20px">○</span>') + s + "</div>").join("")}</div>
 ${lines}${summary(o.amount)}
 ${o.issue ? '<div class="info"><b>اعتراض رقم ' + id + (o.reply?.resolved?" • مغلق":" • قيد المراجعة")+"</b><p>"+esc(o.issue)+"</p><p>"+(o.reply?"رد الإدارة • "+esc(o.reply.response):o.cloud?"وصل اعتراضك إلى المتجر. حدّث الصفحة لمتابعة الرد.":"محفوظ على هذا الجهاز فقط")+"</p></div>" : (o.step < 7 ? btn("advance:" + id, o.step === 6 ? "تأكيد مطابقة المنتج" : "محاكاة المرحلة التالية", "primary") : "") + btn("dispute:" + id, o.step >= 6 ? "طلب إرجاع أو فتح نزاع" : "فتح اعتراض", "secondary")}
 ${btn("orders", "جميع الطلبات", "link")}</div>`,
      "side"
    );
  }
  function terms(k) {
    const edits=storeData?.terms?.find(row=>row.topic===k)?.sections;
    if (Object.hasOwn(customerGuides, k)) {
      const [title, intro, ...base] = customerGuides[k];
      const sections=edits||base;
      const related = k === "return" ? "protect" : "return";
      dialog(title, `<article class="policyGuide">
        <header><span class="nasjIcon"><img alt="" src="${logoSrc}"></span><p>${esc(intro)}</p></header>
        <aside><strong>نسخة تجريبية</strong> لا تُحصّل مبالغ ولا تُنفّذ شحنات أو استردادات فعلية. يصل اعتراض الطلب المتزامن إلى إدارة نَسْج فقط.</aside>
        ${sections.map(([heading, body]) => `<section><h3>${esc(heading)}</h3><p>${esc(body)}</p></section>`).join("")}
        <footer>
          ${btn("orders", "طلباتي", "primary")}
          ${btn("terms:" + related, customerGuides[related][0], "secondary")}
          <a class="guideLink" href="/terms/Nasj.pdf" target="_blank" rel="noopener noreferrer">${ico("document")}البنود الكاملة <bdi>PDF</bdi></a>
        </footer>
      </article>`, "side");
      return;
    }
    const [title, ...ps] = policies[k];
    dialog(
      title,
      '<div class="stack">' +
        (edits?edits.map(([h,p])=>"<section><h3>"+esc(h)+"</h3><p>"+esc(p)+"</p></section>"):ps.map(p => "<p>" + esc(p) + "</p>")).join("") +
        btn("pdf", "عرض جميع البنود PDF", "primary") +
        btn("close", "إغلاق", "secondary") +
        "</div>"
    );
  }
  function account() {
    dialog(
      "حسابي",
      `<div class="stack"><form id="profile" class="row"><input class="field" autocomplete="off" required maxlength="14" placeholder="اسم العرض في الجهاز" value="${esc(db.name)}" name="name"><button class="primary">حفظ</button></form><p class="muted">ملف محلي تجريبي على هذا المتصفح فقط.</p></div>` +
        [
          ["orders", "box", "طلباتي"],
          ["samples", "bag", "مسودات العينات"],
          ["track", "truck", "تتبّع طلبك"],
          ["fav", "heart", "المفضلة"],
          ["city", "pin", "التوصيل إلى " + esc(db.city)],
          ["sell", "shop", "البيع على نَسْج"],
          ["merchant","shop","دخول التاجر"],
          ["terms:protect", "shield", "حماية المشتري"],
          ["terms:return", "undo", "الإرجاع والاسترداد"],
          ["pdf", "document", "البنود الكاملة PDF"],
        ]
          .map(([a, i, t]) =>
            (a === "terms:protect" ? '<h3 class="guideHeading">حقوق المشتري والبنود</h3>' : "") +
            btn(
              a,
              '<span class="row">' + ico(i) + t + "</span>" + ico("left"),
              "option"
            )
          )
          .join(""),
      "side"
    );
  }
  function sell() {
    dialog(
      "بع على نَسْج",
      `<form class="stack form" id="sell"><div class="notice">نموذج تجريبي فقط: تحفظ المسودة على هذا الجهاز لمعاينة البيانات؛ لا يُنشأ حساب بائع ولا تُنشر المنتجات للآخرين.</div><label>اسم المنتج<input name="title" maxlength="70" class="field" required></label>
 <div class="between"><label>القسم<select name="category">${cats.map((n, i) => visibleCategoryIds.has(i) ? "<option>" + n + "</option>" : "").join("")}</select></label><label>الحالة<select name="state"><option>جديد</option><option>مستعمل</option></select></label></div>
 <label>الوصف وأي عيوب<textarea name="details" class="field" required maxlength="600"></textarea></label>
 <div class="between"><label>السعر بالريال<input type="number" min="1" max="999999" required step=".01" name="price" class="field" id="asking"></label><label>وزن الطرد بالكيلو<input type="number" name="kg" min="0.01" step=".01" required class="field"></label></div>
 <label>مدينة الاستلام<select name="city">${cityOptions()}</select></label>
 <div class="info" id="fees">تقدير توضيحي فقط: عمولة افتراضية 5٪ غير معتمدة وغير ملزمة. لا توجد مبيعات أو رسوم فعلية.</div>
 ${btn("pdf", "استعراض بنود البائع", "link")}<label style="display:flex" class="check"><input type="checkbox" required>أؤكد أن هذه مسودة تجريبية محلية فقط، ولا تنشئ اتفاقًا أو عرضًا للبيع.</label><button class="primary">حفظ مسودة</button>
 </form><div class="margin"><h3>مسوداتي (${db.drafts.length})</h3>${db.drafts.map((d, j) => '<div class="pair margin"><div><b>' + esc(d.title) + '</b><div class="muted">' + esc(d.state) + " • " + esc(d.city) + " • " + money(d.price) + " ر.س</div></div>" + btn("delete:" + j, ico("trash"), "round", "حذف المسودة") + "</div>").join("")}</div>`,
      "side"
    );
  }

  function pdf() {
    window.open("/terms/Nasj.pdf", "_blank", "noopener,noreferrer");
  }
  const garments = [
    [48, "فستان مناسبات", "Occasion dress"],
    [51, "طقم رجالي", "Men’s set"],
    [45, "طقم أطفال", "Kids’ set"],
    [50, "تنورة", "Skirt"],
    [47, "فستان سهرة", "Evening dress"],
    [49, "بيجامة", "Pajamas"],
    [46, "فستان أطفال", "Girls’ dress"],
    [41, "معطف", "Coat"],
  ].map(([id, ar, en]) => ({ id, ar, en, image: photo(id) }));
  let garment = null,
    language = "ar",
    sampleSize = "",
    sampleDescription = "",
    sampleNotes = "",
    sampleName = "",
    samplePhone = "",
    sampleCity = "الرياض";
  const DESIGN_OPTION_GROUPS = {
    silhouette: { title: ["القَصّة/الشكل العام", "Silhouette"], items: [["قصة A-line", "قصة حرف A", "A-line"], ["مستقيم", "مستقيم", "Straight"], ["حورية البحر", "حورية البحر", "Mermaid"], ["قصة إمبراطورية", "قصة إمبراطورية", "Empire waist"], ["لفّ", "قصة لفّ", "Wrap"], ["واسع", "واسع/مريح", "Relaxed"], ["غير متماثل", "غير متماثل", "Asymmetric"], ["قفطان", "قفطان", "Kaftan"]] },
    neckline: { title: ["الرقبة/الياقة", "Neckline"], items: [["دائري", "دائري", "Round"], ["V", "شكل V", "V-neck"], ["مربع", "مربع", "Square"], ["قارب", "قارب", "Boat"], ["قلب", "قلب", "Sweetheart"], ["مرتفع", "مرتفع", "High"], ["كتف مكشوف", "كتف مكشوف", "Off-shoulder"], ["هالتر", "هالتر", "Halter"]] },
    sleeves: { title: ["الأكمام", "Sleeves"], items: [["دون أكمام", "دون أكمام", "Sleeveless"], ["قصير", "قصير", "Short"], ["طويل", "طويل", "Long"], ["منفوخ", "منفوخ", "Puff"], ["جرس", "جرس", "Bell"], ["واسع من الأسفل", "واسع من الأسفل", "Flared"], ["كاب", "كاب", "Cape"], ["كتف واحد", "كتف واحد", "One shoulder"]] },
    construction: { title: ["التشكيل والتفاصيل الإنشائية", "Construction details"], items: [["كسرات", "كسرات", "Pleats"], ["تجميع/زمّ", "تجميع أو زمّ", "Gathers"], ["بنس لتشكيل القوام", "بنس", "Darts"], ["درابيه/ثنيات ناعمة", "درابيه/ثنيات ناعمة", "Draping/cowl"], ["كشكشة", "كشكشة", "Ruffles"], ["شق", "شق جانبي أو خلفي", "Slit"], ["حزام", "حزام", "Belt"], ["جيوب", "جيوب", "Pockets"]] },
    closure: { title: ["الإغلاق والإكسسوارات الإنشائية", "Closures"], items: [["سحّاب مخفي", "سحّاب مخفي", "Invisible zipper"], ["سحّاب حلزوني", "سحّاب حلزوني/نايلون", "Coil zipper"], ["سحّاب معدني", "سحّاب معدني", "Metal zipper"], ["أزرار أمامية", "أزرار أمامية", "Front buttons"], ["كبّاسات", "كبّاسات", "Snaps"], ["خطاف وعروة", "خطاف وعروة", "Hook and eye"], ["رباط/كورسيه", "رباط/كورسيه", "Lacing"], ["حزام ربط", "حزام ربط", "Tie belt"]] },
    embellishment: { title: ["الزخرفة والتطريز", "Embellishment"], items: [["تطريز خيطي", "تطريز خيطي", "Thread embroidery"], ["أبليكيه/قصاصات قماش", "أبليكيه/قصاصات قماش", "Appliqué"], ["خرز", "خرز", "Beading"], ["ترتر", "ترتر", "Sequins"], ["لؤلؤ أو أحجار", "لؤلؤ أو أحجار", "Pearls/stones"], ["دانتيل", "دانتيل", "Lace"], ["طباعة/رسوم", "طباعة أو رسوم", "Print/graphic"], ["شرائط أو حواف", "شرائط/حواف", "Ribbons/trims"]] },
    pattern: { title: ["النقشة والرسوم", "Pattern/print"], items: [["سادة", "سادة", "Solid"], ["زهري", "زهري", "Floral"], ["هندسي", "هندسي", "Geometric"], ["تجريدي", "تجريدي", "Abstract"], ["مخطط", "مخطط", "Stripe"], ["منقط", "منقط", "Polka dot"], ["نقشة تراثية", "نقشة تراثية", "Traditional"], ["نقشة أخرى", "نقشة أخرى", "Other pattern"]] },
  };
  const optionName = (item, language) => item[language];
  const silhouetteArt = {
    "قصة A-line": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي لقصة حرف A"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l3 13 9 29H7l9-29 3-13Z"/><path d="M17 28h14"/></svg>',
    "مستقيم": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي للقصة المستقيمة"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l5 13 3 29H11l3-29 5-13Z"/><path d="M16 29h16"/></svg>',
    "حورية البحر": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي لقصة حورية البحر"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l4 14-2 17 11 11H6l11-11-2-17 4-14Z"/><path d="M17 30h14"/></svg>',
    "قصة إمبراطورية": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي للقصة الإمبراطورية"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l4 13 9 29H6l9-29 4-13Z"/><path d="M14 25h20"/></svg>',
    "لفّ": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي لقصة اللف"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l4 13 8 29H7l9-29 3-13Z"/><path d="M16 21 32 40M32 21 17 40"/></svg>',
    "واسع": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي للقصة الواسعة"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l4 13 13 29H2l13-29 4-13Z"/><path d="M13 29h22"/></svg>',
    "غير متماثل": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي للقصة غير المتماثلة"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l4 13 12 29H4l13-29 2-13Z"/><path d="M14 29h20M7 57h36"/></svg>',
    "قفطان": '<svg viewBox="0 0 48 64" role="img" aria-label="رسم توضيحي للقفطان"><circle cx="24" cy="8" r="5"/><path d="M19 15h10l11 10-5 7-4-3v28H17V29l-4 3-5-7 11-10Z"/><path d="M24 16v41M18 30h12"/></svg>',
  };
  const DESIGN_GUIDE_IMAGES = {
    silhouette: ["/design-guides/silhouettes.jpg", "أمثلة واقعية للقصّات والشكل العام"],
    neckline: ["/design-guides/necklines.jpg", "أمثلة واقعية لأشكال الرقبة والياقة"],
    sleeves: ["/design-guides/sleeves.jpg", "أمثلة واقعية لأنواع الأكمام"],
    construction: ["/design-guides/construction-closures.jpg", "أمثلة واقعية للتشكيل والتفاصيل الإنشائية"],
    closure: ["/design-guides/construction-closures.jpg", "أمثلة واقعية للإغلاقات والإكسسوارات الإنشائية"],
    embellishment: ["/design-guides/embellishment-patterns.jpg", "أمثلة واقعية للزخارف والتطريز"],
    pattern: ["/design-guides/embellishment-patterns.jpg", "أمثلة واقعية للنقشات والرسوم"],
  };
  const sampleShirt =
    '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3-6 3 2 5 3-1v11h10V10l3 1 2-5-6-3c0 4-8 4-8 0Z"/></svg>';
  function openSample(id) {
    garment = garments.some(it => it.id === id && available(R(it.id))) ? id : null;
    sampleSize = "";
    sampleDescription = "";
    sampleNotes = "";
    sampleName = db.name || "";
    samplePhone = "";
    sampleCity = db.city || "الرياض";
    sampleStep();
  }
  function sampleStep() {
    const en = language === "en",
      t = en
        ? {
            product: "Choose a garment",
            productHint: "Select one style for your sample.",
          }
        : {
            product: "اختر القطعة",
            productHint: "حدّد قطعة واحدة لطلب عيّنة منها.",
          };
    const cards = garments
      .filter(item => available(R(item.id)))
      .map(
        item =>
          '<button type="button" data-do="garment:' +
          item.id +
          '" class="sample-v2-product ' +
          (garment === item.id ? "selected" : "") +
          '" aria-pressed="' +
          (garment === item.id) +
          '"><span class="sample-v2-product-image"><img src="' +
          item.image +
          '" alt="" loading="lazy"></span><span>' +
          optionName(item, language) +
          "</span>" +
          (garment === item.id ? "<i>" + ico("check") + "</i>" : "") +
          "</button>"
      )
      .join("");
    const inner =
      '<div dir="' +
      (en ? "ltr" : "rtl") +
      '" lang="' +
      language +
      '" class="stack sample-v2"><div class="pair"><h3 class="row"><b>1</b>' +
      sampleShirt +
      t.product +
      "</h3>" +
      btn("sampleLang", en ? "العربية" : "English", "link") +
      '</div><p class="muted">' +
      t.productHint +
      '</p><div class="sample-v2-products" role="group" aria-label="' +
      t.product +
      '">' +
      cards +
      '</div><div class="pair">' +
      btn("samples", en ? "My requests" : "طلباتي للعينات", "link") +
      '<button type="button" data-do="sampleNext" class="primary" ' +
      (garment === null ? "disabled" : "") +
      ">" +
      (en ? "Continue" : "متابعة") +
      "</button></div></div>";
    dialog(en ? "Sample request" : "طلب عيّنة", inner, "sampleModal");
  }
  function pickGarment(id) {
    if (!garments.some(item => item.id === id && available(R(item.id)))) return;
    if (garment !== id) sampleSize = "";
    garment = id;
    root.querySelectorAll(".sample-v2-product").forEach(b => {
      const yes = b.dataset.do === "garment:" + id;
      b.classList.toggle("selected", yes);
      b.setAttribute("aria-pressed", String(yes));
      b.querySelector("i")?.remove();
      if (yes) b.insertAdjacentHTML("beforeend", "<i>" + ico("check") + "</i>");
    });
    const next = $('[data-do="sampleNext"]');
    if (next) next.disabled = false;
  }
  const designColors = [["أسود", "أسود", "Black", "#171719"], ["أبيض", "أبيض/عاجي", "White/ivory", "#fffdf4"], ["كريمي", "كريمي", "Cream", "#eadfc9"], ["أحمر", "أحمر", "Red", "#c8333d"], ["وردي", "وردي", "Pink", "#e99aa9"], ["أزرق", "أزرق", "Blue", "#3e78b2"], ["أخضر", "أخضر", "Green", "#4c8b68"], ["ذهبي", "ذهبي", "Gold", "#d3a62a"], ["فضي", "فضي", "Silver", "#aeb7bf"], ["بني", "بني/بيج", "Brown/beige", "#987353"], ["موف", "موف", "Mauve", "#92729d"], ["لون آخر", "لون آخر", "Other", "#6b7280"]];
  function designOptionGroup(key, en) {
    const group = DESIGN_OPTION_GROUPS[key];
    const withArt = key === "silhouette";
    const guide = DESIGN_GUIDE_IMAGES[key];
    return '<details class="sample-design-group' + (withArt ? ' has-visual-options' : '') + '"><summary>' + esc(group.title[en ? 1 : 0]) + '</summary><figure class="sample-design-guide"><img src="' + guide[0] + '" alt="' + esc(en ? guide[1] : guide[1]) + '" loading="lazy"><figcaption>' + esc(en ? "Real reference examples" : "أمثلة مرجعية واقعية للتوضيح فقط") + '</figcaption></figure><div class="sample-design-options">' + group.items.map(([value, ar, english]) => '<label class="check' + (withArt ? ' design-option-card' : '') + '"><input type="checkbox" name="designOption_' + key + '" value="' + esc(value) + '">' + (withArt ? '<span class="design-option-visual">' + silhouetteArt[value] + '</span>' : '') + '<span>' + esc(en ? english : ar) + '</span></label>').join("") + "</div></details>";
  }
  function sampleNext() {
    const item = garments.find(it => it.id === garment);
    if (!item) return;
    const en = language === "en",
      p = R(garment),
      options = [...sizes(p), en ? "Custom size / I will send measurements" : "مقاس مخصص / سأرسل القياسات"].map(v => '<option ' + (v === sampleSize ? "selected" : "") + ">" + v + "</option>").join(""),
      colors = designColors.map(([value, ar, english, hex]) => '<label class="check color-choice"><input type="checkbox" name="designColors" value="' + esc(value) + '"><span class="color-swatch" style="--swatch:' + hex + '" aria-hidden="true"></span><span>' + esc(en ? english : ar) + "</span></label>").join(""),
      primaryColors = designColors.map(([value, ar, english, hex]) => '<option value="' + esc(value) + '">' + esc(en ? english : ar) + '</option>').join(""),
      groups = Object.keys(DESIGN_OPTION_GROUPS).map(key => designOptionGroup(key, en)).join("");
    dialog(
      en ? "Sample request" : "طلب عيّنة",
      '<form id="sampleForm" dir="' + (en ? "ltr" : "rtl") + '" class="stack sample-v2"><h3 class="row"><b>2</b>' +
        (en ? "Sample details & design" : "مواصفات العيّنة والتصميم") +
        '</h3><div class="row"><div class="miniPic">' + img(garment) + "</div><b>" + optionName(item, language) + "</b></div><label>" +
        (p.cat === 11 ? (en ? "Age in years" : "العمر بالسنوات") : (en ? "Size" : "المقاس / خيار المقاس")) +
        '<select required class="field full" name="sampleSize"><option value="">' + (en ? "Select" : "اختر") + "</option>" + options + "</select></label>" +
        '<label>' + (en ? "Describe the design (at least 10 characters)" : "صفي التصميم والقطعة بالتفصيل (10 أحرف على الأقل)") + '<textarea class="field full" name="designDescription" required minlength="10" maxlength="1500" rows="4" placeholder="' + (en ? "Shape, fit, occasion, length and the details you imagine…" : "القَصّة، المناسبة، الطول، طريقة الاتساع والتفاصيل التي تتخيلينها…") + '">' + esc(sampleDescription) + '</textarea></label>' +
        '<label>' + (en ? "Fabric type" : "نوع القماش / الخامة الأساسية") + '<select class="field full" name="designFabric"><option value="">' + (en ? "Choose or leave for designer" : "اختاري نوع القماش أو اتركيه للمصمم") + '</option>' +
        [["شيفون", "شيفون", "Chiffon"], ["ساتان", "ساتان", "Satin"], ["كريب", "كريب", "Crepe"], ["حرير", "حرير", "Silk"], ["تول", "تول", "Tulle"], ["دانتيل", "دانتيل", "Lace"], ["أورغانزا", "أورغانزا", "Organza"], ["مخمل", "مخمل", "Velvet"], ["جيرسيه", "جيرسيه", "Jersey"], ["تفتا", "تفتا", "Taffeta"], ["بروكار", "بروكار", "Brocade"], ["بوبلين", "بوبلين", "Poplin"], ["قطن", "قطن", "Cotton"], ["كتان", "كتان", "Linen"], ["دنيم", "دنيم", "Denim"], ["مزيج/غير متأكد", "مزيج أو غير متأكدة", "Blend / not sure"], ["أخرى", "خامة أخرى", "Other"]].map(([value, ar, english]) => '<option value="' + esc(value) + '">' + esc(en ? english : ar) + "</option>").join("") + '</select></label>' +
        '<label>' + (en ? "Other fabric or material notes" : "خامة أخرى أو تفاصيل المادة (اختياري)") + '<input class="field full" name="designFabricOther" maxlength="120"></label>' +
        '<fieldset class="sample-design-fieldset"><legend>' + (en ? "Color choices" : "ألوان التصميم") + '</legend><label>' + (en ? "Primary color for this product" : "اللون الأساسي للمنتج") + '<select class="field full" name="designPrimaryColor"><option value="">' + (en ? "Choose the main color" : "اختاري اللون الأساسي") + '</option>' + primaryColors + '</select></label><div class="sample-design-options sample-design-colors">' + colors + '</div><div class="sample-custom-color"><label class="check"><input type="checkbox" name="designCustomColorEnabled"><span>' + (en ? "Use a custom color" : "استخدام لون مخصص") + '</span></label><label class="custom-color-picker"><span>' + (en ? "Choose the color" : "اختاري اللون") + '</span><input type="color" name="designCustomColor" value="#8b7355" aria-label="' + (en ? "Custom color" : "لون مخصص") + '"></label><output id="sampleColorHex">#8B7355</output></div><div id="sampleColorSummary" class="sample-color-summary" role="status">' + (en ? "Selected colors will appear here." : "ستظهر الألوان المختارة هنا.") + '</div></fieldset>' +
        '<label>' + (en ? "Extra shades or color placement" : "درجات إضافية أو مواضع الألوان") + '<input class="field full" name="designColorOther" maxlength="120" placeholder="' + (en ? "e.g. gold embroidery on navy" : "مثال: تطريز ذهبي على كحلي") + '"></label>' +
        '<label>' + (en ? "Color notes (optional)" : "ملاحظات الألوان (اختياري)") + '<textarea class="field full" name="designColorNotes" maxlength="400" rows="3" placeholder="' + (en ? "Describe the exact shades, contrast, order, or where each color should appear…" : "اكتبي الدرجات الدقيقة، التباين، ترتيب الألوان، أو مكان ظهور كل لون…") + '"></textarea></label>' +
        '<div class="sample-design-groups"><h4>' + (en ? "Design features (optional)" : "خصائص التصميم (اختياري)") + "</h4>" + groups + "</div>" +
        '<label>' + (en ? "Reference design file (optional, private to Nasj administration)" : "إرفاق رسم أو صورة مرجعية (اختياري، خاص بإدارة نَسْج)") + '<input class="field full" type="file" name="designFile" accept="image/jpeg,image/png,image/webp,image/avif,application/pdf"><small class="muted">' + (en ? "JPG, PNG, WebP, AVIF or PDF · maximum 6 MB. The file is stored privately and is not sent to AI." : "JPG أو PNG أو WebP أو AVIF أو PDF · حتى 6 ميغابايت. يُحفظ الملف بشكل خاص ولا يُرسل إلى الذكاء الاصطناعي.") + "</small></label>" +
        '<div class="sample-design-ai"><button type="button" id="sampleAiButton" data-do="sampleAi" class="secondary">' + (en ? "Prepare design brief" : "صياغة مواصفات التصميم") + '</button><p id="sampleAIStatus" class="muted" role="status">' + (en ? "A free local assistant uses your selections on this device." : "مساعد مجاني يصوغ الموجز من اختياراتك على هذا الجهاز.") + '</p><textarea id="sampleAIBrief" name="aiBrief" class="field full" rows="5" maxlength="1200" aria-label="' + (en ? "Designer brief" : "موجز التصميم المساعد") + '"></textarea></div>' +
        '<label>' + (en ? "Additional notes (optional)" : "ملاحظات إضافية (اختياري)") + '<textarea class="field full" name="sampleNotes" maxlength="400" rows="3">' + esc(sampleNotes) + "</textarea></label>" +
        '<label>' + (en ? "Your name" : "الاسم") + '<input class="field full" name="customerName" required minlength="2" maxlength="120" autocomplete="name" value="' + esc(sampleName) + '"></label><label>' +
        (en ? "Mobile number" : "رقم التواصل") + '<input class="field full" name="customerPhone" type="tel" inputmode="tel" required maxlength="24" autocomplete="tel" placeholder="05xxxxxxxx" value="' + esc(samplePhone) + '"></label><label>' +
        (en ? "City" : "المدينة") + '<input class="field full" name="customerCity" required minlength="2" maxlength="120" autocomplete="address-level2" value="' + esc(sampleCity) + '"></label>' +
        '<p class="muted">' + (en ? "Your request and private reference will be sent to Nasj administration." : "سيصل طلبك ومرفقك الخاص إلى إدارة نَسْج للتواصل معك بشأن العينة.") + '</p><div class="pair">' +
        btn("sampleBack", en ? "Back" : "رجوع", "link") + '<button type="submit" class="primary">' + (en ? "Send request" : "إرسال الطلب") + "</button></div></form>",
      "sampleModal sampleDetails"
    );
  }
  function selectedDesignOptions(data) {
    return Object.fromEntries(Object.keys(DESIGN_OPTION_GROUPS).map(key => [key, data.getAll("designOption_" + key).map(value => String(value))]));
  }
  function selectedDesignColor(data) {
    const custom = data.get("designCustomColorEnabled") ? String(data.get("designCustomColor") || "").trim().toUpperCase() : "";
    return [...data.getAll("designColors").map(value => String(value)), custom ? "لون مخصص " + custom : "", String(data.get("designColorOther") || "").trim(), String(data.get("designColorNotes") || "").trim()].filter(Boolean).join("، ").slice(0, 240);
  }
  function syncSampleColorSummary(form) {
    const summary = form?.querySelector("#sampleColorSummary"), hex = form?.querySelector("#sampleColorHex"), custom = form?.elements?.designCustomColor;
    if (!summary) return;
    const selected = [...form.querySelectorAll('input[name="designColors"]:checked')].map(input => input.value);
    const customValue = form.elements?.designCustomColorEnabled?.checked ? custom?.value?.toUpperCase() || "" : "";
    if (hex) hex.textContent = customValue;
    summary.innerHTML = selected.length || customValue
      ? [...selected.map(value => '<span class="sample-color-pill"><i class="color-swatch" style="--swatch:' + (designColors.find(item => item[0] === value)?.[3] || "#6b7280") + '"></i>' + esc(value) + '</span>'), customValue ? '<span class="sample-color-pill"><i class="color-swatch" style="--swatch:' + customValue + '"></i>لون مخصص ' + esc(customValue) + '</span>' : ""].join("")
      : (language === "en" ? "Selected colors will appear here." : "ستظهر الألوان المختارة هنا.");
  }
  function generateSampleBrief() {
    const form = $("#sampleForm"), brief = $("#sampleAIBrief");
    if (!form || !brief) return;
    const data = new FormData(form), en = language === "en";
    const item = garments.find(g => g.id === garment);
    if (!item) return;
    const readText = key => String(data.get(key) || "").trim();
    const size = readText("sampleSize");
    if (!size) return toast(en ? "Choose a size first." : "اختاري المقاس أولًا.");
    const fabric = [readText("designFabric"), readText("designFabricOther")].filter(Boolean);
    const primary = readText("designPrimaryColor");
    const colorName = v => designColors.find(row => row[0] === v)?.[en ? 2 : 1] || v;
    const extra = data.getAll("designColors").filter(v => v !== primary).map(colorName);
    if (data.get("designCustomColorEnabled")) extra.push(readText("designCustomColor").toUpperCase());
    const details = [
      en ? "Sample of " + item.en + " in size " + size + "." : "المطلوب عيّنة من " + item.ar + " بمقاس " + size + ".",
      fabric.length && (en ? "Fabric: " : "الخامة المطلوبة ") + fabric.join(en ? ", " : "، "),
      primary && (en ? "Primary color: " : "اللون الأساسي ") + colorName(primary),
      extra.length && (en ? "Accent colors: " : "الألوان الإضافية ") + extra.join(en ? ", " : "، "),
      readText("designColorOther"), readText("designColorNotes")
    ];
    for (const [key, values] of Object.entries(selectedDesignOptions(data))) {
      const g = DESIGN_OPTION_GROUPS[key];
      if (values.length) details.push(g.title[en ? 1 : 0] + " — " +
        values.map(v => g.items.find(row => row[0] === v)?.[en ? 2 : 1] || v).join(en ? ", " : "، "));
    }
    details.push(readText("designDescription"), readText("sampleNotes"));
    const text = details.filter(Boolean).join("\n");
    brief.value = text.slice(0, 1200);
    $("#sampleAIStatus").textContent = text.length > 1200
      ? (en ? "Brief shortened to 1,200 characters. Review it before sending." : "اختصرنا الموجز إلى ١٢٠٠ حرف. راجعيه قبل الإرسال.")
      : (en ? "Prepared on this device. You can edit the brief." : "تم إعداد الموجز على جهازك. يمكنك تعديله قبل الإرسال.");
  }
  async function saveSample(data) {
    if (synthetic) return toast(language === "en" ? "Offline preview: sample submission is disabled. Do not enter personal details." : "معاينة بلا اتصال: إرسال العيّنات معطّل. لا تدخل بيانات شخصية.");
    const s = data.get("sampleSize");
    const allowedSizes = [...sizes(R(garment)), language === "en" ? "Custom size / I will send measurements" : "مقاس مخصص / سأرسل القياسات"];
    if (!garments.some(g => g.id === garment) || !allowedSizes.includes(s)) return;
    const customerName = String(data.get("customerName") || "").trim().slice(0, 120),
      customerPhone = String(data.get("customerPhone") || "").trim().slice(0, 24),
      customerCity = String(data.get("customerCity") || "").trim().slice(0, 120),
      notes = String(data.get("sampleNotes") || "").trim().slice(0, 400),
      designDescription = String(data.get("designDescription") || "").trim().slice(0, 1500),
      designFabric = String(data.get("designFabricOther") || data.get("designFabric") || "").trim().slice(0, 120),
      aiBrief = String(data.get("aiBrief") || "").trim().slice(0, 1200),
      file = data.get("designFile");
    if (customerName.length < 2 || customerCity.length < 2 || !customerPhone) return toast(language === "en" ? "Add your name, a valid phone number and city." : "أدخلي الاسم ورقم التواصل والمدينة.");
    if (designDescription.length < 10) return toast(language === "en" ? "Describe the design in at least 10 characters." : "اكتبي وصفًا للتصميم لا يقل عن 10 أحرف.");
    if (file && typeof file === "object" && Number(file.size) > 0 && (Number(file.size) > 6 * 1024 * 1024 || ![...ALLOWED_SAMPLE_DESIGN_TYPES.keys()].includes(file.type))) {
      return toast(language === "en" ? "Use JPG, PNG, WebP, AVIF or PDF up to 6 MB." : "اختاري JPG أو PNG أو WebP أو AVIF أو PDF بحجم حتى 6 ميغابايت.");
    }
    const button = $('#sampleForm button[type="submit"]');
    if (button) { button.disabled = true; button.textContent = language === "en" ? "Sending…" : "جارٍ إرسال الطلب…"; }
    try {
      let designUploadToken;
      let designFileName;
      if (file && typeof file === "object" && Number(file.size) > 0) {
        const upload = await fetch("/api/sample-designs", { method: "POST", credentials: "same-origin", headers: { "Content-Type": file.type }, body: file });
        const uploaded = await upload.json().catch(() => ({}));
        if (!upload.ok) throw new Error(uploaded.error || (language === "en" ? "Could not upload the design file." : "تعذر رفع مرفق التصميم."));
        designUploadToken = uploaded.uploadToken;
        designFileName = String(file.name || "design").slice(0, 240);
      }
      const response = await fetch("/api/sample-requests", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: garment, size: s, notes, designDescription, designColor: selectedDesignColor(data), designPrimaryColor: String(data.get("designPrimaryColor") || "").trim().slice(0, 80), designFabric, designOptions: selectedDesignOptions(data), aiBrief, designUploadToken, designFileName, customerName, customerPhone, customerCity }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Number.isSafeInteger(result.id)) throw new Error(result.error || (language === "en" ? "Could not send the sample request." : "تعذر إرسال طلب العينة."));
      db.samples = [{ id: garment, reference: result.id, size: s, notes }, ...(db.samples || [])];
      save();
      toast(language === "en" ? "Sample request sent to Nasj." : "تم إرسال طلب العينة إلى إدارة نَسْج.");
      sampleList();
    } catch (error) {
      if (button) { button.disabled = false; button.textContent = language === "en" ? "Send request" : "إرسال الطلب"; }
      toast(error instanceof Error ? error.message : (language === "en" ? "Could not send the sample request." : "تعذر إرسال طلب العينة."));
    }
  }
  function sampleList() {
    const en = language === "en";
    dialog(
      en ? "My sample requests" : "طلباتي للعينات",
      '<div class="stack"><p class="muted">' +
        (en
          ? "These are sample requests submitted from this browser."
          : "سجل محلي للطلبات التي أُرسلت من هذا الجهاز.") +
        "</p>" +
        ((db.samples || [])
          .map(
            d =>
              '<div class="row info"><div class="miniPic">' +
              img(d.id) +
              "</div><div><b>" +
              optionName(
                garments.find(g => g.id === d.id),
                language
              ) +
              " · " +
              esc(d.size) +
              (Number.isSafeInteger(d.reference) ? " · #" + d.reference : "") +
              "</b><p>" +
              esc(d.notes) +
              "</p></div></div>"
          )
          .join("") ||
          "<p>" + (en ? "No requests yet." : "لا توجد طلبات بعد.") + "</p>") +
        btn("sample", en ? "New sample" : "طلب عيّنة جديدة", "primary") +
        "</div>"
    );
  }
  function choose(code, el) {
    if (placing && /^(add|buy|quick|plus|minus|remove|like|checkout):?/.test(code)) return;
    const [a, k, n] = code.split(":"),
      id = +k;
    switch (a) {
      case "nasj":
      case "winter":
      case "history":
      case "tech":
      case "home":
      case "fav":
      case "all":
      case "deals":
      case "fashion":
        nav(a);
        break;
      case "peek":
        details(id, true);
        break;
      case "returnlist":
        detailId = null;
        syncStoreUrl("replace");
        render();
        window.scrollTo(0, previousY);
        break;
      case "clear":
        resetFilters();
        cat = -1;
        syncStoreUrl("replace");
        render();
        break;
      case "seller":
        nav("search", -1, R(id).seller);
        break;
      case "brand":
        nav("search", -1, R(id).brand);
        break;
      case "cat":
        nav("list", id);
        break;
      case "city":
        dialog(
          "اختر مدينة التوصيل",
          '<p class="muted">اختر مدينتك داخل المملكة العربية السعودية.</p><div class="scroller margin">' +
            cities
              .map((s, i) =>
                btn(
                  "location:" + i,
                  s + (db.city === s ? ico("check") : ""),
                  "option"
                )
              )
              .join("") +
            "</div>"
        );
        break;
      case "location":
        db.city = cities[id];
        save();
        header();
        pop.close();
        if (detailId !== null) product(detailId, false);
        toast("التوصيل إلى " + db.city);
        break;
      case "close":
        pop.close();
        break;
      case "account":
        account();
        break;
      case "cats":
        dialog(
          "جميع الأقسام",
          btn("all", "كل المنتجات" + ico("grid"), "option") +
            btn("sample", sampleShirt + "طلب عيّنة", "option") +
            departments
              .map(i =>
                btn(
                  "cat:" + i,
                  '<span class="row"><span class="miniPic">' +
                    (R(rep[i]) ? img(rep[i]) : "") +
                    "</span>" +
                    cats[i] +
                    "</span>" +
                    ico("left"),
                  "option"
                )
              )
              .join(""),
          "side"
        );
        break;
      case "product":
        product(id);
        break;
      case "like": {
        const liked = db.fav.includes(id);
        db.fav = liked ? db.fav.filter(v => v !== id) : [id, ...db.fav];
        const persistence = syncBasket(false);
        header();
        root.querySelectorAll('[data-do="like:' + id + '"]').forEach(b => {
          b.classList.toggle("liked", !liked);
          b.setAttribute(
            "aria-label",
            liked ? "حفظ في المفضلة" : "حذف من المفضلة"
          );
        });
        if (view === "fav" && detailId === null)
          $("#main").innerHTML = resultsView();
        persistence.then(saved => {
          if (signal.aborted) return;
          if (!cloud) toast("تم الحفظ على هذا الجهاز فقط");
          else if (saved) toast(liked ? "تمت الإزالة من المفضلة" : "تم الحفظ في المفضلة");
          else toast("تعذر حفظ المفضلة في حساب الضيف. بقيت محليًا وسنعيد المحاولة.");
        });
        break;
      }
      case "thumb":
        $(pop.open ? "#pop .stage" : ".stage").innerHTML = img(id, +n);
        root
          .querySelectorAll(".thumbs button")
          .forEach(b => b.classList.toggle("active", b === el));
        break;
      case "size":
        selected = k;
        markPicked(".option-size", el);
        break;
      case "color":
        selectedColor = k;
        markPicked(".option-color", el);
        break;
      case "design":
        selectedDesign = k;
        markPicked(".option-design", el);
        break;
      case "quick":
        if (sizes(R(id)).length > 1 || colors(R(id)).length > 1 || designs(R(id)).length > 1) return product(id);
        if (add(id, sizes(R(id))[0] || "", 1, colors(R(id))[0] || "", designs(R(id))[0] || "")) toast("تمت الإضافة إلى السلة");
        break;
      case "add":
      case "buy":
        if (add(id, selected, qty, selectedColor, selectedDesign)) {
          if (a === "buy") checkout();
          else cart();
        }
        break;
      case "cart":
        cart();
        break;
      case "plus":
      case "minus": {
        let step = a === "plus" ? 1 : -1;
        let val = (k === "item" ? qty : db.cart[id].qty) + step;
        if (val > 10 || val < 1) {
          toast("الكمية المتاحة من 1 إلى 10");
          break;
        }
        if (k === "item") {
          qty = val;
          $("#qty").innerHTML = stepper("item", qty);
        } else {
          db.cart[id].qty = val;
          syncBasket();
          header();
          cart();
        }
        break;
      }
      case "remove":
        db.cart.splice(id, 1);
        syncBasket();
        header();
        cart();
        break;
      case "merchant": window.location.assign("/merchant");return;
      case "coupon":return checkCoupon();
      case "checkout":
        checkout();
        break;
      case "track":
        dialog(
          "تتبّع طلبك",
          '<form id="tracking" class="stack"><p class="muted">أدخل رقم طلب تجريبي أنشأته في هذا المتصفح.</p><label>رقم الطلب<input class="field" name="reference" required maxlength="8" inputmode="numeric" autocomplete="off" dir="ltr" placeholder="12345678"></label><p id="trackResult" role="status"></p><button class="primary">تتبّع الطلب</button>' +
            btn("orders", "عرض طلباتي", "link") +
            "</form>"
        );
        break;
      case "orders":
        orders();
        break;
      case "order":
        orderDetails(k);
        break;
      case "advance": {
        let o = db.orders.find(o => o.id === k);
        if (o && !o.issue && o.step < 7) return updateOrder(o, { step: o.step + 1 });
        break;
      }
      case "dispute":
        dialog(
          "اعتراض على الطلب " + k,
          `<form class="stack" id="issue" data-key="${k}"><p>اختر سبب الاعتراض. تطّلع الإدارة على بلاغات الطلبات المتزامنة. تجنّب إدخال بيانات حساسة.</p><select name="reason"><option>تأخر الشحن</option><option>منتج غير مطابق</option><option>المنتج تالف</option><option>لم أستلم الشحنة</option><option>طلب إرجاع</option><option>سبب آخر</option></select><textarea class="field" name="text" rows="4" maxlength="400" required placeholder="اشرح المشكلة دون بيانات شخصية"></textarea><button class="primary">تسجيل الاعتراض التجريبي</button>${btn("order:" + k, "العودة إلى الطلب", "link")}</form>`
        );
        break;
      case "terms":
        terms(k);
        break;
      case "toggleLogo":
        brandPaused = !brandPaused;
        try {
          localStorage.setItem("nasj.pauseLogo", brandPaused ? "yes" : "no");
        } catch {}
        changeLogo();
        break;
      case "slides": {
        const gallery = $(".heroPhotos");
        if (!gallery) break;
        slidesPaused = !slidesPaused;
        gallery.classList.toggle("paused", slidesPaused);
        const toggle = $(".slideToggle");
        toggle.innerHTML = ico(slidesPaused ? "resume" : "pause");
        toggle.setAttribute("aria-label", slidesPaused ? "تشغيل تبديل الصور" : "إيقاف تبديل الصور");
        break;
      }
      case "movie": {
        if (k === "logo") {
          dialog(
            "شعار نَسْج",
            '<div class="markFull"><img src="' +
              logoSrc +
              '" alt="شعار ماكينة الخياطة والإبرة والمقص"></div>'
          );
          break;
        }
        dialog(
          "أزياء نَسْج",
          '<video class="film" controls playsinline muted preload="metadata" src="' +
            media.hero +
            '"></video>',
          "wide"
        );
        const film = $("#pop video");
        film.play().catch(() => {});
        break;
      }
      case "sample":
        openSample(id);
        break;
      case "garment":
        pickGarment(id);
        break;
      case "sampleLang":
        language = language === "ar" ? "en" : "ar";
        sampleStep();
        break;
      case "sampleNext":
        sampleNext();
        break;
      case "sampleAi":
        void generateSampleBrief();
        break;
      case "sampleBack":
        sampleSize = $('#sampleForm select[name="sampleSize"]').value;
        sampleDescription = $('#sampleForm [name="designDescription"]').value;
        sampleNotes = $('#sampleForm [name="sampleNotes"]').value;
        sampleStep();
        break;
      case "samples":
        sampleList();
        break;
      case "pdf":
        pdf();
        break;
      case "sell":
        sell();
        break;
      case "delete":
        db.drafts.splice(id, 1);
        save();
        sell();
        break;
    }
  }
  listen("click", e => {
    const el = e.target.closest("[data-do]");
    let box = $(".suggest");
    if (box && !e.target.closest(".search input")) closeSuggestions();
    if (el) {
      e.preventDefault();
      choose(el.dataset.do, el);
    } else if (e.target === pop) {
      let b = pop.getBoundingClientRect();
      if (
        e.clientX < b.left ||
        e.clientX > b.right ||
        e.clientY < b.top ||
        e.clientY > b.bottom
      )
        pop.close();
    }
  });
  listen("input", e => {
    if(e.target.id==="promo"){coupon=null;$("#couponResult").textContent="";$("#breakdown").innerHTML=summary(totals(db.cart,$("#protection").checked));return;}
    let v = e.target.value;
    if (e.target.closest("#sampleForm") && (e.target.name === "designCustomColor" || e.target.name === "designColorOther")) syncSampleColorSummary(e.target.closest("#sampleForm"));
    if (e.target.name === "query") suggest(v);
    if (e.target.id === "asking")
      $("#fees").textContent =
        "العمولة " +
        money(v * 0.05) +
        " ر.س • صافي البيع " +
        money(v * 0.95) +
        " ر.س قبل أي رسوم أخرى.";
  });
  listen("change", e => {
    let t = e.target;
    if (t.closest("#sampleForm") && (t.name === "designColors" || t.name === "designCustomColor" || t.name === "designCustomColorEnabled" || t.name === "designColorOther")) {
      syncSampleColorSummary(t.closest("#sampleForm"));
      return;
    }
    if (t.id === "protection") {
      $("#breakdown").innerHTML = summary(totals(db.cart, t.checked,coupon));
      return;
    }
    if (t.id === "scope") {
      scope = +t.value;
      syncStoreUrl("replace");
      closeSuggestions();
      return;
    }
    if (t.id === "category") {
      cat = +t.value;
      brandChoice = "";
      sizeChoice = "";
    } else if (t.id === "label") brandChoice = t.value;
    else if (t.id === "fit") sizeChoice = t.value;
    else if (t.id === "budget") priceRange = +t.value;
    else if (t.id === "sort") sort = t.value;
    else if (t.id === "new") onlyNew = t.checked;
    else return;
    $("#main").innerHTML = resultsView();
    syncStoreUrl("replace");
    header();
  });
  listen("submit", e => {
    e.preventDefault();
    const form = e.target,
      data = new FormData(form);
    switch (form.id) {
      case "search": {
        let t = data.get("query").trim().slice(0, 90);
        nav(t ? "search" : "all", scope, t);
        break;
      }
      case "sampleForm":
        return saveSample(data);
      case "tracking": {
        const ref = String(data.get("reference"))
          .trim()
          .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
        if (db.orders.some(o => o.id === ref)) orderDetails(ref);
        else
          $("#trackResult").textContent =
            "ما لقينا هذا الرقم ضمن طلباتك المحفوظة هنا.";
        break;
      }
      case "profile":
        db.name = data.get("name").trim().slice(0, 14);
        save();
        header();
        pop.close();
        toast("تم الحفظ على هذا الجهاز");
        break;
      case "pay":
        return order(data);
      case "issue": {
        const o = db.orders.find(o => o.id === form.dataset.key);
        return updateOrder(o, { issue: data.get("reason") + " — " + data.get("text") });
      }
      case "sell":
        db.drafts.unshift(Object.fromEntries(data));
        save();
        sell();
        toast("تم حفظ المسودة محلياً");
        break;
    }
  });
  let activeSuggestion = -1;
  function closeSuggestions() {
    const el = $(".search input");
    if (!el) return;
    activeSuggestion = -1;
    $(".suggest").innerHTML = "";
    el.setAttribute("aria-expanded", "false");
    el.removeAttribute("aria-activedescendant");
  }
  function suggest(v) {
    closeSuggestions();
    if (!v.trim()) return;
    const ids = records
      .filter(p => available(p) && (scope === -1 || p.cat === scope) && matches(p, v))
      .sort((a, b) => Number(!!b.origin) - Number(!!a.origin))
      .slice(0, 5);
    $(".suggest").innerHTML =
      ids
        .map(
          (p, j) =>
            '<button id="choice' +
            j +
            '" type="button" role="option" aria-selected="false" tabindex="-1" data-do="product:' +
            p.id +
            '">' +
            img(p.id) +
            '<span class="grow">' +
            p.title +
            (p.origin
              ? "<small>" + p.seller + " · " + p.origin + "</small>"
              : "") +
            "</span><b>" +
            money(p.price) +
            " ر.س</b></button>"
        )
        .join("") || '<p class="info">جرّب اسم المنتج أو القسم</p>';
    $(".search input").setAttribute("aria-expanded", "true");
  }
  listen("keydown", e => {
    if (e.target.name !== "query") return;
    if (e.key === "Escape" || e.key === "Tab") {
      closeSuggestions();
      return;
    }
    const options = Array.from(root.querySelectorAll(".suggest [role=option]"));
    if (!options.length) return;
    if (e.key === "Enter" && activeSuggestion >= 0) {
      e.preventDefault();
      const action = options[activeSuggestion].dataset.do;
      closeSuggestions();
      choose(action);
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const len = options.length;
    activeSuggestion =
      activeSuggestion < 0
        ? e.key === "ArrowUp"
          ? len - 1
          : 0
        : (activeSuggestion + (e.key === "ArrowUp" ? -1 : 1) + len) % len;
    options.forEach((b, i) =>
      b.setAttribute("aria-selected", String(i === activeSuggestion))
    );
    const chosen = options[activeSuggestion];
    e.target.setAttribute("aria-activedescendant", chosen.id);
    chosen.scrollIntoView({ block: "nearest" });
  });
  pop.addEventListener(
    "close",
    () => {
      if (!pop.open) pop.querySelector("video")?.pause();
    },
    { signal }
  );
  listen(
    "error",
    e => {
      const im = e.target;
      if (im.tagName !== "IMG") return;
      if (im.dataset.promo !== undefined) {
        if (!im.dataset.retry) {
          im.dataset.retry = "y";
          im.style.objectFit = "contain";
          im.src = photo([1, 4, 2][+im.dataset.promo]);
        }
        return;
      }
      if (im.dataset.product === undefined) return;
      if (!im.dataset.retry) {
        im.dataset.retry = "y";
        im.src = photo(im.dataset.product, "thumbnail");
        if (im.closest(".thumbs")) im.closest("button").hidden = true;
        return;
      }
      if (!$("#imagesNotice"))
        $("#main").insertAdjacentHTML(
          "beforeend",
          '<div class="wrap notice" id="imagesNotice">تعذر تحميل بعض الصور. تأكد من اتصال الإنترنت ثم حدّث الصفحة.</div>'
        );
      const t = R(im.dataset.product);
      im.outerHTML = '<span class="photoFail">' + t.brand + "</span>";
    },
    true
  );
  footer();
  window.addEventListener("popstate", () => {
    if (window.location?.pathname === "/") restoreStoreUrl();
  }, { signal });
  if (!restoreStoreUrl()) render();
  const restoration = cloud ? restoreGuest() : Promise.resolve();
  if (window.location?.pathname === "/sample-request") {
    openSample(Number(new URLSearchParams(window.location.search).get("product")));
  }
  return () => {
    controller.abort();
    clearTimeout(timer);
    if (pop.open) pop.close();
  };
}

/** Trim, drop blanks/duplicates and enforce checkout length limits. */
export function cleanOptions(values, max) {
  if (!Array.isArray(values)) return [];
  const seen = new Set(), out = [];
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value || value.length > max || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/** Map checkout RPC error codes to buyer-facing Arabic messages. */
export function checkoutErrorMessage(code) {
  switch (code) {
    case "PRICE_CHANGED": return "تغيّر السعر أو كود الخصم. حدّث الصفحة وراجع الإجمالي قبل التأكيد.";
    case "OUT_OF_STOCK": return "نفدت الكمية المطلوبة من أحد الخيارات. قلّل الكمية أو اختر مقاسًا أو لونًا آخر.";
    case "INVALID_VARIANT": return "أحد الخيارات المختارة (المقاس/اللون/التصميم) غير متوفر حاليًا. اختر خيارًا آخر.";
    case "INVALID_ITEM": return "بيانات أحد المنتجات أو خياراته غير صحيحة. حدّث السلة وأعد المحاولة.";
    case "INVALID_CART": return "السلة أو مدينة التوصيل أو طريقة الدفع غير صحيحة. راجعها ثم أعد المحاولة.";
    case "AUTH_REQUIRED": return "انتهت جلسة الضيف. حدّث الصفحة ثم أعد المحاولة.";
    case "NO_GUEST": return "تعذر الاتصال بالمتجر. تحقق من الاتصال ثم أعد المحاولة.";
    default: return "تعذر تأكيد الطلب التجريبي. سلتك محفوظة، أعد المحاولة.";
  }
}
