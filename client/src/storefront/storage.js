// Local-only demo state. Ignore stale references and malformed entries instead of
// losing access to the catalog when an older browser session cannot be restored.
export function restoreStore(key, count) {
  let data;
  try {
    data = JSON.parse(localStorage.getItem(key));
  } catch {
    return {};
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const validId = id => Number.isInteger(id) && id >= 0 && id < count;
  const list = value => (Array.isArray(value) ? value : []);
  const ids = value => [...new Set(list(value).filter(validId))];
  const line = item =>
    item &&
    validId(item.id) &&
    Number.isInteger(item.qty) &&
    item.qty >= 1 &&
    item.qty <= 10 &&
    typeof item.size === "string";
  const validOrder = o =>
    o &&
    typeof o.id === "string" &&
    /^\d+$/.test(o.id) &&
    Array.isArray(o.items) &&
    o.items.length > 0 &&
    o.items.every(line) &&
    Number.isInteger(o.step) &&
    o.step >= 0 &&
    o.step <= 7 &&
    o.amount &&
    ["goods", "ship", "fee", "total"].every(k => Number.isFinite(o.amount[k]));
  return {
    fav: ids(data.fav),
    history: ids(data.history).slice(0, 12),
    cart: list(data.cart).filter(line),
    orders: list(data.orders).filter(validOrder),
    drafts: list(data.drafts).filter(d => d && typeof d.title === "string"),
    samples: list(data.samples).filter(
      s =>
        s &&
        [41, 45, 46, 47, 48, 49, 50, 51].includes(s.id) &&
        validId(s.id) &&
        typeof s.size === "string"
    ),
    name: typeof data.name === "string" ? data.name.slice(0, 14) : "",
    city: typeof data.city === "string" ? data.city.slice(0, 55) : "الرياض",
  };
}
