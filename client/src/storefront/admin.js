// Admin overrides for the NASJ storefront, kept in the owner's browser until
// orders/catalog move to the database. Shape:
// { hiddenCats:[index], extraCats:[name], overrides:{id:{title,price,before,image,hidden}},
//   extraProducts:[{title,brand,price,before,cat,image}] }
export const ADMIN_KEY = "nasj-admin-v1";

export function emptyAdmin() {
  return { hiddenCats: [], extraCats: [], overrides: {}, extraProducts: [] };
}

export function loadAdmin(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(ADMIN_KEY);
    if (!raw) return emptyAdmin();
    const parsed = JSON.parse(raw);
    return { ...emptyAdmin(), ...parsed };
  } catch {
    return emptyAdmin();
  }
}

export function saveAdmin(admin, storage = globalThis.localStorage) {
  storage?.setItem(ADMIN_KEY, JSON.stringify(admin));
}

// Apply overrides in place to storefront records; returns extra product ids.
export function applyAdmin(records, cats, admin, firstExtraId) {
  for (const name of admin.extraCats) if (!cats.includes(name)) cats.push(name);
  for (const [id, change] of Object.entries(admin.overrides)) {
    const record = records[Number(id)];
    if (!record) continue;
    if (change.title) record.title = change.title;
    if (Number(change.price) > 0) record.price = Number(change.price);
    if (Number(change.before) >= 0) record.before = Number(change.before) || record.price;
    if (change.image) record.adminImage = change.image;
    record.hidden = Boolean(change.hidden);
    record.off = record.before > record.price ? Math.round((1 - record.price / record.before) * 100) : 0;
  }
  const extraIds = [];
  admin.extraProducts.forEach((product, index) => {
    const id = firstExtraId + index;
    records[id] = {
      id,
      brand: product.brand || "نَسْج",
      title: product.title,
      price: Number(product.price) || 0,
      before: Number(product.before) || Number(product.price) || 0,
      cat: Number(product.cat) || 0,
      path: product.image || "",
      adminImage: product.image || "",
      keys: product.title,
      seller: product.brand || "نَسْج",
      off: 0,
      stars: "5.0",
      count: 0,
      used: false,
      hidden: Boolean(product.hidden),
    };
    const record = records[id];
    record.off = record.before > record.price ? Math.round((1 - record.price / record.before) * 100) : 0;
    extraIds.push(id);
  });
  return extraIds;
}

export const isVisible = (product, admin) =>
  !product.hidden && !admin.hiddenCats.includes(product.cat);
