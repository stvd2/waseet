import {
  ArrowLeft,
  ArrowUpLeft,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Heart,
  MapPin,
  Menu,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  UserRound,
  X,
  Baby,
  Footprints,
  Shirt,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { products, type Category, type Product } from "@/lib/catalog";

const categoryItems: { name: Category | "الكل"; Icon: typeof Shirt }[] = [
  { name: "الكل", Icon: Sparkles },
  { name: "ملابس أطفال", Icon: Baby },
  { name: "أزياء نساء", Icon: Shirt },
  { name: "أزياء رجال", Icon: UserRound },
  { name: "أحذية", Icon: Footprints },
];

const formatPrice = (price: number) =>
  `${new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 0 }).format(price)} ر.س`;

export default function Home() {
  const [activeCategory, setActiveCategory] = useState<Category | "الكل">("الكل");
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<"featured" | "price-low" | "price-high">("featured");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [favorites, setFavorites] = useState<string[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [trackingQuery, setTrackingQuery] = useState("");
  const [trackingSubmitted, setTrackingSubmitted] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  const visibleProducts = useMemo(() => {
    const term = submittedSearch.trim().toLowerCase();
    const filtered = products.filter((product) => {
      const matchesCategory = activeCategory === "الكل" || product.category === activeCategory;
      const searchable = `${product.name} ${product.seller} ${product.origin} ${product.category} ${product.subcategory} ${product.sizeNote}`.toLowerCase();
      return matchesCategory && (!term || searchable.includes(term));
    });
    if (sortOrder === "price-low") return filtered.sort((a, b) => a.price - b.price);
    if (sortOrder === "price-high") return filtered.sort((a, b) => b.price - a.price);
    return filtered;
  }, [activeCategory, submittedSearch, sortOrder]);

  const cartItems = products.filter((product) => cart[product.id]);
  const cartCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
  const cartTotal = cartItems.reduce((sum, product) => sum + product.price * cart[product.id], 0);

  useEffect(() => {
    if (!cartOpen && !trackingOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCartOpen(false);
        setTrackingOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cartOpen, trackingOpen]);

  useEffect(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);
    motionPreference.addEventListener("change", updateMotionPreference);
    return () => motionPreference.removeEventListener("change", updateMotionPreference);
  }, []);

  const selectCategory = (category: Category | "الكل") => {
    setActiveCategory(category);
    setSubmittedSearch("");
    setSearch("");
  };

  const runSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActiveCategory("الكل");
    setSubmittedSearch(search);
    document.getElementById("products")?.scrollIntoView({ behavior: "smooth" });
  };

  const addToCart = (product: Product) => {
    setCart((current) => ({ ...current, [product.id]: (current[product.id] ?? 0) + 1 }));
    toast.success("أُضيف المنتج إلى سلتك", { description: product.name });
  };

  const updateQuantity = (productId: string, amount: number) => {
    setCart((current) => {
      const next = (current[productId] ?? 0) + amount;
      if (next <= 0) {
        const copy = { ...current };
        delete copy[productId];
        return copy;
      }
      return { ...current, [productId]: next };
    });
  };

  const toggleFavorite = (product: Product) => {
    const isSaved = favorites.includes(product.id);
    setFavorites((current) => isSaved ? current.filter((id) => id !== product.id) : [...current, product.id]);
    toast(isSaved ? "أُزيل من المفضلة" : "أُضيف إلى المفضلة", { description: product.name });
  };

  const openTracking = () => {
    setTrackingSubmitted(false);
    setTrackingOpen(true);
  };

  return (
    <div className="site-shell" dir="rtl">
      <div className="announcement-bar">
        <div className="announcement-inner page-container">
          <span className="announcement-message"><Sparkles size={14} /> أزياء الأطفال والنساء والرجال من تركيا ومصر</span>
          <span className="announcement-separator" />
          <span>من المصنع مباشرة إلى باب بيتك</span>
          <a className="announcement-help" href="#how-it-works">كيف يعمل وسيط؟ <ArrowUpLeft size={13} /></a>
        </div>
      </div>

      <header className="site-header">
        <div className="header-main page-container">
          <a className="brand" href="#top" aria-label="وسيط - الصفحة الرئيسية">
            <span className="brand-mark"><PackageCheck size={22} strokeWidth={2.1} /></span>
            <span className="brand-word">وسيط<span className="brand-dot">.</span></span>
          </a>

          <form className="search-box" onSubmit={runSearch} role="search">
            <Search className="search-icon" size={19} />
            <input
              aria-label="ابحث عن منتج أو متجر"
              placeholder="ابحث عن فستان أو بيجامة أو حذاء..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && <button type="button" className="clear-search" aria-label="مسح البحث" onClick={() => { setSearch(""); setSubmittedSearch(""); }}><X size={15} /></button>}
            <button className="search-submit" type="submit">ابحث</button>
          </form>

          <div className="header-actions">
            <button className="header-action track-action" type="button" onClick={openTracking}>
              <span className="action-icon"><PackageCheck size={20} /></span>
              <span><strong>تتبع طلبك</strong><small>تابع شحنتك</small></span>
            </button>
            <button className="header-action account-action" type="button" onClick={() => toast("قريباً", { description: "ستتمكن من إدارة حسابك وطلباتك من هنا." })}>
              <span className="action-icon"><UserRound size={20} /></span>
              <span><strong>حسابي</strong><small>دخول أو تسجيل</small></span>
            </button>
            <button className="cart-button" type="button" onClick={() => setCartOpen(true)} aria-label={`السلة، ${cartCount} منتجات`}>
              <ShoppingBag size={21} />
              <span className="cart-label">السلة</span>
              <span className="cart-badge">{cartCount}</span>
            </button>
          </div>
        </div>

        <nav className="category-nav" aria-label="التنقل حسب الفئة">
          <div className="category-nav-inner page-container">
            <button type="button" className="all-categories" onClick={() => document.getElementById("category-list")?.scrollIntoView({ behavior: "smooth", block: "center" })}><Menu size={17} /> كل الأقسام <ChevronDown size={14} /></button>
            <a href="#products" onClick={() => selectCategory("ملابس أطفال")}>ملابس الأطفال</a>
            <a href="#products" onClick={() => selectCategory("أزياء نساء")}>أزياء النساء</a>
            <a href="#products" onClick={() => selectCategory("أزياء رجال")}>أزياء الرجال</a>
            <a href="#products" onClick={() => selectCategory("أحذية")}>الأحذية</a>
            <button type="button" onClick={openTracking}>تتبع شحنتك</button>
            <a className="seller-link" href="#become-seller">للتجار: انضم إلى وسيط <ArrowLeft size={14} /></a>
          </div>
        </nav>
      </header>

      <main id="top">
        <section className="hero-wrap page-container" aria-label="اكتشف وسيط">
          <div className="hero-panel">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> أزياء من تركيا ومصر</div>
              <h1>أزياء عائلتك،<br /><em>من المصنع لبابك.</em></h1>
              <p>ملابس أطفال ونساء ورجال وأحذية. التاجر يبيع لك، والمصنع يجهّز طلبك ويرسله مباشرة إلى بابك.</p>
              <div className="hero-ctas">
                <a className="button-primary" href="#products">تسوّق الآن <ArrowLeft size={17} /></a>
                <a className="button-quiet" href="#how-it-works">تعرّف على وسيط <ArrowUpLeft size={16} /></a>
              </div>
              <div className="hero-proof"><div className="proof-avatars"><span>ن</span><span>م</span><span>ع</span></div><span><strong>أزياء لكل أفراد العائلة</strong><small>اختيارات من تركيا ومصر</small></span></div>
            </div>
            <div className="hero-photo" role="img" aria-label="تجربة تسوق لمنتجات مصدرها مصانع تركيا ومصر">
              <video
                className="hero-video"
                src="/videos/waseet-hero.mp4"
                poster="/manus-storage/public/async-images/jZimqGVbDgknruWjDcijwJ/image-1.webp"
                autoPlay={!prefersReducedMotion}
                muted
                loop
                playsInline
                preload="metadata"
                aria-hidden="true"
              />
              <span className="photo-caption"><span className="caption-icon"><MapPin size={15} /></span><span><strong>مصانع مختارة</strong><small>تركيا ومصر</small></span></span>
              <span className="hero-photo-stamp"><Sparkles size={15} /> اكتشافات تستاهل</span>
            </div>
            <div className="hero-floating-note"><span className="floating-icon"><Truck size={19} /></span><span><strong>من المصنع لبابك</strong><small>التاجر يبيع والمصنع يرسل</small></span><ArrowUpLeft size={15} className="floating-arrow" /></div>
          </div>
          <div className="hero-footnote"><span><ShieldCheck size={15} /> دور التاجر والشحن من المصنع واضحان</span><span>من التاجر إلى العميل</span></div>
        </section>

        <section className="benefits page-container" aria-label="مميزات وسيط">
          <div className="benefit"><span className="benefit-icon green"><ShieldCheck size={20} /></span><span><strong>تسوّق وأنت مطمّن</strong><small>سياسات واضحة للطرفين</small></span></div>
          <span className="benefit-divider" />
          <div className="benefit"><span className="benefit-icon peach"><Truck size={20} /></span><span><strong>شحن مباشر من المصنع</strong><small>إلى باب بيتك</small></span></div>
          <span className="benefit-divider" />
          <div className="benefit"><span className="benefit-icon lilac"><PackageCheck size={20} /></span><span><strong>تابع كل خطوة</strong><small>من التجهيز حتى الوصول</small></span></div>
          <span className="benefit-divider" />
          <div className="benefit"><span className="benefit-icon yellow"><CircleHelp size={20} /></span><span><strong>نحن معك</strong><small>للمساعدة عند الحاجة</small></span></div>
        </section>

        <section className="category-section page-container" id="category-list">
          <div className="section-heading compact-heading"><div><span className="section-kicker">تسوّق على ذوقك</span><h2>أزياء كل العائلة من تركيا ومصر</h2></div><a href="#products" onClick={() => setActiveCategory("الكل")}>كل الأقسام <ArrowLeft size={15} /></a></div>
          <div className="category-tiles">
            {categoryItems.filter((item) => item.name !== "الكل").map(({ name, Icon }, index) => (
              <button className={`category-tile tile-${index + 1} ${activeCategory === name ? "selected" : ""}`} type="button" key={name} onClick={() => { setActiveCategory(name); setSubmittedSearch(""); setSearch(""); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }}>
                <span className="category-tile-icon"><Icon size={24} strokeWidth={1.8} /></span><span className="category-tile-name">{name}</span><span className="category-tile-arrow"><ArrowUpLeft size={15} /></span>
              </button>
            ))}
          </div>
        </section>

        <section className="products-section page-container" id="products">
          <div className="section-heading products-heading">
            <div><span className="section-kicker">مختارة لك</span><h2>{submittedSearch ? `نتائج البحث عن «${submittedSearch}»` : activeCategory === "الكل" ? "اكتشف أزياء وسيط" : `تسوّق ${activeCategory}`}</h2><p>فساتين وبجامات وأزياء وأحذية بمقاسات متنوعة</p></div>
            <div className="products-controls">
              <span className="products-count">{visibleProducts.length} منتجات</span>
              <label className="sort-control"><select className="sort-button" aria-label="ترتيب المنتجات" value={sortOrder} onChange={(event) => setSortOrder(event.target.value as typeof sortOrder)}><option value="featured">الأكثر ملاءمة</option><option value="price-low">السعر: الأقل</option><option value="price-high">السعر: الأعلى</option></select><ChevronDown size={14} /></label>
            </div>
          </div>

          {visibleProducts.length ? <div className="product-grid">
            {visibleProducts.map((product) => {
              const saved = favorites.includes(product.id);
              return <article className="product-card" key={product.id}>
                <div className="product-photo-wrap">
                  <a href="#product-details" className="product-image-link" aria-label={`عرض ${product.name}`} onClick={(event) => { event.preventDefault(); toast("تفاصيل المنتج", { description: "صفحة تفاصيل المنتج ستكون متاحة عند إطلاق السوق." }); }}>
                    <img className="product-image" src={product.image} alt={product.name} loading="lazy" />
                  </a>
                  {product.badge && <span className={`product-badge ${product.badge === "سعر مميز" ? "badge-peach" : ""}`}>{product.badge}</span>}
                  <button className={`favorite-button ${saved ? "favorite-active" : ""}`} type="button" aria-label={saved ? "إزالة من المفضلة" : "إضافة للمفضلة"} onClick={() => toggleFavorite(product)}><Heart size={18} fill={saved ? "currentColor" : "none"} /></button>
                  <span className="condition-tag">{product.sizeNote}</span>
                </div>
                <div className="product-info">
                  <div className="product-rating"><Star size={13} fill="currentColor" /><strong>{product.rating}</strong><span>({product.reviews})</span><span className="rating-city"><MapPin size={12} /> {product.origin}</span></div>
                  <h3>{product.name}</h3>
                  <span className="product-subcategory">{product.subcategory}</span>
                  <div className="seller-line">من <strong>{product.seller}</strong><span className="seller-verified"><Check size={10} /></span></div>
                  <div className="product-bottom"><div className="price-block"><strong>{formatPrice(product.price)}</strong>{product.was && <del>{formatPrice(product.was)}</del>}</div><button className="add-button" type="button" aria-label={`أضف ${product.name} إلى السلة`} onClick={() => addToCart(product)}><Plus size={18} /></button></div>
                </div>
              </article>;
            })}
          </div> : <div className="empty-products"><Search size={25} /><strong>ما لقينا منتجات بهالبحث</strong><span>جرّب كلمة ثانية أو اختر قسماً مختلفاً.</span><button type="button" onClick={() => { setSearch(""); setSubmittedSearch(""); setActiveCategory("الكل"); }}>عرض كل المنتجات</button></div>}
          <div className="catalog-disclaimer">المنتجات والأسعار والتجار والمقاسات وبلدان المنشأ هنا أمثلة تجريبية؛ يحدّد التاجر والمصنع المقاسات المتوفرة فعلياً لكل منتج.</div>
        </section>

        <section className="seller-banner page-container" id="become-seller">
          <div className="seller-banner-art"><span className="art-circle art-circle-one" /><span className="art-circle art-circle-two" /><div className="seller-parcel"><PackageCheck size={44} strokeWidth={1.35} /><span>متجرك</span></div><span className="art-sparkle art-sparkle-one">✳</span><span className="art-sparkle art-sparkle-two">✦</span></div>
          <div className="seller-banner-copy"><span className="section-kicker">لتجار الأزياء وأصحاب المتاجر</span><h2>وسّع خيارات متجرك<br />مع مصانع الملابس</h2><p>اعرض ملابس الأطفال والنساء والرجال والأحذية من مصانع تركيا ومصر. التاجر يبيع لعملائه، والمصنع يرسل الطلب مباشرة إلى باب العميل.</p><button className="button-primary" type="button" onClick={() => toast("التسجيل قريباً", { description: "سيُتاح للتجار الانضمام بعد استكمال اتفاقيات المصانع والشحن والدفع." })}>انضم كتاجر على وسيط <ArrowLeft size={17} /></button><span className="seller-note"><Check size={13} /> انضمام التجار مجاناً عند الإطلاق</span></div>
          <div className="seller-banner-label"><Sparkles size={16} /> سوق يكبر بأهله</div>
        </section>

        <section className="how-section page-container" id="how-it-works">
          <div className="how-heading"><span className="section-kicker">بكل بساطة</span><h2>من التاجر، والمصنع لبابك</h2><p>التاجر يبيع لك، والطلب ينطلق من المصنع مباشرة.</p></div>
          <div className="steps-grid">
            <div className="step-card"><span className="step-number">01</span><span className="step-icon"><Search size={22} /></span><strong>اختر منتجك من التاجر</strong><p>قارن منتجات تجارنا ومصدرها من المصانع.</p></div>
            <span className="step-connector" />
            <div className="step-card"><span className="step-number">02</span><span className="step-icon peach-step"><ShoppingBag size={22} /></span><strong>راجع طلبك بوضوح</strong><p>اعرف قيمة المنتج والشحن قبل ما تكمل.</p></div>
            <span className="step-connector" />
            <div className="step-card"><span className="step-number">03</span><span className="step-icon lilac-step"><Truck size={22} /></span><strong>المصنع يجهّز ويرسل</strong><p>تنطلق الشحنة من المصنع مباشرة إلى عنوانك.</p></div>
            <span className="step-connector" />
            <div className="step-card"><span className="step-number">04</span><span className="step-icon yellow-step"><PackageCheck size={22} /></span><strong>تابع واستلم طلبك</strong><p>تابع مسار الشحنة وأكّد استلامك عند وصولها.</p></div>
          </div>
        </section>

        <section className="trust-strip page-container"><div className="trust-mark"><ShieldCheck size={23} /></div><div><strong>الوضوح أولاً، في كل خطوة</strong><p>تكاليف الشحن والإرجاع والمسؤوليات تظهر بوضوح قبل الشراء.</p></div><a href="#footer-info">اعرف أكثر <ArrowLeft size={15} /></a></section>
      </main>

      <footer className="site-footer" id="footer-info">
        <div className="footer-main page-container">
          <div className="footer-brand-block"><a className="brand footer-brand" href="#top"><span className="brand-mark"><PackageCheck size={21} /></span><span className="brand-word">وسيط<span className="brand-dot">.</span></span></a><p>أزياء العائلة من تركيا ومصر،<br />التاجر يبيع والمصنع يرسل لبابك.</p><span className="footer-location"><MapPin size={14} /> من تركيا ومصر إلى السعودية</span></div>
          <div className="footer-column"><strong>تسوّق</strong><a href="#products" onClick={() => selectCategory("ملابس أطفال")}>ملابس الأطفال</a><a href="#products" onClick={() => selectCategory("أزياء نساء")}>أزياء النساء</a><a href="#products" onClick={() => selectCategory("أزياء رجال")}>أزياء الرجال</a><a href="#products" onClick={() => selectCategory("أحذية")}>الأحذية</a></div>
          <div className="footer-column"><strong>المساعدة</strong><button type="button" onClick={openTracking}>تتبع طلبك</button><a href="#how-it-works">كيف يعمل وسيط؟</a><button type="button" onClick={() => toast("مركز المساعدة", { description: "قنوات الدعم ستتاح مع الإطلاق." })}>تواصل معنا</button><a href="#footer-info">الأسئلة الشائعة</a></div>
          <div className="footer-column footer-seller-column"><strong>للتجار</strong><a href="#become-seller">انضم كتاجر</a><span>مصانع تركيا ومصر</span><span>الشحن من المصنع</span></div>
          <div className="footer-newsletter"><span className="newsletter-icon"><Sparkles size={18} /></span><strong>خلك قريب من الجديد</strong><p>تشكيلات أزياء جديدة من تجارنا.</p><form onSubmit={(event) => { event.preventDefault(); toast("شكراً لاهتمامك", { description: "النشرة البريدية ستكون متاحة عند الإطلاق." }); }}><input type="email" aria-label="بريدك الإلكتروني" placeholder="بريدك الإلكتروني" required /><button type="submit" aria-label="سجل بريدك"><ArrowLeft size={17} /></button></form></div>
        </div>
        <div className="footer-bottom"><div className="page-container footer-bottom-inner"><span>© ٢٠٢٦ وسيط. جميع الحقوق محفوظة.</span><span className="footer-note">هذه نسخة تجريبية؛ لا تُنفّذ مدفوعات أو حجوزات أو شحنات حقيقية.</span><span className="payment-types">خيارات الدفع ستُتاح عبر مزود مرخص</span></div></div>
      </footer>

      {cartOpen && <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCartOpen(false); }}>
        <aside className="cart-drawer" role="dialog" aria-modal="true" aria-label="سلة التسوق">
          <div className="drawer-header"><div><span className="drawer-kicker">اختياراتك</span><h2>سلة التسوق <span>({cartCount})</span></h2></div><button className="close-button" type="button" aria-label="إغلاق السلة" onClick={() => setCartOpen(false)}><X size={19} /></button></div>
          {cartItems.length ? <>
            <div className="drawer-shipping"><Truck size={16} /><span>رسوم الشحن النهائية تظهر قبل إتمام الشراء</span></div>
            <div className="cart-items">{cartItems.map((product) => <div className="cart-item" key={product.id}>
              <img src={product.image} alt="" /><div className="cart-item-info"><strong>{product.name}</strong><small>{product.seller} · بلد المنشأ: {product.origin}</small><span>{formatPrice(product.price)}</span><div className="quantity-control"><button type="button" aria-label="إنقاص الكمية" onClick={() => updateQuantity(product.id, -1)}><Minus size={14} /></button><span>{cart[product.id]}</span><button type="button" aria-label="زيادة الكمية" onClick={() => updateQuantity(product.id, 1)}><Plus size={14} /></button></div></div><button className="remove-item" type="button" aria-label="حذف من السلة" onClick={() => updateQuantity(product.id, -cart[product.id])}><X size={15} /></button>
            </div>)}</div>
            <div className="drawer-summary"><div><span>مجموع المنتجات</span><strong>{formatPrice(cartTotal)}</strong></div><div><span>الشحن</span><span>يُحدد لاحقاً</span></div><p><ShieldCheck size={14} /> هذا نموذج للسلة فقط، ولا تُنفذ عملية دفع.</p><button className="checkout-disabled" type="button" onClick={() => toast("الدفع غير متاح في النسخة التجريبية", { description: "ستتوفر عمليات الشراء عند اكتمال ربط مزود دفع مرخص." })}>تابع إلى إتمام الشراء <ArrowLeft size={16} /></button><button type="button" className="continue-shopping" onClick={() => setCartOpen(false)}>تابع التسوق</button></div>
          </> : <div className="empty-cart"><span className="empty-cart-icon"><ShoppingBag size={27} /></span><strong>سلتك تنتظر اختياراتك</strong><p>لقيت شيء عجبك؟ أضفه للسلة وبتلقاه هنا.</p><button className="button-primary" type="button" onClick={() => setCartOpen(false)}>تسوّق الآن <ArrowLeft size={16} /></button></div>}
        </aside>
      </div>}

      {trackingOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setTrackingOpen(false); }}>
        <section className="tracking-modal" role="dialog" aria-modal="true" aria-labelledby="tracking-title">
          <button className="close-button tracking-close" type="button" aria-label="إغلاق نافذة التتبع" onClick={() => setTrackingOpen(false)}><X size={19} /></button>
          <div className="tracking-icon"><PackageCheck size={27} /></div><span className="section-kicker">متابعة الشحنة</span><h2 id="tracking-title">وين وصل طلبك؟</h2><p>أدخل رقم الطلب أو رقم التتبع لمتابعة حالة شحنتك.</p>
          <form onSubmit={(event) => { event.preventDefault(); if (!trackingQuery.trim()) return; setTrackingSubmitted(true); }}><input value={trackingQuery} onChange={(event) => { setTrackingQuery(event.target.value); setTrackingSubmitted(false); }} placeholder="مثال: 100125" aria-label="رقم الطلب أو التتبع" required /><button className="button-primary" type="submit">تتبّع <ArrowLeft size={16} /></button></form>
          {trackingSubmitted && <div className="tracking-demo-result"><Clock3 size={17} /><span><strong>لا يوجد طلب فعلي بهذا الرقم</strong><small>التتبع متاح في النسخة التجريبية للتوضيح فقط.</small></span></div>}
          <div className="tracking-note"><ShieldCheck size={14} /> تتبع الطلبات الحقيقية سيُتاح بعد ربط شركة الشحن.</div>
        </section>
      </div>}

      <a className="floating-help" href="#footer-info" aria-label="مركز المساعدة"><CircleHelp size={19} /><span>تحتاج مساعدة؟</span></a>
    </div>
  );
}
