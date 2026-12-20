import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CircleCheck,
  Globe2,
  Layers3,
  PackageCheck,
  RotateCcw,
  Ruler,
  Scissors,
  Send,
  Shirt,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import {
  sampleFields,
  quantities,
  fileType,
  MAX_BYTES,
  MAX_FILES,
  adultSizes,
  childSizes,
  isChildGarment,
  catalogSamples,
} from "@shared/sampleRequest";
import "./sampleRequest.css";
import { useMutation } from "@tanstack/react-query";
import { sendSample } from "@/storefront/cloud";
import { z } from "zod";

type Language = "ar" | "en";
type Choice = { id: string; ar: string; en: string; image?: string };

const defaults: Choice[] = [
  {
    id: "تيشيرت",
    ar: "تيشيرت",
    en: "T-shirt",
    image: "/products/kids-clothes.webp",
  },
  { id: "هودي", ar: "هودي", en: "Hoodie", image: "/products/mens-outfit.webp" },
  { id: "قميص", ar: "قميص", en: "Shirt", image: "/products/mens-outfit.webp" },
  {
    id: "فستان",
    ar: "فستان",
    en: "Dress",
    image: "/products/womens-evening.webp",
  },
  {
    id: "عباءة",
    ar: "عباءة",
    en: "Abaya",
    image: "/products/womens-occasion.webp",
  },
  {
    id: "بنطال",
    ar: "بنطال",
    en: "Trousers",
    image: "/products/womens-skirt.webp",
  },
  {
    id: "قطعة أخرى",
    ar: "قطعة أخرى",
    en: "Other",
    image: "/products/fashion.jpg",
  },
];
const fabrics: Choice[] = [
  { id: "قطن", ar: "قطن ناعم", en: "Soft cotton" },
  { id: "قطن عضوي", ar: "قطن عضوي", en: "Organic cotton" },
  { id: "بوليستر", ar: "بوليستر", en: "Polyester" },
  { id: "كتان", ar: "كتان طبيعي", en: "Natural linen" },
  { id: "مزيج أقمشة", ar: "مزيج أقمشة", en: "Fabric blend" },
  { id: "أحتاج توصية", ar: "أحتاج توصية", en: "Need a recommendation" },
];
const fits: Choice[] = [
  { id: "عادية", ar: "قَصّة عادية", en: "Regular" },
  { id: "واسعة", ar: "قَصّة واسعة", en: "Relaxed" },
  { id: "محددة", ar: "قَصّة محددة", en: "Slim" },
  { id: "أحتاج توصية", ar: "أحتاج توصية", en: "Need a recommendation" },
];
const colors = [
  { ar: "أسود", en: "Black", value: "#252525" },
  { ar: "أبيض", en: "White", value: "#faf9f5" },
  { ar: "بيج", en: "Beige", value: "#d6c2a5" },
  { ar: "أزرق", en: "Blue", value: "#55799a" },
  { ar: "أخضر", en: "Green", value: "#74836b" },
  {
    ar: "لون مخصص",
    en: "Custom",
    value: "linear-gradient(135deg,#e6a16d,#db7f84,#7b78a8)",
  },
];
function readAttachment(file: File) {
  return new Promise<{ name: string; data: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error("Read failed"));
    reader.onload = () =>
      resolve({ name: file.name, data: String(reader.result).split(",")[1] });
    reader.readAsDataURL(file);
  });
}
function optionName(choice: Choice, language: Language) {
  return language === "ar" ? choice.ar : choice.en;
}

