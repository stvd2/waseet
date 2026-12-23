/** Offline-only demonstration data. No people, orders, contact details or credentials. */
export const stagingStorefront = {
  environment: "preview",
  dataMode: "synthetic",
  synthetic: true,
  categories: [
    { id: 0, name: "رجالي — اختبار", visible: true, sortOrder: 0 },
    { id: 1, name: "نسائي — اختبار", visible: true, sortOrder: 1 },
    { id: 2, name: "أطفال — اختبار", visible: true, sortOrder: 2 },
    { id: 10, name: "عروض — اختبار", visible: true, sortOrder: 3 },
    { id: 11, name: "عينات — اختبار", visible: true, sortOrder: 4 },
  ],
  products: [
    { id: 45, cat: 11, title: "طقم أطفال — منتج اختبار", price: 100, imageUrls: ["/products/kids-clothes.webp"] },
    { id: 46, cat: 2, title: "فستان أطفال — منتج اختبار", price: 120, imageUrls: ["/products/kids-eid.webp"] },
    { id: 47, cat: 10, title: "فستان نسائي — منتج اختبار", price: 150, imageUrls: ["/products/womens-evening.webp"] },
    { id: 48, cat: 1, title: "طقم نسائي — منتج اختبار", price: 130, imageUrls: ["/products/womens-occasion.webp"] },
    { id: 49, cat: 0, title: "قميص رجالي — منتج اختبار", price: 90, imageUrls: ["/catalog/p7.webp"] },
  ].map(product => ({
    ...product, categoryId: product.cat, synthetic: true, visible: true,
    brand: "علامة اختبار اصطناعية", seller: "متجر اختبار اصطناعي", rating: 0, stars: 0, reviewCount: 0,
    sizes: ["S", "M", "L"], colors: ["أسود", "أبيض"], designs: ["سادة"],
    merchantListing: true, origin: "", condition: "جديد",
  })),
  terms: [],
};
