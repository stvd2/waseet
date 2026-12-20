import { describe, expect, it } from "vitest";
import { applyAdmin, emptyAdmin, isVisible, loadAdmin, saveAdmin } from "./admin.js";

describe("nasj admin overrides", () => {
  it("edits price/offer, hides, adds a category and a product", () => {
    const records = [{ id: 0, title: "قديم", price: 100, before: 100, cat: 0 }];
    const cats = ["أحذية"];
    const admin = {
      ...emptyAdmin(),
      hiddenCats: [0],
      extraCats: ["عبايات"],
      overrides: { 0: { price: 80, before: 120 } },
      extraProducts: [{ title: "عباية", price: 200, before: 250, cat: 1, image: "x.webp" }],
    };
    const extraIds = applyAdmin(records, cats, admin, 1);
    expect(cats).toEqual(["أحذية", "عبايات"]);
    expect(records[0]).toMatchObject({ price: 80, before: 120, off: 33 });
    expect(isVisible(records[0], admin)).toBe(false);
    expect(extraIds).toEqual([1]);
    expect(records[1]).toMatchObject({ title: "عباية", cat: 1, off: 20 });
    expect(isVisible(records[1], admin)).toBe(true);
  });

  it("round-trips through storage", () => {
    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    saveAdmin({ ...emptyAdmin(), extraCats: ["جديد"] }, storage);
    expect(loadAdmin(storage).extraCats).toEqual(["جديد"]);
  });
});
