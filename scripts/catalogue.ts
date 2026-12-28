/**
 * Catalogue helpers shared by the seed script and `npm run db:add-products`.
 *
 * Import this module dynamically (after any database reset) – it opens the
 * database through "@/lib/db".
 */
import { db, nowIso } from "@/lib/db";
import { applyMovement } from "@/lib/services/inventory";

export type Colour = [name: string, hex: string, code: string];
export interface CatalogueProduct {
  code: string;
  name: string;
  sub: string; // category/sub
  price: number; // rupees
  sale?: number;
  images: string[];
  colours: Colour[];
  family: string;
  desc: string;
  details: string[];
  halfSizes?: boolean;
  materials?: string[];
  isNew?: boolean;
  featured?: boolean;
  collection?: string;
  pierced?: boolean;
  daysAgo: number;
}

export const BLACK: Colour = ["Black", "#1b1714", "BLK"];
export const IVORY: Colour = ["Ivory", "#efe6d6", "IVR"];
export const NUDE: Colour = ["Nude", "#d8b79c", "NUD"];
export const TAN: Colour = ["Cognac", "#9a5b33", "COG"];
export const GOLD: Colour = ["Gold", "#c3a165", "GLD"];
export const SILVER: Colour = ["Silver", "#c9c9c9", "SLV"];
export const WHITE: Colour = ["White", "#f7f5f1", "WHT"];

