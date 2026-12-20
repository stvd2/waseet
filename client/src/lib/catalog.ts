export type Category = "ملابس أطفال" | "أزياء نساء" | "أزياء رجال";

export type Product = {
  id: string;
  name: string;
  category: Category;
  subcategory: string;
  sizeNote: string;
  price: number;
  was?: number;
  rating: string;
  reviews: number;
  seller: string;
  origin: "تركيا" | "مصر";
  image: string;
  condition: "جديد";
  badge?: string;
};

export const products: Product[] = [
  {
    id: "p1",
    name: "طقم أطفال قطني للطلعات اليومية",
    category: "ملابس أطفال",
    subcategory: "ملابس أطفال",
    sizeNote: "مقاسات متنوعة",
    price: 119,
    was: 149,
    rating: "4.8",
    reviews: 34,
    seller: "متجر أجيال",
    origin: "تركيا",
    image: "/products/kids-clothes.webp",
    condition: "جديد",
  },
  {
    id: "p2",
    name: "فستان عيد للأطفال بتفاصيل ناعمة",
    category: "ملابس أطفال",
    subcategory: "فساتين العيد",
    sizeNote: "مقاسات متنوعة",
    price: 169,
    rating: "4.9",
    reviews: 28,
    seller: "بوتيك ليلى",
    origin: "مصر",
    image: "/products/kids-eid.webp",
    condition: "جديد",
    badge: "فساتين العيد",
  },
  {
    id: "p3",
    name: "فستان سهرة أنيق بقصة انسيابية",
    category: "أزياء نساء",
    subcategory: "فساتين سهرة",
    sizeNote: "مقاسات متنوعة",
    price: 349,
    was: 429,
    rating: "4.9",
    reviews: 42,
    seller: "دار الأناقة",
    origin: "تركيا",
    image: "/products/womens-evening.webp",
    condition: "جديد",
  },
  {
    id: "p4",
    name: "فستان مناسبات بتصميم محتشم",
    category: "أزياء نساء",
    subcategory: "فساتين مناسبات",
    sizeNote: "مقاسات متنوعة",
    price: 289,
    rating: "4.7",
    reviews: 31,
    seller: "لمسة مصرية",
    origin: "مصر",
    image: "/products/womens-occasion.webp",
    condition: "جديد",
  },
  {
    id: "p5",
    name: "طقم بيجامة نسائي ناعم",
    category: "أزياء نساء",
    subcategory: "بجامات نسائية",
    sizeNote: "مقاسات متنوعة",
    price: 139,
    rating: "4.8",
    reviews: 37,
    seller: "منام ناعم",
    origin: "تركيا",
    image: "/products/womens-pajamas.webp",
    condition: "جديد",
  },
  {
    id: "p6",
    name: "تنورة رسمية بطيات كلاسيكية",
    category: "أزياء نساء",
    subcategory: "تنانير رسمية",
    sizeNote: "مقاسات متنوعة",
    price: 159,
    was: 199,
    rating: "4.7",
    reviews: 23,
    seller: "بوتيك نورة",
    origin: "مصر",
    image: "/products/womens-skirt.webp",
    condition: "جديد",
  },
  {
    id: "p7",
    name: "إطلالة رجالية أنيقة للمناسبات",
    category: "أزياء رجال",
    subcategory: "أزياء رجالية",
    sizeNote: "مقاسات متنوعة",
    price: 259,
    rating: "4.8",
    reviews: 26,
    seller: "أناقة الرجال",
    origin: "تركيا",
    image: "/products/mens-outfit.webp",
    condition: "جديد",
  },
];