export default function SampleRequest() {
  const [language, setLanguage] = useState<Language>("ar");
  const product = new URLSearchParams(window.location.search).get("product");
  const initial = catalogSamples.find(
    item => String(item.productId) === product
  );
  const garments = initial
    ? [initial, ...defaults.filter(item => item.id !== initial.id)]
    : defaults;
  const [garment, setGarment] = useState<string>(initial?.id ?? "");
  const sizes = isChildGarment(garment) ? childSizes : adultSizes;
  const [fabric, setFabric] = useState("");
  const [fit, setFit] = useState("");
  const [size, setSize] = useState("");
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [quantity, setQuantity] = useState("100");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<
    "missing" | "failed" | "invalid" | "limited" | null
  >(null);
  const [fileError, setFileError] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const locked = useRef(false);
  const index = quantities.findIndex(v => v === quantity);
  const [reference, setReference] = useState<string | null>(null);
  const rtl = language === "ar";
  const t = rtl
    ? {
        lang: "English",
        badge: "أطلق مجموعتك بثقة",
        hero: "صمّم عيّنتك الخاصة",
        intro:
          "اختر القطعة ومواصفاتها، من القَصّة والقماش إلى اللون. نَسْج يساعدك على تحويل فكرتك إلى عيّنة تراجعها قبل الإنتاج.",
        choose: "ابدأ بتصميم طلبك",
        product: "نوع المنتج",
        productHint: "اختر القطعة التي ترغب بتصنيعها",
        fabric: "القماش",
        fabricHint: "اختر الخامة المناسبة لفكرتك",
        fit: "القصّة والمقاس",
        fitHint: "اختر القصّة ومقاس العينة",
        color: "لون العينة",
        colorHint: "يمكنك اختيار أكثر من لون",
        size: "مقاس العينة",
        files: "ملفات التصميم",
        filesHint: "أضف ملف المواصفات أو صوراً مرجعية",
        tech: "ملف المواصفات أو التصميم",
        optional: "اختياري",
        chooseFile: "اختر ملفات من جهازك",
        fileHelp:
          "PDF أو AI أو PSD أو PNG أو JPG · حتى 10 ملفات بمجموع 10 ميجابايت",
        extraFiles: "مرفقات إضافية",
        notes: "ملاحظات",
        notesHint: "أي تفاصيل خاصة أو تعليمات إضافية (اختياري)",
        quantity: "الكمية التقديرية للإنتاج بالجملة",
        email: "بريد التواصل",
        emailHint: "name@brand.com",
        summary: "ملخص طلب العينة",
        progress: "اكتمال الطلب",
        start: "لنبدأ",
        notSelected: "لم يُحدّد بعد",
        sampleCount: "كمية الإنتاج",
        minimum: "الحد الأدنى للإنتاج يُحدد بعد مراجعة المواصفات",
        sampleCredit: "تُراجع تكلفة العينة معك قبل تأكيد الطلب",
        submit: "أرسل طلب العينة",
        sending: "جارٍ الإرسال...",
        success: "تم استلام طلب العينة",
        successText:
          "احتفظ برقم الطلب للمراجعة. استلام الطلب لا يعني بدء الإنتاج.",
        requestNo: "رقم الطلب",
        newRequest: "طلب عينة جديد",
        failed: "تعذّر إرسال الطلب، حاول مرة أخرى.",
        selectColor: "اختر لوناً واحداً على الأقل.",
        missing: "أكمل نوع القطعة والقماش والقصّة واللون والبريد الإلكتروني.",
        sample: "معاينة قبل الإنتاج",
        sampleFoot: "من الفكرة إلى عينة واضحة المواصفات",
        garmentSummary: "القطعة",
        fitSummary: "القَصّة",
        fabricSummary: "القماش",
        colorSummary: "اللون",
        sizeSummary: "المقاس",
        emailSummary: "البريد",
        colors: "لون مخصص",
        pieces: " قطعة",
        secure: "تُحفظ البيانات والمرفقات في قاعدة بيانات المتجر عند الإرسال",
        title: "اطلب عيّنتك الآن",
        invalid: "تحقّق من نوع المرفقات وحجمها ومحتواها.",
        limited: "طلبات كثيرة. حاول بعد عشر دقائق.",
      }
    : {
        lang: "العربية",
        badge: "Build your next collection",
        hero: "Design your own sample",
        intro:
          "Choose your garment specifications, from fit and fabric to color. NASJ helps turn your idea into a sample you can review before production.",
        choose: "Start designing your order",
        product: "Product type",
        productHint: "Choose the garment you want to make",
        fabric: "Fabric",
        fabricHint: "Select the fabric for your idea",
        fit: "Fit & size",
        fitHint: "Choose the fit and sample size",
        color: "Sample color",
        colorHint: "You can select more than one color",
        size: "Sample size",
        files: "Design files",
        filesHint: "Add a specification sheet or reference images",
        tech: "Tech pack or mockup",
        optional: "Optional",
        chooseFile: "Choose files from your device",
        fileHelp: "PDF, AI, PSD, PNG or JPG · Up to 10 files, 10 MB total",
        extraFiles: "Additional files",
        notes: "Notes",
        notesHint: "Any special instructions or details (optional)",
        quantity: "Estimated bulk quantity",
        email: "Contact email",
        emailHint: "name@brand.com",
        summary: "Sample order summary",
        progress: "Order progress",
        start: "Let’s begin",
        notSelected: "Not selected",
        sampleCount: "Bulk quantity",
        minimum: "Production minimum is confirmed after reviewing your brief",
        sampleCredit: "Sample cost will be reviewed before confirmation",
        submit: "Request a sample",
        sending: "Sending...",
        success: "Your sample request was received",
        successText:
          "Keep your reference for follow-up. Production has not started.",
        requestNo: "Request number",
        newRequest: "New sample request",
        failed: "We couldn’t send your request. Please try again.",
        selectColor: "Select at least one color.",
        missing: "Choose a garment, fabric, fit, color, and enter your email.",
        sample: "Pre-production sample",
        sampleFoot: "From idea to a clearly specified sample",
        garmentSummary: "Product",
        fitSummary: "Fit",
        fabricSummary: "Fabric",
        colorSummary: "Color",
        sizeSummary: "Size",
        emailSummary: "Email",
        colors: "Custom color",
        pieces: " pcs",
        secure: "Submitted data and files are saved in the store database",
        title: "Request your sample",
        invalid: "Check the file types, size and contents.",
        limited: "Too many requests. Try again in ten minutes.",
      };
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [reference]);
  const progress =
    [
      garment,
      fit,
      fabric,
      selectedColors.length,
      sampleFields.shape.email.safeParse(email).success,
    ].filter(Boolean).length * 20;
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const submitMutation = useMutation({
    mutationFn: async ({
      details,
      files,
    }: {
      details: z.infer<typeof sampleFields>;
      files: { name: string; data: string }[];
    }) => {
      const key = JSON.stringify([
        details,
        files.map(f => [f.name, f.data.length, f.data.slice(-48)]),
      ]);
      if (attempt.current?.key !== key)
        attempt.current = { key, id: crypto.randomUUID() };
      return sendSample(attempt.current.id, details, files);
    },
    gcTime: 0,
    retry: false,
    networkMode: "always",
    onSuccess: ({ reference }) => {
      attempt.current = null;
      setReference(reference);
      setFiles([]);
    },
    onError: err =>
      setError(
        err.message === "SAMPLE_LIMIT"
          ? "limited"
          : err.message === "INVALID_ATTACHMENT"
            ? "invalid"
            : "failed"
      ),
    onSettled: () => {
      locked.current = false;
    },
  });
  const busy = preparing || submitMutation.isPending;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked.current || reference) return;
    const parsed = sampleFields.safeParse({
      garment,
      productId: initial?.id === garment ? initial.productId : undefined,
      fabric,
      fit,
      size: size || undefined,
      colors: selectedColors,
      quantity,
      email,
      notes,
      language,
    });
    if (!parsed.success) {
      setError("missing");
      return;
    }
    if (fileError) {
      setError("invalid");
      return;
    }
    locked.current = true;
    setPreparing(true);
    setError(null);
    try {
      const uploads = await Promise.all(files.map(readAttachment));
      submitMutation.mutate({ details: parsed.data, files: uploads });
    } catch {
      locked.current = false;
      setError("invalid");
    } finally {
      setPreparing(false);
    }
  };

  const toggleColor = (color: string) =>
    setSelectedColors(current =>
      current.includes(color)
        ? current.filter(item => item !== color)
        : [...current, color]
    );
  const selectFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    const next = [...files, ...chosen];
    setError(null);
    if (
      next.length > MAX_FILES ||
      next.some(f => !f.size || !fileType(f.name)) ||
      next.reduce((total, f) => total + f.size, 0) > MAX_BYTES
    ) {
      setFileError(true);
      return;
    }
    setFileError(false);
    setFiles(next);
  };

  return (
    <section
      id="sample-request"
      className="sample-section sample-v2"
      dir={rtl ? "rtl" : "ltr"}
      lang={language}
    >
      <header className="sample-v2-hero">
        <div className="sample-v2-hero-inner page-container">
          <a
            href="/"
            className="sample-v2-brand"
            aria-label={rtl ? "متجر نَسْج" : "NASJ store"}
          >
            <img src="/brand/nasj.png" alt="" />
          </a>
          <div className="sample-v2-hero-tools">
            <button
              className="sample-v2-lang"
              type="button"
              onClick={() => setLanguage(rtl ? "en" : "ar")}
            >
              <Globe2 size={15} />
              {t.lang}
            </button>
            <a href="/" className="sample-v2-cart">
              <PackageCheck size={16} />
              {rtl ? "العودة للمتجر" : "Back to store"}
            </a>
          </div>
          <div className="sample-v2-hero-copy">
            <span className="sample-v2-badge">
              <Sparkles size={14} />
              {t.badge}
            </span>
            <h1>{t.hero}</h1>
            <p>{t.intro}</p>
          </div>
          <div className="sample-v2-orbit orbit-one" />
          <div className="sample-v2-orbit orbit-two" />
        </div>
      </header>
      <div
        className={
          "sample-v2-workspace page-container" + (reference ? " completed" : "")
        }
      >
        <form className="sample-v2-form" onSubmit={submit}>
          {reference ? (
            <div className="sample-v2-success" role="status">
              <span className="sample-success-icon">
                <CircleCheck size={30} />
              </span>
              <h3>{t.success}</h3>
              <p>{t.successText}</p>
              <div className="sample-success-ref">
                <span>{t.requestNo}</span>
                <strong dir="ltr">{reference}</strong>
              </div>
              <button
                className="sample-v2-submit"
                type="button"
                onClick={() => {
                  setReference(null);
                  setQuantity("100");
                  submitMutation.reset();
                  setGarment("");
                  setFabric("");
                  setFit("");
                  setSize("");
                  setSelectedColors([]);
                  setFiles([]);
                  setNotes("");
                  setEmail("");
                }}
              >
                <RotateCcw size={16} />
                {t.newRequest}
              </button>
            </div>
          ) : (
            <fieldset disabled={busy}>
              <SampleStep
                number="1"
                title={t.product}
                hint={t.productHint}
                icon={<Shirt size={19} />}
              >
                <div className="sample-v2-products">
                  {garments.map(item => (
                    <button
                      type="button"
                      key={item.id}
                      className={`sample-v2-product ${garment === item.id ? "selected" : ""}`}
                      aria-pressed={garment === item.id}
                      onClick={() => {
                        if (isChildGarment(garment) !== isChildGarment(item.id))
                          setSize("");
                        setGarment(item.id);
                      }}
                    >
                      <span className="sample-v2-product-image">
                        <img src={item.image} alt="" loading="lazy" />
                      </span>
                      <span>{optionName(item, language)}</span>
                      {garment === item.id && (
                        <i>
                          <Check size={12} />
                        </i>
                      )}
                    </button>
                  ))}
                </div>
              </SampleStep>
              <SampleStep
                number="2"
                title={t.fit}
                hint={t.fitHint}
                icon={<Ruler size={19} />}
              >
                <div className="sample-v2-choice-grid">
                  {fits.map(item => (
                    <button
                      type="button"
                      key={item.id}
                      className={`sample-v2-choice ${fit === item.id ? "selected" : ""}`}
                      aria-pressed={fit === item.id}
                      onClick={() => setFit(item.id)}
                    >
                      {fit === item.id && <Check size={14} />}
                      {optionName(item, language)}
                    </button>
                  ))}
                </div>
                <div className="sample-v2-subtitle">
                  {t.size} ({t.optional})
                </div>
                <div className="sample-v2-sizes">
                  {sizes.map(item => (
                    <button
                      type="button"
                      key={item}
                      className={size === item ? "selected" : ""}
                      aria-pressed={size === item}
                      onClick={() => setSize(size === item ? "" : item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </SampleStep>
              <SampleStep
                number="3"
                title={t.fabric}
                hint={
                  garment
                    ? t.fabricHint
                    : rtl
                      ? "اختر نوع القطعة أولاً"
                      : "Select a product first"
                }
                icon={<Layers3 size={19} />}
              >
                <div className="sample-v2-choice-grid fabric-grid">
                  {fabrics.map(item => (
                    <button
                      type="button"
                      key={item.id}
                      className={`sample-v2-choice ${fabric === item.id ? "selected" : ""}`}
                      aria-pressed={fabric === item.id}
                      onClick={() => setFabric(item.id)}
                    >
                      {fabric === item.id && <Check size={14} />}
                      {optionName(item, language)}
                    </button>
                  ))}
                </div>
              </SampleStep>
              <SampleStep
                number="4"
                title={t.color}
                hint={t.colorHint}
                icon={<Sparkles size={19} />}
              >
                <div className="sample-v2-colors">
                  {colors.map(item => (
                    <button
                      type="button"
                      key={item.ar}
                      className={`sample-v2-color ${selectedColors.includes(item.ar) ? "selected" : ""}`}
                      aria-pressed={selectedColors.includes(item.ar)}
                      onClick={() => toggleColor(item.ar)}
                    >
                      <span style={{ "--swatch": item.value } as CSSProperties}>
                        {selectedColors.includes(item.ar) && (
                          <Check size={16} />
                        )}
                      </span>
                      <small>{rtl ? item.ar : item.en}</small>
                    </button>
                  ))}
                </div>
              </SampleStep>
              <SampleStep
                number="5"
                title={t.files + " (" + t.optional + ")"}
                hint={t.filesHint}
                icon={<UploadCloud size={19} />}
              >
                <label className="sample-v2-upload">
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.ai,.psd,.png,.jpg,.jpeg"
                    onChange={selectFiles}
                  />
                  <span className="sample-v2-upload-icon">
                    <UploadCloud size={21} />
                  </span>
                  <strong>
                    {files.length
                      ? rtl
                        ? `تم اختيار ${files.length} ملف`
                        : `${files.length} files selected`
                      : t.chooseFile}
                  </strong>
                  <small>{t.fileHelp}</small>
                </label>
                {fileError && (
                  <p role="alert">
                    {t.invalid}{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setFileError(false);
                        setError(null);
                      }}
                    >
                      {rtl
                        ? "تجاهل الملفات المرفوضة"
                        : "Discard rejected files"}
                    </button>
                  </p>
                )}
                {files.length > 0 && (
                  <div className="sample-v2-file-list">
                    {files.map((file, i) => (
                      <span key={i}>
                        <Check size={13} />
                        <bdi>{file.name}</bdi>
                        <button
                          type="button"
                          aria-label={(rtl ? "حذف " : "Remove ") + file.name}
                          onClick={() => {
                            setFiles(files.filter((_, j) => j !== i));
                            setError(null);
                          }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </SampleStep>
              <SampleStep
                number="6"
                title={t.notes}
                hint={t.notesHint}
                icon={<Scissors size={19} />}
              >
                <label className="sample-v2-textarea">
                  <span>{t.optional}</span>
                  <textarea
                    value={notes}
                    onChange={event => setNotes(event.target.value)}
                    maxLength={1000}
                    placeholder={
                      rtl
                        ? "اكتب أي تفاصيل تساعدنا على فهم التصميم..."
                        : "Share any details that help us understand your design..."
                    }
                  />
                </label>
                <div className="sample-v2-fields">
                  <label className="sample-v2-field">
                    <span>{t.quantity}</span>
                    <span className="sample-v2-select">
                      <select
                        value={quantity}
                        onChange={event => setQuantity(event.target.value)}
                      >
                        {quantities.map(amount => (
                          <option key={amount} value={amount}>
                            {amount}
                            {t.pieces}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={15} />
                    </span>
                  </label>
                  <label className="sample-v2-field">
                    <span>{t.email}</span>
                    <input
                      type="email"
                      required
                      maxLength={160}
                      value={email}
                      onChange={event => setEmail(event.target.value)}
                      placeholder={t.emailHint}
                      dir="ltr"
                    />
                  </label>
                </div>
              </SampleStep>
              {error && <p role="alert">{t[error]}</p>}{" "}
              <button
                className="sample-v2-submit"
                type="submit"
                disabled={busy}
              >
                <Send size={17} />
                {busy ? t.sending : t.submit}
                <Arrow size={17} />
              </button>
              <p className="sample-v2-private">
                <Check size={14} />
                {t.secure}
              </p>
            </fieldset>
          )}
        </form>
        {!reference && (
          <aside className="sample-v2-summary">
            <div className="sample-v2-summary-head">
              <div>
                <span>{t.progress}</span>
                <h3>{t.summary}</h3>
              </div>
              <span className="sample-v2-percent">{progress}%</span>
            </div>
            <div className="sample-v2-progress">
              <span style={{ width: `${progress}%` }} />
            </div>
            <button
              type="button"
              className="sample-v2-start"
              onClick={() =>
                document
                  .querySelector(".sample-v2-products")
                  ?.scrollIntoView({ behavior: "auto", block: "center" })
              }
            >
              {t.start}
              <Arrow size={15} />
            </button>
            <div className="sample-v2-summary-list">
              <SummaryRow
                label={t.garmentSummary}
                value={
                  garment
                    ? (garments.find(item => item.id === garment)?.[language] ??
                      garment)
                    : t.notSelected
                }
              />
              <SummaryRow
                label={t.fitSummary}
                value={
                  fit
                    ? (fits.find(item => item.id === fit)?.[language] ?? fit)
                    : t.notSelected
                }
              />
              <SummaryRow
                label={t.fabricSummary}
                value={
                  fabric
                    ? (fabrics.find(item => item.id === fabric)?.[language] ??
                      fabric)
                    : t.notSelected
                }
              />
              <SummaryRow
                label={t.colorSummary}
                value={
                  selectedColors.length
                    ? selectedColors
                        .map(
                          color =>
                            colors.find(item => item.ar === color)?.[
                              language
                            ] ?? color
                        )
                        .join(rtl ? "، " : ", ")
                    : t.notSelected
                }
              />
              <SummaryRow label={t.sizeSummary} value={size || t.notSelected} />
              <SummaryRow
                label={t.emailSummary}
                value={email || t.notSelected}
              />
            </div>
            <div className="sample-v2-counter">
              <span>{t.sampleCount}</span>
              <div dir="ltr">
                <button
                  type="button"
                  disabled={busy || index <= 0}
                  aria-label={rtl ? "تقليل الكمية" : "Decrease quantity"}
                  onClick={() => setQuantity(quantities[index - 1])}
                >
                  −
                </button>
                <strong>{quantity}</strong>
                <button
                  type="button"
                  disabled={busy || index >= quantities.length - 1}
                  aria-label={rtl ? "زيادة الكمية" : "Increase quantity"}
                  onClick={() => setQuantity(quantities[index + 1])}
                >
                  +
                </button>
              </div>
            </div>
            <div className="sample-v2-note">
              <span>
                <PackageCheck size={17} />
              </span>
              <p>{t.minimum}</p>
            </div>
            <div className="sample-v2-note gold">
              <span>
                <Sparkles size={16} />
              </span>
              <p>{t.sampleCredit}</p>
            </div>
            <div className="sample-v2-summary-foot">
              <Check size={14} />
              {t.secure}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}

function SampleStep({
  number,
  title,
  hint,
  icon,
  children,
}: {
  number: string;
  title: string;
  hint: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="sample-v2-step">
      <div className="sample-v2-step-head">
        <span className="sample-v2-step-number">{number}</span>
        <span className="sample-v2-step-icon">{icon}</span>
        <div>
          <h3>{title}</h3>
          <p>{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="sample-v2-summary-row">
      <span>{label}</span>
      <strong
        className={
          value === "لم يُحدّد بعد" || value === "Not selected" ? "empty" : ""
        }
      >
        {value}
      </strong>
    </div>
  );
}
