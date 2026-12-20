import { z } from "zod";
export const MAX_FILES = 10;
export const MAX_BYTES = 10 * 1024 * 1024;
export const fileExtensions = [
  "pdf",
  "ai",
  "psd",
  "png",
  "jpg",
  "jpeg",
] as const;
export const quantities = ["50", "100", "250", "500", "1000", "1000+"] as const;
export const adultSizes = ["XS", "S", "M", "L", "XL", "2XL", "3XL"] as const;
export const childSizes = ["2–3", "4–5", "6–7", "8–9"] as const;
export const garmentTypes = [
  "تيشيرت",
  "هودي",
  "قميص",
  "فستان",
  "عباءة",
  "بنطال",
  "قطعة أخرى",
  "طقم أطفال",
  "تنورة",
  "بيجامة",
  "معطف",
  "طقم رجالي",
  "فستان أطفال",
] as const;
export const fabricTypes = [
  "قطن",
  "قطن عضوي",
  "بوليستر",
  "كتان",
  "مزيج أقمشة",
  "أحتاج توصية",
] as const;
export const fitTypes = ["عادية", "واسعة", "محددة", "أحتاج توصية"] as const;
export const colorNames = [
  "أسود",
  "أبيض",
  "بيج",
  "أزرق",
  "أخضر",
  "لون مخصص",
] as const;
export function fileType(name: string) {
  if (!name || name.length > 180 || /[\\/\u0000-\u001f\u007f]/u.test(name))
    return undefined;
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return undefined;
  return fileExtensions.find(ext => ext === name.slice(dot + 1).toLowerCase());
}
export function isChildGarment(type: string) {
  return type === "طقم أطفال" || type === "فستان أطفال";
}

export const catalogSamples = [
  {
    productId: 41,
    id: "معطف",
    ar: "معطف",
    en: "Coat",
    image: "/catalog/p41.avif",
  },
  {
    productId: 45,
    id: "طقم أطفال",
    ar: "طقم أطفال",
    en: "Kids’ set",
    image: "/products/kids-clothes.webp",
  },
  {
    productId: 46,
    id: "فستان أطفال",
    ar: "فستان أطفال",
    en: "Girls’ dress",
    image: "/products/kids-eid.webp",
  },
  {
    productId: 47,
    id: "فستان",
    ar: "فستان سهرة",
    en: "Evening dress",
    image: "/products/womens-evening.webp",
  },
  {
    productId: 48,
    id: "فستان",
    ar: "فستان مناسبات",
    en: "Occasion dress",
    image: "/products/womens-occasion.webp",
  },
  {
    productId: 49,
    id: "بيجامة",
    ar: "بيجامة",
    en: "Pajamas",
    image: "/products/womens-pajamas.webp",
  },
  {
    productId: 50,
    id: "تنورة",
    ar: "تنورة",
    en: "Skirt",
    image: "/products/womens-skirt.webp",
  },
  {
    productId: 51,
    id: "طقم رجالي",
    ar: "طقم رجالي",
    en: "Men’s set",
    image: "/products/mens-outfit.webp",
  },
] as const;
export const sampleFields = z.object({
  garment: z.enum(garmentTypes),
  fabric: z.enum(fabricTypes),
  fit: z.enum(fitTypes),
  size: z.enum([...adultSizes, ...childSizes]).optional(),
  colors: z
    .array(z.enum(colorNames))
    .min(1)
    .max(colorNames.length)
    .refine(values => new Set(values).size === values.length),
  quantity: z.enum(quantities),
  email: z.string().trim().max(160).email(),
  notes: z.string().max(1000).default(""),
  language: z.enum(["ar", "en"]),

  productId: z.number().int().optional(),
});