/** Products added after the original catalogue so every subcategory carries 5–8 styles. */
export const EXTRA_PRODUCTS: CatalogueProduct[] = [
  // Flats
  { code: "MS-FL-203", name: "Ayla Suede Horsebit Loafer", sub: "shoes/flats", price: 8900, images: ["flat-tan-horsebit-loafer"], colours: [["Camel", "#a8743f", "CML"], BLACK], family: "brown", featured: true, halfSizes: true, daysAgo: 14, desc: "A soft suede loafer finished with a polished gold-tone horsebit – smart enough for the office, easy enough for the weekend.", details: ["Suede upper", "Leather lining", "Gold-tone horsebit", "Stacked 15 mm heel"] },
  { code: "MS-FL-204", name: "Gulnaar Embroidered Slipper", sub: "shoes/flats", price: 7400, images: ["flat-blue-embroidered-slipper"], colours: [["Powder Blue", "#b9cbd8", "PBL"]], family: "blue", isNew: true, collection: "Bridal Atelier", daysAgo: 4, desc: "A velvet slip-on hand-embroidered with a spray of blossoms in blush and gold thread.", details: ["Velvet upper", "Hand embroidery", "Cushioned leather insole"] },
  { code: "MS-FL-205", name: "Phulkari Khussa", sub: "shoes/flats", price: 4900, images: ["flat-red-khussa"], colours: [["Phulkari Red", "#b3262e", "PHK"]], family: "red", daysAgo: 27, desc: "A traditional khussa in tan leather, its vamp worked in vivid phulkari-inspired embroidery.", details: ["Leather with embroidered vamp", "Soft leather sole", "Handmade in Multan"] },
  { code: "MS-FL-206", name: "Noor Mesh Ballerina", sub: "shoes/flats", price: 6200, images: ["flat-black-mesh-ballerina"], colours: [BLACK], family: "black", isNew: true, halfSizes: true, daysAgo: 9, desc: "An airy fishnet-mesh ballerina with a delicate bow and a pointed toe.", details: ["Mesh upper with leather trims", "Bow detail", "Flexible rubber sole"] },
  { code: "MS-FL-207", name: "Dove Grey Buckle Loafer", sub: "shoes/flats", price: 7800, sale: 5900, images: ["flat-grey-buckle-loafer"], colours: [["Dove Grey", "#a7a39e", "DGY"]], family: "grey", daysAgo: 96, desc: "A slim suede loafer with a slender metal bar – quiet, polished and endlessly wearable.", details: ["Suede upper", "Metal bar detail", "Padded insole"] },
  // Sneakers
  { code: "MS-SN-404", name: "Skyline Leather Low-Top", sub: "shoes/sneakers", price: 9400, images: ["sneaker-white-low-top"], colours: [WHITE], family: "white", halfSizes: true, daysAgo: 31, desc: "A clean, all-white low-top in smooth leather on a cushioned cupsole.", details: ["Smooth leather upper", "Perforated toe", "Rubber cupsole"] },
  { code: "MS-SN-405", name: "Blossom Knit Runner", sub: "shoes/sneakers", price: 8200, images: ["sneaker-blush-knit"], colours: [["Blush", "#e8a7b7", "BLS"], WHITE], family: "pink", isNew: true, daysAgo: 5, desc: "A feather-light knit runner in soft blush with a springy foam sole.", details: ["Breathable knit upper", "Lightweight foam sole", "Removable insole"] },
  { code: "MS-SN-406", name: "Rosewood Suede Trainer", sub: "shoes/sneakers", price: 9600, sale: 7400, images: ["sneaker-pink-suede"], colours: [["Rosewood", "#d99a96", "RSW"]], family: "pink", daysAgo: 88, desc: "A retro-inspired trainer in rosewood suede with powder-blue side stripes and a gum sole.", details: ["Suede and leather", "Gum rubber sole", "Padded collar"] },
  // Boots
  { code: "MS-BT-505", name: "Taupe Over-the-Knee Boot", sub: "shoes/boots", price: 18900, images: ["boot-taupe-over-knee"], colours: [["Taupe", "#8a7266", "TAU"], BLACK], family: "brown", isNew: true, collection: "Winter Edit", daysAgo: 6, desc: "A sleek over-the-knee boot in stretch suede on a walkable block heel.", details: ["Stretch suede", "70 mm block heel", "Half-length inside zip"] },
  { code: "MS-BT-506", name: "Onyx Zip Ankle Boot", sub: "shoes/boots", price: 12900, images: ["boot-black-zip-ankle"], colours: [BLACK], family: "black", halfSizes: true, collection: "Winter Edit", daysAgo: 36, desc: "A minimal black leather ankle boot with a twin-zip detail and a low stacked heel.", details: ["Calf leather", "Twin side zips", "35 mm heel"] },
  { code: "MS-BT-507", name: "Cognac Riding Boot", sub: "shoes/boots", price: 17500, sale: 13900, images: ["boot-cognac-riding"], colours: [TAN], family: "brown", collection: "Winter Edit", daysAgo: 105, desc: "A knee-high riding boot in burnished cognac leather with a tasselled pull.", details: ["Burnished leather", "Knee-high shaft", "Tassel detail", "Rubber sole"] },
  // Bridal & formal
  { code: "MS-BR-604", name: "Nikah Ivory Pointed Pump", sub: "shoes/bridal-formal", price: 16900, images: ["bridal-ivory-pump"], colours: [IVORY], family: "neutral", featured: true, halfSizes: true, collection: "Bridal Atelier", daysAgo: 13, desc: "A pared-back ivory pump with a softly glazed finish – pure elegance for the nikah.", details: ["Glazed leather", "95 mm stiletto", "Padded insole", "Presented in a keepsake box"] },
  { code: "MS-BR-605", name: "Rukhsati Shimmer Ballerina", sub: "shoes/bridal-formal", price: 13500, images: ["bridal-rose-shimmer-flat"], colours: [["Rose Gold", "#c79a83", "RGD"]], family: "metallic", isNew: true, collection: "Bridal Atelier", daysAgo: 3, desc: "A shimmering rose-gold ballerina with a slim ankle strap, for brides who want to dance all night.", details: ["Glitter fabric upper", "Ankle strap", "Cushioned flat sole"] },
  { code: "MS-BR-606", name: "Valima Silver Strappy Heel", sub: "shoes/bridal-formal", price: 22900, images: ["bridal-silver-strappy"], colours: [SILVER], family: "metallic", collection: "Bridal Atelier", daysAgo: 21, desc: "Fine silver straps on a needle heel – barely there and impossibly glamorous.", details: ["Metallic leather straps", "105 mm heel", "Buckle ankle strap"] },
  { code: "MS-BR-607", name: "Dholki Glitter Block Sandal", sub: "shoes/bridal-formal", price: 15900, images: ["bridal-gold-glitter-block"], colours: [GOLD], family: "metallic", collection: "Bridal Atelier", daysAgo: 41, desc: "A glittering gold sandal on a comfortable block heel – made for long nights of celebration.", details: ["Glitter upper", "70 mm block heel", "Padded footbed"] },
  // Totes
  { code: "MS-TB-714", name: "Everyday Canvas Tote", sub: "handbags/totes", price: 3900, images: ["bag-canvas-tote"], colours: [["Natural", "#e6dccb", "NAT"]], family: "neutral", materials: ["Cotton Canvas"], daysAgo: 49, desc: "A sturdy cotton canvas tote with long handles – for groceries, books and everything else.", details: ["Heavyweight cotton canvas", "Long shoulder handles", "Inside pocket"] },
  { code: "MS-TB-715", name: "Lagoon Leather Tote", sub: "handbags/totes", price: 15900, images: ["bag-teal-leather-tote"], colours: [["Lagoon Teal", "#2f6f86", "LGN"]], family: "blue", materials: ["Leather"], isNew: true, daysAgo: 8, desc: "A slouchy tote in deep lagoon leather with a sculpted wave panel.", details: ["Soft calf leather", "Magnetic closure", "Fits a 13\" laptop"] },
  { code: "MS-TB-716", name: "Cognac Zip-Top Tote", sub: "handbags/totes", price: 14200, images: ["bag-cognac-zip-tote"], colours: [TAN, BLACK], family: "brown", materials: ["Leather"], daysAgo: 57, desc: "A secure zip-top tote in pebbled cognac leather with gold-tone hardware.", details: ["Pebbled leather", "Full zip closure", "Two inside pockets"] },
  { code: "MS-TB-717", name: "Chambray Market Tote", sub: "handbags/totes", price: 4500, sale: 3200, images: ["bag-chambray-tote"], colours: [["Chambray", "#8ea3b5", "CHB"]], family: "blue", materials: ["Cotton"], daysAgo: 118, desc: "A light chambray tote that folds flat – the perfect spare bag.", details: ["Woven cotton chambray", "Folds flat", "Machine washable"] },
  { code: "MS-TB-718", name: "Ember Croc-Effect Tote", sub: "handbags/totes", price: 16800, images: ["bag-orange-croc-tote"], colours: [["Ember", "#d4562a", "EMB"]], family: "orange", materials: ["Croc-Embossed Leather"], featured: true, daysAgo: 17, desc: "A vivid ember tote in croc-embossed leather on sculpted gold handles.", details: ["Croc-embossed leather", "Gold-tone handles", "Detachable chain strap"] },
  // Clutches
  { code: "MS-CL-719", name: "Emerald Croc Box Clutch", sub: "handbags/clutches", price: 12500, images: ["bag-emerald-box-clutch"], colours: [["Emerald", "#2c6e5a", "EMR"]], family: "green", materials: ["Croc-Embossed Leather"], featured: true, daysAgo: 12, desc: "A structured box clutch in emerald croc-effect leather with a crystal clasp.", details: ["Croc-embossed leather", "Crystal clasp", "Hidden chain strap"] },
  { code: "MS-CL-720", name: "Pearl Quilted Clutch", sub: "handbags/clutches", price: 8900, images: ["bag-white-quilted-clutch"], colours: [WHITE], family: "white", materials: ["Leather"], collection: "Bridal Atelier", daysAgo: 23, desc: "A soft quilted clutch in pearl white with a slim silver chain.", details: ["Quilted leather", "Silver-tone chain", "Magnetic flap"] },
  { code: "MS-CL-721", name: "Orchid Pleated Pouch", sub: "handbags/clutches", price: 7600, images: ["bag-orchid-pleated-pouch"], colours: [["Orchid", "#a43bc4", "ORC"]], family: "purple", materials: ["Satin"], isNew: true, daysAgo: 2, desc: "A sculptural pleated pouch in orchid satin with ribbon wrist loops.", details: ["Pleated satin", "Ribbon handles", "Drawstring opening"] },
  { code: "MS-CL-722", name: "Ivory Pleated Pouch", sub: "handbags/clutches", price: 8400, images: ["bag-ivory-pleated-pouch"], colours: [IVORY], family: "neutral", materials: ["Leather"], daysAgo: 34, desc: "A pleated leather pouch with a rounded top handle – an evening bag with a soft silhouette.", details: ["Pleated leather", "Gold-tone top handle", "Magnetic closure"] },
  // Shoulder bags
  { code: "MS-SH-723", name: "Onyx Slouch Hobo", sub: "handbags/shoulder-bags", price: 13900, images: ["bag-black-hobo"], colours: [BLACK], family: "black", materials: ["Leather"], daysAgo: 19, desc: "A relaxed hobo in grained black leather with a front zip pocket and an adjustable strap.", details: ["Grained leather", "Front zip pocket", "Adjustable strap"] },
  { code: "MS-SH-724", name: "Noir Pleated Shoulder Bag", sub: "handbags/shoulder-bags", price: 11800, images: ["bag-black-pleated-shoulder"], colours: [BLACK, IVORY], family: "black", materials: ["Leather"], isNew: true, daysAgo: 7, desc: "Our pleated silhouette in black leather, sized up to carry the day's essentials.", details: ["Pleated leather", "Curved shoulder handle", "Magnetic closure"] },
  { code: "MS-SH-725", name: "Ember Croc Top-Handle", sub: "handbags/shoulder-bags", price: 13200, images: ["bag-ember-croc-top-handle"], colours: [["Ember", "#d4562a", "EMB"]], family: "orange", materials: ["Croc-Embossed Leather"], daysAgo: 62, desc: "A compact top-handle in glossy croc-effect leather with a gold chain to wear on the shoulder.", details: ["Croc-embossed leather", "Gold-tone handle and chain", "Turn-lock flap"] },
  // Crossbody bags
  { code: "MS-CB-726", name: "Midnight Camera Crossbody", sub: "handbags/crossbody-bags", price: 7900, images: ["bag-black-camera-crossbody"], colours: [BLACK], family: "black", materials: ["Leather", "Vegan Leather"], daysAgo: 29, desc: "A neat camera-style crossbody with a gold zip and a slim strap.", details: ["Leather", "Gold-tone zip", "Adjustable strap"] },
  { code: "MS-CB-727", name: "Tobacco Utility Crossbody", sub: "handbags/crossbody-bags", price: 9800, images: ["bag-tan-utility-crossbody"], colours: [TAN], family: "brown", materials: ["Leather"], daysAgo: 46, desc: "A utility crossbody in tobacco leather with twin front pockets.", details: ["Vegetable-tanned leather", "Two front pockets", "Zip main compartment"] },
  { code: "MS-CB-728", name: "Heritage Satchel Crossbody", sub: "handbags/crossbody-bags", price: 12400, sale: 9500, images: ["bag-taupe-satchel-crossbody"], colours: [["Taupe", "#8a7266", "TAU"]], family: "brown", materials: ["Leather"], daysAgo: 102, desc: "A vintage-inspired satchel with a brass push-lock and a detachable crossbody strap.", details: ["Distressed leather", "Brass push-lock", "Top handle and strap"] },
  { code: "MS-CB-729", name: "Chalk Leather Crossbody", sub: "handbags/crossbody-bags", price: 8600, images: ["bag-white-crossbody"], colours: [["Chalk", "#efece6", "CHK"]], family: "white", materials: ["Leather"], isNew: true, daysAgo: 10, desc: "A soft, slouchy crossbody in chalk-white leather – the easy summer bag.", details: ["Smooth leather", "Zip closure", "Adjustable strap"] },
  // Backpacks
  { code: "MS-BP-730", name: "Plum Leather City Backpack", sub: "handbags/backpacks", price: 14900, images: ["bag-plum-leather-backpack"], colours: [["Plum", "#5e2433", "PLM"], BLACK], family: "red", materials: ["Leather"], daysAgo: 33, desc: "A roomy city backpack in soft plum leather with a padded laptop sleeve.", details: ["Soft leather", "Padded 15\" laptop sleeve", "Front zip pocket"] },
  { code: "MS-BP-731", name: "Forest Canvas Rucksack", sub: "handbags/backpacks", price: 10500, images: ["bag-forest-canvas-backpack"], colours: [["Forest", "#3b4a3a", "FOR"]], family: "green", materials: ["Waxed Canvas"], daysAgo: 71, desc: "A waxed-canvas rucksack trimmed in brown leather, with twin buckle straps.", details: ["Waxed canvas", "Leather trims", "Buckle closures"] },
  { code: "MS-BP-732", name: "Cloud Buckle Backpack", sub: "handbags/backpacks", price: 9200, images: ["bag-white-buckle-backpack"], colours: [["Cloud", "#e9e8e4", "CLD"]], family: "white", materials: ["Vegan Leather"], isNew: true, daysAgo: 11, desc: "A clean-lined backpack in cloud-white vegan leather with twin buckle straps.", details: ["Vegan leather", "Twin buckle straps", "Laptop sleeve"] },
  // Wallets
  { code: "MS-WL-819", name: "Chestnut Snap Wallet", sub: "accessories/wallets", price: 3400, images: ["acc-wallet-chestnut-snap"], colours: [["Chestnut", "#6b3f25", "CHS"]], family: "brown", daysAgo: 39, desc: "A compact snap wallet in chestnut leather that slips into any bag.", details: ["Leather", "Press-stud closure", "4 card slots"] },
  { code: "MS-WL-820", name: "Blush Coin Pouch", sub: "accessories/wallets", price: 1900, images: ["acc-wallet-blush-pouch"], colours: [["Blush", "#e8c9c0", "BLS"]], family: "pink", isNew: true, daysAgo: 5, desc: "A rounded leather pouch for coins, notes and keys.", details: ["Leather", "Press-stud closure"] },
  { code: "MS-WL-821", name: "Slim Card Sleeve", sub: "accessories/wallets", price: 2400, images: ["acc-wallet-card-sleeve"], colours: [BLACK], family: "black", daysAgo: 58, desc: "A slim pebbled-leather card sleeve with a quick-access front pocket.", details: ["Pebbled leather", "3 card pockets"] },
  // Belts
  { code: "MS-BL-822", name: "Croc-Embossed Belt", sub: "accessories/belts", price: 3600, images: ["acc-belt-croc-tan"], colours: [TAN], family: "brown", daysAgo: 24, desc: "A croc-embossed leather belt with a brushed silver buckle.", details: ["Croc-embossed leather", "Sizes S, M, L"] },
  { code: "MS-BL-823", name: "Navy Stitched Belt", sub: "accessories/belts", price: 3000, images: ["acc-belt-navy-stitched"], colours: [["Navy", "#1f2a44", "NVY"]], family: "blue", daysAgo: 67, desc: "A navy leather belt with tonal edge stitching.", details: ["Leather", "Edge stitching", "Sizes S, M, L"] },
  { code: "MS-BL-824", name: "Reversible Two-Tone Belt", sub: "accessories/belts", price: 3900, images: ["acc-belt-two-tone"], colours: [["Tan / Black", "#9a5b33", "TBK"]], family: "brown", isNew: true, daysAgo: 9, desc: "Two belts in one: tan on one side, black on the other, with a swivel buckle.", details: ["Leather", "Swivel buckle", "Sizes S, M, L"] },
  // Sunglasses
  { code: "MS-SG-825", name: "Noir Square Sunglasses", sub: "accessories/sunglasses", price: 4800, images: ["acc-sunglasses-square"], colours: [BLACK], family: "black", daysAgo: 43, desc: "Bold square frames with smoke lenses.", details: ["Metal and acetate frame", "UV400 protection", "Case included"] },
  { code: "MS-SG-826", name: "Gilt Aviator Sunglasses", sub: "accessories/sunglasses", price: 5200, images: ["acc-sunglasses-aviator"], colours: [GOLD], family: "metallic", featured: true, daysAgo: 16, desc: "A classic aviator in fine gold-tone metal with gradient lenses.", details: ["Metal frame", "Gradient lenses", "UV400 protection"] },
  { code: "MS-SG-827", name: "Amber Oversized Sunglasses", sub: "accessories/sunglasses", price: 4600, images: ["acc-sunglasses-amber"], colours: [["Amber", "#b8742a", "AMB"]], family: "orange", isNew: true, collection: "Riviera Summer", daysAgo: 4, desc: "Oversized amber frames with warm-tinted lenses – pure Riviera.", details: ["Acetate frame", "UV400 protection"] },
  { code: "MS-SG-828", name: "Havana Round Sunglasses", sub: "accessories/sunglasses", price: 4400, sale: 3300, images: ["acc-sunglasses-havana-round"], colours: [["Havana", "#5b3a22", "HAV"]], family: "brown", daysAgo: 92, desc: "Round havana frames with dark lenses and keyhole bridge.", details: ["Acetate frame", "UV400 protection"] },
  // Scarves
  { code: "MS-SC-829", name: "Olive Pashmina Stole", sub: "accessories/scarves", price: 6500, images: ["acc-scarf-olive-stole"], colours: [["Olive", "#6f7a3d", "OLV"]], family: "green", collection: "Winter Edit", daysAgo: 18, desc: "A feather-soft pashmina stole in olive, finished with a fringed edge.", details: ["Pashmina wool", "200 × 70 cm", "Fringed edges"] },
  { code: "MS-SC-830", name: "Rosewood Lace Shawl", sub: "accessories/scarves", price: 4200, images: ["acc-scarf-lace-shawl"], colours: [["Rosewood", "#a8323f", "RSW"]], family: "red", daysAgo: 52, desc: "A hand-knitted lace shawl in rosewood, with a scalloped border.", details: ["Fine merino", "Hand-knitted lace", "180 × 60 cm"] },
  { code: "MS-SC-831", name: "Paisley Lawn Scarf", sub: "accessories/scarves", price: 2200, images: ["acc-scarf-paisley"], colours: [["Multi Paisley", "#3f3d7a", "PSL"]], family: "multi", isNew: true, collection: "Riviera Summer", daysAgo: 7, desc: "A light lawn scarf in a bold paisley print – summer's easiest accessory.", details: ["Cotton lawn", "180 × 70 cm"] },
  { code: "MS-SC-832", name: "Chunky Knit Muffler", sub: "accessories/scarves", price: 3200, sale: 2400, images: ["acc-scarf-knit-muffler"], colours: [["Lime", "#a9b83a", "LIM"], ["Slate", "#6b6e70", "SLT"]], family: "green", collection: "Winter Edit", daysAgo: 84, desc: "A cosy chunky-knit muffler with tasselled ends.", details: ["Wool blend", "Tasselled ends", "190 × 30 cm"] },
  // Jewellery
  { code: "MS-JW-833", name: "Rose Gold Filigree Bangle", sub: "accessories/jewellery", price: 3800, images: ["acc-bangle-rose-gold"], colours: [["Rose Gold", "#c79a83", "RGD"]], family: "metallic", daysAgo: 26, desc: "A fine filigree bangle set with sparkling stones in rose-gold tone.", details: ["Rose-gold-plated brass", "Cubic zirconia", "Fits most wrists"] },
  { code: "MS-JW-834", name: "Kundan Ruby Bangle Set", sub: "accessories/jewellery", price: 6900, images: ["acc-bangle-kundan"], colours: [GOLD], family: "metallic", featured: true, collection: "Bridal Atelier", daysAgo: 15, desc: "A pair of kundan bangles set with ruby-red stones – a bridal heirloom in the making.", details: ["Gold-plated brass", "Kundan and glass stones", "Set of two"] },
  { code: "MS-JW-835", name: "Rani Haar Necklace Set", sub: "accessories/jewellery", price: 12500, images: ["acc-necklace-set"], colours: [GOLD], family: "metallic", pierced: true, collection: "Bridal Atelier", isNew: true, daysAgo: 6, desc: "A statement necklace with matching jhumka earrings, worked in antique gold. Pierced jewellery is non-returnable for hygiene reasons.", details: ["Gold-plated brass", "Necklace and earrings", "For pierced ears", "Non-returnable (hygiene)"] },
  { code: "MS-JW-836", name: "Pearl Bracelet & Stud Set", sub: "accessories/jewellery", price: 4500, images: ["acc-pearl-bracelet-set"], colours: [["Pearl", "#f2ede3", "PRL"]], family: "neutral", pierced: true, daysAgo: 38, desc: "A freshwater pearl bracelet with matching studs. Pierced jewellery is non-returnable for hygiene reasons.", details: ["Freshwater pearls", "Bracelet and stud earrings", "For pierced ears", "Non-returnable (hygiene)"] },
  // Shoe care
  { code: "MS-CR-837", name: "Shoe Care Essentials Tray", sub: "accessories/shoe-care", price: 4800, images: ["care-essentials-tray"], colours: [["Natural", "#b89b6a", "NAT"]], family: "neutral", isNew: true, daysAgo: 12, desc: "A wooden tray set with balm, wax and three brushes – everything for a weekly ritual.", details: ["Leather balm", "Polishing wax", "Three brushes", "Wooden tray"] },
  { code: "MS-CR-838", name: "Mirror-Shine Polish Wax", sub: "accessories/shoe-care", price: 1200, images: ["care-polish-wax"], colours: [["Neutral", "#d9cfbf", "NEU"], BLACK, TAN], family: "neutral", daysAgo: 54, desc: "A hard wax polish for a deep, mirror-like shine on fine leather.", details: ["Beeswax and carnauba", "50 ml tin"] },
  { code: "MS-CR-839", name: "Travel Shoe Care Roll", sub: "accessories/shoe-care", price: 2800, images: ["care-travel-roll"], colours: [["Natural", "#b89b6a", "NAT"]], family: "neutral", daysAgo: 77, desc: "A canvas roll packed with mini brushes, cloth and balm for shoes on the go.", details: ["Canvas roll", "Two mini brushes", "Cloth and balm"] },
];

const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/**
 * Insert products with their images, variants and opening stock. Records every
 * new variant's id in `variantBySku`. Call inside a transaction.
 */
export async function insertProducts(products: CatalogueProduct[], catIds: Record<string, number>, rand: () => number, variantBySku: Record<string, number> = {}) {
  const insertProduct = db().prepare(
    `INSERT INTO products (code, slug, name, category_id, subcategory_id, description, details, colour_family, price_pkr_minor, sale_price_pkr_minor,
                           status, size_type, is_new_arrival, is_featured, collection, is_pierced_jewellery, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertImage = db().prepare("INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)");
  const insertVariant = db().prepare("INSERT INTO product_variants (product_id, sku, colour, colour_hex, size_label, uk_size, material) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const insertInventory = db().prepare("INSERT INTO inventory (variant_id, stock_on_hand, stock_reserved, updated_at) VALUES (?, 0, 0, ?)");
  const seedActor = { type: "SYSTEM" as const, id: null, label: "Initial stock count (seed)" };

  for (const p of products) {
    const [top] = p.sub.split("/");
    if (!catIds[top] || !catIds[p.sub]) throw new Error(`Unknown category ${p.sub} for ${p.code}`);
    const created = new Date(Date.now() - p.daysAgo * 86_400_000).toISOString();
    const sizeType = top === "shoes" ? "SHOE" : p.sub === "accessories/belts" ? "BELT" : "NONE";
    const id = Number(
      (await insertProduct.run(p.code, slugify(p.name), p.name, catIds[top], catIds[p.sub], p.desc, p.details.join("\n"), p.family, p.price * 100, p.sale ? p.sale * 100 : null,
        sizeType, p.isNew ? 1 : 0, p.featured ? 1 : 0, p.collection ?? null, p.pierced ? 1 : 0, created, created)).lastInsertRowid,
    );
    for (const [i, img] of p.images.entries()) await insertImage.run(id, `/images/catalogue/${img}.jpg`, `${p.name} – ${p.colours[0][0]}`, i);
    for (const [colour, hex, cc] of p.colours) {
      const sizes: (string | null)[] =
        sizeType === "SHOE"
          ? (p.halfSizes ? [3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8] : [3, 4, 5, 6, 7, 8]).map(String)
          : sizeType === "BELT"
            ? ["S", "M", "L"]
            : [null];
      for (const material of p.materials ?? [null]) {
        for (const size of sizes) {
          const uk = sizeType === "SHOE" ? Number(size) : null;
          const sizeLabel = sizeType === "SHOE" ? `UK ${size}` : size;
          const matCode = material ? `-${material.replace(/[^A-Z]/g, "").slice(0, 3) || "MAT"}` : "";
          const sku = `${p.code}-${cc}${matCode}${size ? `-${String(size).replace(".", "H")}` : ""}`;
          const vid = Number((await insertVariant.run(id, sku, colour, hex, sizeLabel, uk, material)).lastInsertRowid);
          variantBySku[sku] = vid;
          // Stock profile: popular middle sizes deeper; a few sold out or low to demonstrate A12 messages.
          let qty = Math.floor(rand() * 12) + 3;
          if (uk && (uk <= 3.5 || uk >= 7.5)) qty = Math.floor(rand() * 5);
          if (rand() < 0.08) qty = 0;
          if (rand() < 0.1) qty = 1 + Math.floor(rand() * 4);
          await insertInventory.run(vid, nowIso());
          if (qty > 0) await applyMovement({ variantId: vid, type: "INITIAL_STOCK", onHandChange: qty, reservedChange: 0, reason: "Opening stock count", actor: seedActor });
        }
      }
    }
  }
  return variantBySku;
}

/** Deterministic pseudo-random numbers so every run produces the same stock. */
export function seededRandom(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}
