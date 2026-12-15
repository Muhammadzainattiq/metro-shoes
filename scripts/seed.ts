/**
 * Seed the Metro Shoes database with a realistic catalogue, staff, customers,
 * promo codes and a history of orders that exercise every workflow.
 *
 *   npm run db:reset   – delete storage/metro-shoes.db and seed from scratch
 *   npm run db:seed    – seed an empty database
 */
import fs from "node:fs";
import path from "node:path";

const storage = process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage");
if (process.argv.includes("--reset")) {
  for (const f of ["metro-shoes.db", "metro-shoes.db-wal", "metro-shoes.db-shm"]) fs.rmSync(path.join(storage, f), { force: true });
  fs.rmSync(path.join(storage, "outbox"), { recursive: true, force: true });
}

async function main() {
  const { db, nowIso, tx } = await import("@/lib/db");
  const { seedDefaultSettings, getSettings } = await import("@/lib/settings");
  const { hashPasswordSync } = await import("@/lib/auth/password");
  const { applyMovement } = await import("@/lib/services/inventory");
  const { fetchLiveRate, getActiveRate, createLock } = await import("@/lib/services/exchange");
  const { addToCart } = await import("@/lib/services/cart");
  const { placeOrder } = await import("@/lib/services/checkout");
  const orders = await import("@/lib/services/orders");
  const returns = await import("@/lib/services/returns");

  const existing = (db().prepare("SELECT COUNT(*) n FROM products").get() as { n: number }).n;
  if (existing > 0) {
    console.log("Database already seeded – run `npm run db:reset` to start again.");
    return;
  }
  seedDefaultSettings();

  // Deterministic pseudo-random numbers so every seed is identical.
  let seed = 20261215;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

  // ---------------------------------------------------------------- size guide
  const sg = db().prepare("INSERT INTO size_guide (uk_size, eu_size, sort_order) VALUES (?, ?, ?)");
  for (let uk = 3; uk <= 8; uk += 0.5) sg.run(uk, uk + 33, uk * 10);

  // ---------------------------------------------------------------- categories
  const cat = db().prepare("INSERT INTO categories (parent_id, slug, name, description, image, sort_order) VALUES (?, ?, ?, ?, ?, ?)");
  const catIds: Record<string, number> = {};
  const tree: [string, string, string, string, [string, string][]][] = [
    ["shoes", "Shoes", "Heels, flats, sandals, sneakers, boots and bridal footwear, crafted for every occasion.", "/images/catalogue/ed-hero-chair.jpg", [
      ["heels", "Heels"], ["flats", "Flats"], ["sandals", "Sandals"], ["sneakers", "Sneakers"], ["boots", "Boots"], ["bridal-formal", "Bridal & Formal"]]],
    ["handbags", "Handbags", "Totes, clutches, shoulder bags, crossbody bags and backpacks to complete the look.", "/images/catalogue/ed-bag-carry.jpg", [
      ["totes", "Totes"], ["clutches", "Clutches"], ["shoulder-bags", "Shoulder Bags"], ["crossbody-bags", "Crossbody Bags"], ["backpacks", "Backpacks"]]],
    ["accessories", "Accessories", "Wallets, belts, sunglasses, scarves, jewellery and shoe care.", "/images/catalogue/ed-flatlay.jpg", [
      ["wallets", "Wallets"], ["belts", "Belts"], ["sunglasses", "Sunglasses"], ["scarves", "Scarves"], ["jewellery", "Jewellery"], ["shoe-care", "Shoe Care"]]],
  ];
  tree.forEach(([slug, name, desc, img, subs], i) => {
    catIds[slug] = Number(cat.run(null, slug, name, desc, img, i).lastInsertRowid);
    subs.forEach(([s, n], j) => (catIds[`${slug}/${s}`] = Number(cat.run(catIds[slug], s, n, null, null, j).lastInsertRowid)));
  });

  // ---------------------------------------------------------------- products
  type Colour = [name: string, hex: string, code: string];
  interface P {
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
  const BLACK: Colour = ["Black", "#1b1714", "BLK"];
  const IVORY: Colour = ["Ivory", "#efe6d6", "IVR"];
  const NUDE: Colour = ["Nude", "#d8b79c", "NUD"];
  const TAN: Colour = ["Cognac", "#9a5b33", "COG"];
  const GOLD: Colour = ["Gold", "#c3a165", "GLD"];
  const SILVER: Colour = ["Silver", "#c9c9c9", "SLV"];
  const WHITE: Colour = ["White", "#f7f5f1", "WHT"];

  const P: P[] = [
    // Heels
    { code: "MS-HL-101", name: "Seraphine Pointed Court", sub: "shoes/heels", price: 12500, images: ["heel-ivory-pump"], colours: [IVORY, BLACK], family: "neutral", isNew: true, featured: true, daysAgo: 4, desc: "A refined pointed court with a slender 95 mm heel, cut from supple nappa leather and finished with a cushioned leather footbed for all-day poise.", details: ["Nappa leather upper and lining", "95 mm stiletto heel", "Cushioned leather insole", "Made in Faisalabad"] },
    { code: "MS-HL-102", name: "Aurelia Floral Stiletto", sub: "shoes/heels", price: 14900, images: ["heel-floral-pump"], colours: [["Azure Floral", "#3c6aa8", "AZF"]], family: "blue", isNew: true, daysAgo: 9, desc: "Hand-finished printed satin in a painterly floral of azure and blush, set on a sculpted 100 mm stiletto.", details: ["Printed satin upper", "Leather lining", "100 mm heel", "Almond toe"] },
    { code: "MS-HL-103", name: "Noor Block Heel", sub: "shoes/heels", price: 8500, images: ["heel-navy-court"], colours: [["Midnight Navy", "#1f2a44", "NVY"], BLACK], family: "blue", featured: true, halfSizes: true, daysAgo: 40, desc: "Our signature women's block heel: a comfortable 60 mm heel, softly pointed toe and a padded insole made for long days.", details: ["Suede upper", "60 mm block heel", "Padded insole", "Available in half sizes"] },
    { code: "MS-HL-104", name: "Valentina Patent Stiletto", sub: "shoes/heels", price: 11200, sale: 8900, images: ["heel-fuchsia-stiletto"], colours: [["Fuchsia", "#c21e78", "FUC"]], family: "pink", daysAgo: 70, desc: "High-shine patent leather in a confident fuchsia, balanced on a needle-fine heel.", details: ["Patent leather", "105 mm heel", "Leather sole"] },
    { code: "MS-HL-105", name: "Celeste Sculpted Pump", sub: "shoes/heels", price: 13500, images: ["heel-white-pointed"], colours: [WHITE, NUDE], family: "neutral", daysAgo: 25, desc: "Minimal lines and a sculpted heel – the white pump every wardrobe returns to.", details: ["Calf leather", "90 mm sculpted heel", "Pointed toe"] },
    { code: "MS-HL-106", name: "Rosso Evening Stiletto", sub: "shoes/heels", price: 12900, images: ["heel-red-stiletto"], colours: [["Rosso", "#a3161d", "RSO"]], family: "red", featured: true, daysAgo: 33, desc: "A statement red stiletto for evenings that deserve to be remembered.", details: ["Suede upper", "100 mm heel", "Leather lining"] },
    { code: "MS-HL-107", name: "Noir Ankle-Strap Heel", sub: "shoes/heels", price: 10900, images: ["heel-black-ankle-strap"], colours: [BLACK], family: "black", halfSizes: true, daysAgo: 55, desc: "A barely-there ankle strap and a slim heel for effortless evening polish.", details: ["Leather upper", "Adjustable ankle strap", "85 mm heel"] },
    { code: "MS-HL-108", name: "Lyra Leather Pump", sub: "shoes/heels", price: 9800, images: ["heel-black-pump"], colours: [BLACK], family: "black", daysAgo: 90, desc: "The classic black pump in polished leather – sharp, timeless and endlessly versatile.", details: ["Polished leather", "95 mm heel", "Pointed toe"] },
    // Flats
    { code: "MS-FL-201", name: "Saffron Pointed Ballerina", sub: "shoes/flats", price: 6500, images: ["flat-yellow-pointed"], colours: [["Saffron", "#d9a521", "SAF"], BLACK], family: "yellow", isNew: true, daysAgo: 6, desc: "A pointed ballerina in soft saffron leather, with a flexible sole that moves with you.", details: ["Soft leather", "Flexible rubber sole", "Pointed toe"] },
    { code: "MS-FL-202", name: "Mehr Embellished Mule", sub: "shoes/flats", price: 7900, sale: 5900, images: ["flat-embellished-mule"], colours: [BLACK], family: "black", daysAgo: 120, desc: "A slip-on mule crowned with a crystal-studded satin bloom and a delicate fringe.", details: ["Satin and leather", "Hand-set crystal embellishment", "10 mm heel"] },
    // Sandals
    { code: "MS-SD-301", name: "Zarina Beaded Flat Sandal", sub: "shoes/sandals", price: 5900, images: ["sandal-beaded-flat"], colours: [["Rose Gold", "#c79a83", "RGD"]], family: "pink", collection: "Riviera Summer", daysAgo: 20, desc: "Hand-beaded straps in rose gold tones on a cushioned flat – made for warm evenings.", details: ["Hand-beaded straps", "Cushioned footbed", "Leather sole"] },
    { code: "MS-SD-302", name: "Burgundy Cork Wedge", sub: "shoes/sandals", price: 8900, images: ["sandal-burgundy-wedge"], colours: [["Burgundy", "#6d1f2a", "BRG"]], family: "red", collection: "Riviera Summer", daysAgo: 48, desc: "A crossover wedge in burgundy leather on a light cork platform.", details: ["Leather straps", "70 mm cork wedge", "Adjustable buckle"] },
    { code: "MS-SD-303", name: "Onyx Double-Strap Slide", sub: "shoes/sandals", price: 4500, images: ["sandal-black-slide"], colours: [BLACK], family: "black", daysAgo: 100, desc: "A moulded double-strap slide in matte black – the easiest shoe you'll own.", details: ["Moulded footbed", "Two adjustable straps"] },
    { code: "MS-SD-304", name: "Lilac Sculpted Mule", sub: "shoes/sandals", price: 9500, sale: 7200, images: ["sandal-lilac-mule"], colours: [["Lilac", "#b7a7d4", "LLC"]], family: "purple", daysAgo: 85, desc: "A sculptural mule with a twisted heel, in soft lilac leather.", details: ["Leather upper", "Sculpted 50 mm heel"] },
    { code: "MS-SD-305", name: "Blush Strappy Sandal", sub: "shoes/sandals", price: 7800, images: ["sandal-blush-strappy"], colours: [["Blush", "#e8a7b7", "BLS"]], family: "pink", collection: "Riviera Summer", isNew: true, daysAgo: 3, desc: "Fine criss-cross straps in blush leather on a slim heel.", details: ["Leather straps", "60 mm heel", "Buckle fastening"] },
    { code: "MS-SD-306", name: "Ivory Block Sandal", sub: "shoes/sandals", price: 8200, images: ["sandal-white-block"], colours: [IVORY], family: "neutral", halfSizes: true, isNew: true, daysAgo: 8, desc: "A clean-lined ankle-strap sandal on a steady block heel.", details: ["Leather", "75 mm block heel", "Ankle strap"] },
    { code: "MS-SD-307", name: "Gilded Ankle-Strap Flat", sub: "shoes/sandals", price: 6900, images: ["sandal-gold-ankle-strap"], colours: [GOLD], family: "metallic", collection: "Riviera Summer", daysAgo: 30, desc: "Metallic leather in a soft gold, finished with a slender ankle strap.", details: ["Metallic leather", "Ankle strap", "Flat sole"] },
    { code: "MS-SD-308", name: "Fringe Leather Slide", sub: "shoes/sandals", price: 5200, images: ["sandal-fringe-slide"], colours: [NUDE], family: "neutral", daysAgo: 60, desc: "A relaxed slide with playful woven fringe detailing.", details: ["Leather and woven raffia", "Cushioned footbed"] },
    // Sneakers
    { code: "MS-SN-401", name: "Atelier Court Sneaker", sub: "shoes/sneakers", price: 9900, images: ["sneaker-white-classic"], colours: [WHITE], family: "white", featured: true, halfSizes: true, daysAgo: 15, desc: "A minimalist leather court sneaker with tonal stitching and a cushioned insole.", details: ["Full-grain leather", "Rubber cupsole", "Removable insole"] },
    { code: "MS-SN-402", name: "Cloud Lace-Up Sneaker", sub: "shoes/sneakers", price: 8900, images: ["sneaker-white-lace"], colours: [WHITE, ["Blush", "#e8a7b7", "BLS"]], family: "white", isNew: true, daysAgo: 2, desc: "A feather-light lace-up with a soft knit collar – made for the city.", details: ["Leather and knit", "Lightweight sole"] },
    { code: "MS-SN-403", name: "Prism Colour-Block Trainer", sub: "shoes/sneakers", price: 10500, sale: 7900, images: ["sneaker-colour-block"], colours: [["Multi", "#d07a4a", "MLT"]], family: "multi", daysAgo: 110, desc: "A colour-blocked trainer with a chunky sole and suede overlays.", details: ["Suede and mesh", "Chunky rubber sole"] },
    // Boots
    { code: "MS-BT-501", name: "Midnight Stiletto Ankle Boot", sub: "shoes/boots", price: 15000, images: ["boot-black-stiletto"], colours: [BLACK], family: "black", featured: true, collection: "Winter Edit", daysAgo: 12, desc: "A sleek pointed ankle boot on a stiletto heel, with an inside zip for an exact fit.", details: ["Leather upper", "95 mm heel", "Inside zip"] },
    { code: "MS-BT-502", name: "Nude Patent Ankle Boot", sub: "shoes/boots", price: 14500, images: ["boot-nude-ankle"], colours: [NUDE], family: "neutral", collection: "Winter Edit", isNew: true, daysAgo: 5, desc: "Glossy nude patent and a sculpted heel – the ankle boot as an evening statement.", details: ["Patent leather", "80 mm heel", "Side zip"] },
    { code: "MS-BT-503", name: "Cognac Chelsea Boot", sub: "shoes/boots", price: 13900, images: ["boot-tan-ankle"], colours: [TAN], family: "brown", collection: "Winter Edit", halfSizes: true, daysAgo: 22, desc: "A warm cognac leather boot on a low stacked heel.", details: ["Burnished leather", "40 mm stacked heel"] },
    { code: "MS-BT-504", name: "Heritage Lace-Up Boot", sub: "shoes/boots", price: 16500, images: ["boot-brown-lace"], colours: [["Chestnut", "#6b3f25", "CHS"]], family: "brown", collection: "Winter Edit", daysAgo: 75, desc: "A heritage lace-up boot in rich chestnut leather, built to soften with wear.", details: ["Full-grain leather", "Lace-up", "Commando sole"] },
    // Bridal & formal
    { code: "MS-BR-601", name: "Shehnai Crystal Bridal Pump", sub: "shoes/bridal-formal", price: 24500, images: ["bridal-glitter-pump"], colours: [SILVER, IVORY], family: "metallic", featured: true, collection: "Bridal Atelier", daysAgo: 18, desc: "A glittering bridal pump hand-finished with crystal mesh – made for the walk you'll always remember.", details: ["Crystal mesh upper", "100 mm heel", "Padded insole", "Presented in a keepsake box"] },
    { code: "MS-BR-602", name: "Mehndi Night Satin Heel", sub: "shoes/bridal-formal", price: 19900, images: ["bridal-satin-heel"], colours: [IVORY], family: "neutral", collection: "Bridal Atelier", isNew: true, daysAgo: 7, desc: "Ivory satin with a jewelled heel – elegant from mehndi to walima.", details: ["Silk satin", "Jewelled heel", "90 mm"] },
    { code: "MS-BR-603", name: "Baraat Crystal Sandal", sub: "shoes/bridal-formal", price: 21500, images: ["bridal-crystal-sandal"], colours: [SILVER], family: "metallic", collection: "Bridal Atelier", daysAgo: 28, desc: "An open-toe crystal sandal that catches every light.", details: ["Crystal-embellished straps", "100 mm heel"] },
    // Handbags
    { code: "MS-TB-701", name: "Mayfair Woven Leather Tote", sub: "handbags/totes", price: 12000, images: ["bag-woven-tote"], colours: [TAN], family: "brown", featured: true, materials: ["Leather"], daysAgo: 35, desc: "A generous tote in hand-woven leather with a gold chain detail – our signature leather tote.", details: ["Woven calf leather", "Gold-tone chain", "Fits a 13\" laptop"] },
    { code: "MS-TB-702", name: "Faisalabad Structured Tote", sub: "handbags/totes", price: 16500, images: ["bag-black-tote"], colours: [BLACK], family: "black", materials: ["Leather", "Vegan Leather"], isNew: true, daysAgo: 10, desc: "A structured everyday tote with a zip compartment and clean architectural lines.", details: ["Structured leather", "Zip pocket", "Detachable strap"] },
    { code: "MS-CL-703", name: "Rose Quartz Clutch", sub: "handbags/clutches", price: 9000, images: ["bag-pink-clutch"], colours: [["Rose Quartz", "#e3b2b8", "RSQ"]], family: "pink", featured: true, materials: ["Leather"], daysAgo: 16, desc: "A geometric envelope clutch with a slim chain to wear on the shoulder.", details: ["Leather", "Detachable chain", "Magnetic closure"] },
    { code: "MS-CL-704", name: "Pearl Top-Handle Clutch", sub: "handbags/clutches", price: 11500, images: ["bag-ivory-top-handle"], colours: [IVORY], family: "neutral", materials: ["Leather"], collection: "Bridal Atelier", daysAgo: 24, desc: "A polished top-handle in pearl ivory – the perfect companion to bridal footwear.", details: ["Glazed leather", "Top handle", "Gold-tone hardware"] },
    { code: "MS-SH-705", name: "Scarlet Frame Shoulder Bag", sub: "handbags/shoulder-bags", price: 14500, images: ["bag-red-shoulder"], colours: [["Scarlet", "#b3261e", "SCR"]], family: "red", materials: ["Leather"], daysAgo: 45, desc: "A structured frame bag in scarlet leather with a polished turn-lock.", details: ["Leather", "Turn-lock closure", "Adjustable strap"] },
    { code: "MS-SH-706", name: "Riviera Wicker Shoulder Bag", sub: "handbags/shoulder-bags", price: 10900, images: ["bag-wicker-shoulder"], colours: [["Tangerine", "#d9773b", "TNG"]], family: "orange", materials: ["Wicker & Leather"], collection: "Riviera Summer", daysAgo: 26, desc: "Hand-woven wicker framed in leather – a sunlit summer shoulder bag.", details: ["Wicker body", "Leather trims", "Top handle and strap"] },
    { code: "MS-SH-707", name: "Bagh Floral Shoulder Bag", sub: "handbags/shoulder-bags", price: 13200, sale: 9900, images: ["bag-floral-shoulder"], colours: [["Bagh Print", "#c98c7b", "BGH"]], family: "pink", materials: ["Printed Leather"], daysAgo: 130, desc: "A garden-inspired print on a structured shoulder bag.", details: ["Printed leather", "Twin handles"] },
    { code: "MS-SH-708", name: "Peacock Teal Satchel", sub: "handbags/shoulder-bags", price: 12800, images: ["bag-teal-shoulder"], colours: [["Peacock Teal", "#1f5f66", "TEA"]], family: "blue", materials: ["Leather"], daysAgo: 52, desc: "A jewel-toned satchel with a push-lock and roomy interior.", details: ["Saffiano leather", "Push-lock", "Shoulder strap"] },
    { code: "MS-CB-709", name: "Cognac Saddle Crossbody", sub: "handbags/crossbody-bags", price: 8900, images: ["bag-tan-crossbody"], colours: [TAN], family: "brown", materials: ["Leather"], daysAgo: 38, desc: "A compact saddle crossbody in smooth cognac leather.", details: ["Leather", "Adjustable strap", "Flap closure"] },
    { code: "MS-CB-710", name: "Dove Grey Crossbody", sub: "handbags/crossbody-bags", price: 9500, images: ["bag-grey-crossbody"], colours: [["Dove Grey", "#a7a39e", "DGY"]], family: "grey", materials: ["Leather", "Vegan Leather"], daysAgo: 64, desc: "Studded hardware and a soft grey finish on a versatile crossbody.", details: ["Leather", "Gold-tone studs"] },
    { code: "MS-CB-711", name: "Gilt Chain Crossbody", sub: "handbags/crossbody-bags", price: 10200, images: ["bag-metallic-crossbody"], colours: [["Pewter", "#8d8a86", "PWT"]], family: "metallic", materials: ["Metallic Leather"], isNew: true, daysAgo: 11, desc: "A metallic crossbody on a slim chain – evening-ready.", details: ["Metallic leather", "Chain strap"] },
    { code: "MS-BP-712", name: "Slate Buckle Backpack", sub: "handbags/backpacks", price: 11900, images: ["bag-grey-satchel-backpack"], colours: [["Slate", "#6b6e70", "SLT"]], family: "grey", materials: ["Leather"], daysAgo: 42, desc: "A satchel-style backpack with twin buckles and convertible straps.", details: ["Leather", "Convertible straps", "Laptop sleeve"] },
    { code: "MS-BP-713", name: "Powder Blue Mini Backpack", sub: "handbags/backpacks", price: 9900, images: ["bag-blue-backpack"], colours: [["Powder Blue", "#9fb6c8", "PBL"]], family: "blue", materials: ["Leather"], daysAgo: 58, desc: "A soft mini backpack in powder blue with a turn-lock flap.", details: ["Leather", "Turn-lock flap"] },
    // Accessories
    { code: "MS-WL-801", name: "Tan Bifold Wallet", sub: "accessories/wallets", price: 3900, images: ["acc-wallet-tan"], colours: [TAN], family: "brown", daysAgo: 66, desc: "A slim bifold in textured tan leather with eight card slots.", details: ["Leather", "8 card slots", "Note compartment"] },
    { code: "MS-WL-802", name: "Cocoa Card Wallet", sub: "accessories/wallets", price: 2900, images: ["acc-wallet-brown"], colours: [["Cocoa", "#5a3a2a", "COC"]], family: "brown", daysAgo: 80, desc: "A compact card wallet in cocoa leather.", details: ["Leather", "6 card slots"] },
    { code: "MS-WL-803", name: "Noir Zip Wallet", sub: "accessories/wallets", price: 3500, images: ["acc-wallet-black"], colours: [BLACK], family: "black", daysAgo: 95, desc: "A zip-around wallet in black leather.", details: ["Leather", "Zip closure", "Coin pocket"] },
    { code: "MS-BL-804", name: "Plaited Leather Belt", sub: "accessories/belts", price: 3200, images: ["acc-belt-woven"], colours: [TAN], family: "brown", daysAgo: 50, desc: "A plaited leather belt with a polished buckle.", details: ["Plaited leather", "Sizes S, M, L"] },
    { code: "MS-BL-805", name: "Classic Buckle Belt", sub: "accessories/belts", price: 2800, images: ["acc-belt-brown"], colours: [["Chestnut", "#6b3f25", "CHS"], BLACK], family: "brown", daysAgo: 88, desc: "A classic leather belt with a brushed buckle.", details: ["Leather", "Sizes S, M, L"] },
    { code: "MS-BL-806", name: "Skinny Waist Belt", sub: "accessories/belts", price: 2500, sale: 1800, images: ["acc-belt-worn"], colours: [TAN], family: "brown", daysAgo: 140, desc: "A skinny waist belt to define dresses and coats.", details: ["Leather", "Sizes S, M, L"] },
    { code: "MS-SG-807", name: "Riviera Cat-Eye Sunglasses", sub: "accessories/sunglasses", price: 4500, images: ["acc-sunglasses-black"], colours: [BLACK], family: "black", collection: "Riviera Summer", daysAgo: 19, desc: "Sharp cat-eye frames with UV400 lenses.", details: ["Acetate frame", "UV400 protection", "Case included"] },
    { code: "MS-SG-808", name: "Tortoiseshell Round Sunglasses", sub: "accessories/sunglasses", price: 4200, images: ["acc-sunglasses-tortoise"], colours: [["Tortoiseshell", "#7a4b28", "TRT"]], family: "brown", daysAgo: 72, desc: "Softly rounded tortoiseshell frames for every face.", details: ["Acetate frame", "UV400 protection"] },
    { code: "MS-SC-809", name: "Printed Silk Scarf", sub: "accessories/scarves", price: 2000, sale: 1200, images: ["acc-scarf-silk-print"], colours: [["Garden Print", "#a7322c", "GRD"]], family: "red", daysAgo: 115, desc: "A printed silk scarf to wear at the neck, in the hair or on a bag.", details: ["100% silk", "70 × 70 cm"] },
    { code: "MS-SC-810", name: "Heritage Silk Twill Scarf", sub: "accessories/scarves", price: 3800, images: ["acc-scarf-sculpture"], colours: [["Jade", "#3d6b5a", "JAD"]], family: "green", isNew: true, daysAgo: 1, desc: "A heavyweight silk twill scarf with an archival print.", details: ["Silk twill", "90 × 90 cm", "Hand-rolled edges"] },
    { code: "MS-SC-811", name: "Saffron Chiffon Scarf", sub: "accessories/scarves", price: 2600, images: ["acc-scarf-saffron"], colours: [["Saffron", "#d9a521", "SAF"]], family: "yellow", daysAgo: 47, desc: "A light, airy chiffon scarf in sunlit saffron.", details: ["Silk chiffon", "180 × 70 cm"] },
    { code: "MS-JW-812", name: "Gilded Hoop Earrings", sub: "accessories/jewellery", price: 2400, images: ["acc-earrings-hoop"], colours: [GOLD], family: "metallic", pierced: true, daysAgo: 36, desc: "Sculpted gold-tone hoops with a lightweight finish. Pierced jewellery is non-returnable for hygiene reasons.", details: ["Gold-plated brass", "For pierced ears", "Non-returnable (hygiene)"] },
    { code: "MS-JW-813", name: "Jhumka Statement Earrings", sub: "accessories/jewellery", price: 3600, images: ["acc-earring-worn"], colours: [GOLD], family: "metallic", pierced: true, isNew: true, daysAgo: 6, desc: "A modern jhumka with jewel-toned stones. Pierced jewellery is non-returnable for hygiene reasons.", details: ["Gold-plated brass with glass stones", "For pierced ears", "Non-returnable (hygiene)"] },
    { code: "MS-JW-814", name: "Pearl & Gold Layering Set", sub: "accessories/jewellery", price: 5500, images: ["acc-jewellery-gold"], colours: [GOLD], family: "metallic", daysAgo: 29, desc: "Three layering necklaces in pearl and gold tones.", details: ["Gold-plated brass", "Freshwater pearls", "3 necklaces"] },
    { code: "MS-JW-815", name: "Heirloom Earring Edit", sub: "accessories/jewellery", price: 4800, images: ["acc-earrings-box"], colours: [GOLD], family: "metallic", pierced: true, daysAgo: 53, desc: "A curated box of pearl and gold earrings. Pierced jewellery is non-returnable for hygiene reasons.", details: ["Six pairs", "For pierced ears", "Non-returnable (hygiene)"] },
    { code: "MS-CR-816", name: "Leather Care Atelier Kit", sub: "accessories/shoe-care", price: 3500, images: ["care-kit"], colours: [["Natural", "#b89b6a", "NAT"]], family: "neutral", daysAgo: 44, desc: "Everything to nourish and polish fine leather: cream, wax and horsehair brushes.", details: ["Conditioning cream", "Polishing wax", "Two brushes"] },
    { code: "MS-CR-817", name: "Sneaker Refresh Kit", sub: "accessories/shoe-care", price: 2200, images: ["care-white-shoe"], colours: [WHITE], family: "white", daysAgo: 61, desc: "A gentle cleanser and brush for white leather sneakers.", details: ["Foam cleanser", "Soft brush", "Microfibre cloth"] },
    { code: "MS-CR-818", name: "Horsehair Polishing Brush", sub: "accessories/shoe-care", price: 1500, images: ["care-brush"], colours: [["Natural", "#b89b6a", "NAT"]], family: "neutral", daysAgo: 99, desc: "A hand-finished horsehair brush for a mirror shine.", details: ["Horsehair", "Beech wood handle"] },
  ];

  const insertProduct = db().prepare(
    `INSERT INTO products (code, slug, name, category_id, subcategory_id, description, details, colour_family, price_pkr_minor, sale_price_pkr_minor,
                           status, size_type, is_new_arrival, is_featured, collection, is_pierced_jewellery, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertImage = db().prepare("INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)");
  const insertVariant = db().prepare("INSERT INTO product_variants (product_id, sku, colour, colour_hex, size_label, uk_size, material) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const seedActor = { type: "SYSTEM" as const, id: null, label: "Initial stock count (seed)" };
  const variantBySku: Record<string, number> = {};
  const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  tx(() => {
    for (const p of P) {
      const [top] = p.sub.split("/");
      const created = new Date(Date.now() - p.daysAgo * 86_400_000).toISOString();
      const sizeType = top === "shoes" ? "SHOE" : p.sub === "accessories/belts" ? "BELT" : "NONE";
      const id = Number(
        insertProduct.run(p.code, slugify(p.name), p.name, catIds[top], catIds[p.sub], p.desc, p.details.join("\n"), p.family, p.price * 100, p.sale ? p.sale * 100 : null,
          sizeType, p.isNew ? 1 : 0, p.featured ? 1 : 0, p.collection ?? null, p.pierced ? 1 : 0, created, created).lastInsertRowid,
      );
      p.images.forEach((img, i) => insertImage.run(id, `/images/catalogue/${img}.jpg`, `${p.name} – ${p.colours[0][0]}`, i));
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
            const vid = Number(insertVariant.run(id, sku, colour, hex, sizeLabel, uk, material).lastInsertRowid);
            variantBySku[sku] = vid;
            // Stock profile: popular middle sizes deeper; a few sold out or low to demonstrate A12 messages.
            let qty = Math.floor(rand() * 12) + 3;
            if (uk && (uk <= 3.5 || uk >= 7.5)) qty = Math.floor(rand() * 5);
            if (rand() < 0.08) qty = 0;
            if (rand() < 0.1) qty = 1 + Math.floor(rand() * 4);
            db().prepare("INSERT INTO inventory (variant_id, stock_on_hand, stock_reserved, updated_at) VALUES (?, 0, 0, ?)").run(vid, nowIso());
            if (qty > 0) applyMovement({ variantId: vid, type: "INITIAL_STOCK", onHandChange: qty, reservedChange: 0, reason: "Opening stock count", actor: seedActor });
          }
        }
      }
    }
    // Guarantee stock for the A16 worked-example products and make one product entirely sold out.
    for (const sku of Object.keys(variantBySku)) {
      if (/^MS-(HL-103|TB-701|SC-809|BT-501|CL-703|SN-401|SD-305|WL-801|HL-101|CB-709|SD-306|BT-503|SG-807|HL-106)-/.test(sku)) {
        const vid = variantBySku[sku];
        const have = (db().prepare("SELECT stock_on_hand FROM inventory WHERE variant_id = ?").get(vid) as { stock_on_hand: number }).stock_on_hand;
        if (have < 12) applyMovement({ variantId: vid, type: "SUPPLIER_DELIVERY", onHandChange: 12 - have, reservedChange: 0, reason: "Opening delivery – Spring order", actor: seedActor });
      }
      if (sku.startsWith("MS-CR-818-")) {
        const vid = variantBySku[sku];
        const have = (db().prepare("SELECT stock_on_hand FROM inventory WHERE variant_id = ?").get(vid) as { stock_on_hand: number }).stock_on_hand;
        if (have > 0) applyMovement({ variantId: vid, type: "MANUAL_ADJUSTMENT", onHandChange: -have, reservedChange: 0, reason: "Stock count: none on shelf (demonstrates sold-out listing)", actor: seedActor });
      }
    }
    // The "last unit" demo variant: exactly one available.
    const lastUnit = variantBySku["MS-BR-601-SLV-6"];
    const lu = (db().prepare("SELECT stock_on_hand FROM inventory WHERE variant_id = ?").get(lastUnit) as { stock_on_hand: number }).stock_on_hand;
    applyMovement({ variantId: lastUnit, type: "MANUAL_ADJUSTMENT", onHandChange: 1 - lu, reservedChange: 0, reason: "Stock count adjustment", actor: seedActor });
  });

  // ---------------------------------------------------------------- staff
  const staff = db().prepare("INSERT INTO staff (full_name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)");
  staff.run("Waleed Hussain", "admin@metroshoes.pk", hashPasswordSync("MetroAdmin2026"), "ADMIN", nowIso());
  staff.run("Bilal Ahmed", "orders@metroshoes.pk", hashPasswordSync("OrderDesk2026"), "ORDER_HANDLER", nowIso());
  staff.run("Usman Tariq", "warehouse@metroshoes.pk", hashPasswordSync("Warehouse2026"), "WAREHOUSE", nowIso());

  db().prepare("INSERT INTO suppliers (name, contact) VALUES (?, ?), (?, ?), (?, ?)").run(
    "Anarkali Leather Works, Faisalabad", "+92 42 3500 0000",
    "Karachi Footwear Manufacturing", "+92 21 3400 0000",
    "Silk Route Textiles", "+44 20 7946 0000",
  );

  // ---------------------------------------------------------------- promo codes
  const promo = db().prepare(
    "INSERT INTO promo_codes (code, description, discount_type, value, starts_at, ends_at, min_spend_pkr_minor, total_usage_limit, per_customer_limit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const day = 86_400_000;
  const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();
  promo.run("WELCOME10", "10% off your first full-price order", "PERCENT", 1000, iso(-60), iso(120), 500_000, null, 1, nowIso());
  promo.run("SAVE1500", "Rs 1,500 off full-price orders over Rs 10,000", "FIXED", 150_000, iso(-30), iso(60), 1_000_000, 500, 2, nowIso());
  promo.run("BRIDAL15", "15% off the Bridal Atelier", "PERCENT", 1500, iso(-10), iso(90), 2_000_000, 100, 1, nowIso());
  promo.run("SUMMER25", "Summer 2026 – expired", "PERCENT", 2500, iso(-200), iso(-100), null, null, null, nowIso());
  promo.run("NEWYEAR27", "New Year 2027 – not started yet", "PERCENT", 1200, iso(17), iso(45), null, null, null, nowIso());
  promo.run("FLASH50", "Flash code – limited to one use, already used", "PERCENT", 5000, iso(-5), iso(30), null, 1, 1, nowIso());

  // ---------------------------------------------------------------- customers
  const cust = db().prepare("INSERT INTO customers (full_name, email, mobile, password_hash, region, email_verified_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const pw = hashPasswordSync("Customer2026");
  const ayesha = Number(cust.run("Ayesha Khan", "ayesha@example.com", "+923001234567", pw, "PK", iso(-300), iso(-300)).lastInsertRowid);
  const sarah = Number(cust.run("Waleed Hussain Thompson", "sarah@example.co.uk", "+447700900123", pw, "UK", iso(-200), iso(-200)).lastInsertRowid);
  const fatima = Number(cust.run("Fatima Raza", "fatima@example.com", "+923211234567", pw, "PK", iso(-400), iso(-400)).lastInsertRowid);
  const mariam = Number(cust.run("Mariam Siddiqui", "mariam@example.com", "+923331234567", pw, "PK", iso(-90), iso(-90)).lastInsertRowid);
  cust.run("Zoya Unverified", "zoya@example.com", "+923451234567", pw, "PK", null, nowIso());
  const addr = db().prepare(
    "INSERT INTO addresses (customer_id, label, recipient_name, mobile, line1, line2, city, province, postcode, country, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const ayeshaAddr = Number(addr.run(ayesha, "Home", "Ayesha Khan", "+923001234567", "House 21, Street 4, F-7/2", null, "Islamabad", "Islamabad Capital Territory", null, "PK", 1, nowIso()).lastInsertRowid);
  addr.run(ayesha, "Office", "Ayesha Khan", "+923001234567", "Floor 3, Blue Area Tower", "Jinnah Avenue", "Islamabad", "Islamabad Capital Territory", null, "PK", 0, nowIso());
  const sarahAddr = Number(addr.run(sarah, "Home", "Waleed Hussain Thompson", "+447700900123", "14 Kensington Court", null, "London", null, "W8 5DL", "UK", 1, nowIso()).lastInsertRowid);
  const fatimaAddr = Number(addr.run(fatima, "Home", "Fatima Raza", "+923211234567", "45-C Gulberg III", null, "Faisalabad", "Punjab", null, "PK", 1, nowIso()).lastInsertRowid);
  const mariamAddr = Number(addr.run(mariam, "Home", "Mariam Siddiqui", "+923331234567", "Plot 12, Block 5, Clifton", null, "Karachi", "Sindh", null, "PK", 1, nowIso()).lastInsertRowid);

  // ---------------------------------------------------------------- exchange rate
  let rate = await fetchLiveRate();
  if (!rate) console.log("Live exchange rate unavailable – the clearly-labelled demonstration rate will be used.");
  const active = await getActiveRate();

  // ---------------------------------------------------------------- order history
  const admin = { type: "STAFF" as const, id: 1, label: "Waleed Hussain Malik (Administrator)" };
  const handler = { type: "STAFF" as const, id: 2, label: "Bilal Ahmed (Order Handler)" };
  const wh = { type: "STAFF" as const, id: 3, label: "Usman Tariq (Warehouse / Dispatch)" };
  const card = { number: "4242 4242 4242 4242", expiry: "12/29", cvc: "123", name: "Demo Customer" };
  const shoeSkus = Object.keys(variantBySku).filter((s) => /^MS-(HL|FL|SD|SN|BT|BR)-/.test(s));
  const bagSkus = Object.keys(variantBySku).filter((s) => /^MS-(TB|CL|SH|CB|BP)-/.test(s));
  const accSkus = Object.keys(variantBySku).filter((s) => /^MS-(WL|BL|SG|SC|JW|CR)-/.test(s) && !s.startsWith("MS-CR-818") && !/^MS-JW-(812|813|815)/.test(s));

  function shift(orderId: number, daysBack: number) {
    // move every timestamp of this order back in time so dashboards show history
    const ms = daysBack * day;
    const move = (table: string, col: string, where = "order_id") =>
      db().prepare(`UPDATE ${table} SET ${col} = strftime('%Y-%m-%dT%H:%M:%fZ', julianday(${col}) - ?) WHERE ${where} = ? AND ${col} IS NOT NULL`).run(ms / day, orderId);
    for (const c of ["placed_at", "confirmed_at", "status_changed_at", "confirmation_deadline", "payment_deadline", "delivered_at"]) move("orders", c, "id");
    move("order_status_history", "created_at");
    move("payments", "created_at");
    move("contact_attempts", "contacted_at");
    move("stock_movements", "created_at");
    move("notifications", "created_at");
    move("promo_redemptions", "created_at");
  }
  // Spread stage timings so "average time per stage" is realistic.
  function stagger(orderId: number) {
    const rows = db().prepare("SELECT id FROM order_status_history WHERE order_id = ? ORDER BY id").all(orderId) as { id: number }[];
    let hours = 0;
    for (const r of rows) {
      db().prepare("UPDATE order_status_history SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', julianday(created_at) + ?) WHERE id = ?").run(hours / 24, r.id);
      hours += 0.5 + rand() * 5.5;
    }
  }

  function buy(customerId: number, addressId: number, skus: string[], method: "CARD" | "COD" | "BANK_TRANSFER", promoCode?: string): number | null {
    for (const sku of skus) {
      try {
        addToCart({ customerId }, variantBySku[sku], 1);
      } catch {
        /* skip unavailable */
      }
    }
    const country = (db().prepare("SELECT country FROM addresses WHERE id = ?").get(addressId) as { country: string }).country;
    if (country === "UK" && active) createLock(customerId, active);
    const res = placeOrder({ customerId, actor: { type: "CUSTOMER", id: customerId, label: "customer" }, addressId, paymentMethod: method, card: method === "CARD" ? card : null, promoCode });
    if (!res.ok) {
      db().prepare("DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE customer_id = ?)").run(customerId);
      return null;
    }
    return orders.getOrderByNumber(res.orderNumber)!.id;
  }

  function progress(id: number, to: "CONFIRMED" | "PICKING" | "DISPATCHED" | "OUT" | "DELIVERED") {
    const o = orders.getOrderById(id)!;
    if (o.payment_method === "BANK_TRANSFER") orders.markBankTransferReceived(id, handler, "TRF-" + o.order_number.slice(-4));
    orders.recordContactAttempt({ orderId: id, staffId: 2, role: "ORDER_HANDLER", actor: handler, method: "PHONE", outcome: "CONFIRMED", notes: "Customer confirmed size and address" });
    if (to === "CONFIRMED") return;
    orders.startPicking(id, wh, "WAREHOUSE");
    for (const it of orders.orderItems(id)) orders.setItemPicked(id, it.id, true, "WAREHOUSE");
    if (to === "PICKING") return;
    orders.dispatchOrder(id, pick(["TCS Express", "Leopards Courier", "Royal Mail Tracked"]), `TRK${Math.floor(rand() * 9e8 + 1e8)}`, wh, "WAREHOUSE");
    if (to === "DISPATCHED") return;
    orders.markOutForDelivery(id, wh, "WAREHOUSE");
    if (to === "OUT") return;
    const fresh = orders.getOrderById(id)!;
    orders.markDelivered(id, wh, "WAREHOUSE", fresh.payment_method === "COD" ? fresh.order_total : null);
  }

  // Ayesha – Silver tier history (delivered orders worth > Rs 50,000 in the last 12 months)
  const histories: [number, number, string[], "CARD" | "COD" | "BANK_TRANSFER", number, Parameters<typeof progress>[1]][] = [
    [ayesha, ayeshaAddr, ["MS-BR-601-IVR-5", "MS-CL-704-IVR-L"], "CARD", 120, "DELIVERED"],
    [ayesha, ayeshaAddr, ["MS-BT-503-COG-5", "MS-TB-702-BLK-L"], "CARD", 60, "DELIVERED"],
    [fatima, fatimaAddr, ["MS-BR-602-IVR-6", "MS-BR-603-SLV-6", "MS-TB-702-BLK-VL"], "CARD", 200, "DELIVERED"],
    [fatima, fatimaAddr, ["MS-BT-504-CHS-6", "MS-SH-705-SCR-L", "MS-BR-601-SLV-5"], "BANK_TRANSFER", 150, "DELIVERED"],
    [fatima, fatimaAddr, ["MS-BR-602-IVR-5", "MS-BT-501-BLK-5", "MS-TB-701-COG-L"], "CARD", 90, "DELIVERED"],
    [fatima, fatimaAddr, ["MS-BT-502-NUD-6", "MS-SH-708-TEA-L"], "CARD", 45, "DELIVERED"],
  ];
  for (const [c, a, skus, m, days, stage] of histories) {
    const id = buy(c, a, skus, m);
    if (id) {
      progress(id, stage);
      stagger(id);
      shift(id, days);
    }
  }

  // Recent activity across the last fortnight for the dashboard.
  const customers: [number, number][] = [[mariam, mariamAddr], [fatima, fatimaAddr], [mariam, mariamAddr], [sarah, sarahAddr]];
  const stages: Parameters<typeof progress>[1][] = ["DELIVERED", "DELIVERED", "OUT", "DISPATCHED", "PICKING", "CONFIRMED", "DELIVERED"];
  for (let i = 0; i < 18; i++) {
    const [c, a] = customers[i % customers.length];
    const isUk = c === sarah;
    const skus = [pick(shoeSkus), ...(rand() < 0.5 ? [pick(bagSkus)] : []), ...(rand() < 0.4 ? [pick(accSkus)] : [])];
    const method = isUk ? "CARD" : pick(["CARD", "CARD", "COD", "BANK_TRANSFER"] as const);
    const id = buy(c, a, skus, method);
    if (!id) continue;
    if (i % 9 === 4) {
      orders.cancelOrder(id, handler, "Customer changed their mind during the confirmation call", "ORDER_HANDLER");
    } else {
      // keep Waleed Hussain in the Bronze tier (no completed UK orders) so A16 Example 2 can be reproduced
      progress(id, isUk ? "DISPATCHED" : stages[i % stages.length]);
    }
    stagger(id);
    shift(id, 2 + (i % 13) + rand() * 0.6);
  }

  // A completed return with refund, and a return awaiting receipt.
  const retOrder = buy(mariam, mariamAddr, ["MS-SN-401-WHT-5", "MS-SC-809-GRD"], "CARD");
  if (retOrder) {
    progress(retOrder, "DELIVERED");
    const items = orders.orderItems(retOrder);
    const rid = returns.requestReturn({ orderId: retOrder, customerId: mariam, actor: { type: "CUSTOMER", id: mariam, label: "Mariam Siddiqui (customer)" }, items: items.map((i) => ({ orderItemId: i.id, quantity: 1 })), reasonCode: "WRONG_SIZE", reasonText: "The sneakers are half a size too small.", salePreference: "STORE_CREDIT", confirmedCondition: true });
    const conds: Record<number, "RESELLABLE"> = {};
    for (const it of returns.returnItems(rid)) conds[it.id] = "RESELLABLE";
    returns.receiveReturn(rid, conds, wh, "WAREHOUSE", "Both items unworn in original box");
    returns.completeRefund(rid, handler, "ORDER_HANDLER");
    stagger(retOrder);
    shift(retOrder, 3);
  }
  const retOrder2 = buy(ayesha, ayeshaAddr, ["MS-SD-305-BLS-5", "MS-WL-801-COG"], "COD");
  if (retOrder2) {
    progress(retOrder2, "DELIVERED");
    const items = orders.orderItems(retOrder2);
    returns.requestReturn({ orderId: retOrder2, customerId: ayesha, actor: { type: "CUSTOMER", id: ayesha, label: "Ayesha Khan (customer)" }, items: [{ orderItemId: items[0].id, quantity: 1 }], reasonCode: "FAULTY", reasonText: "One strap came loose on the first wear.", confirmedCondition: true });
  }

  // Exhaust FLASH50 (total usage limit 1) so the "used up" message can be demonstrated.
  const flash = buy(fatima, fatimaAddr, ["MS-TB-701-COG-L"], "CARD", "FLASH50");
  if (flash) progress(flash, "CONFIRMED");

  // One order mid-way through picking & packing, for the warehouse demo.
  const picking = buy(mariam, mariamAddr, ["MS-HL-101-BLK-5", "MS-CB-709-COG-L"], "CARD");
  if (picking) {
    progress(picking, "CONFIRMED");
    orders.startPicking(picking, wh, "WAREHOUSE");
    orders.setItemPicked(picking, orders.orderItems(picking)[0].id, true, "WAREHOUSE");
    stagger(picking);
    shift(picking, 0.3);
  }

  // Fresh orders awaiting confirmation (one card, one COD, one bank transfer, one UK).
  buy(mariam, mariamAddr, ["MS-HL-101-IVR-5", "MS-CB-709-COG-L"], "CARD");
  buy(fatima, fatimaAddr, ["MS-SD-306-IVR-6"], "COD");
  buy(mariam, mariamAddr, ["MS-BT-503-COG-6", "MS-SG-807-BLK"], "BANK_TRANSFER");
  buy(sarah, sarahAddr, ["MS-HL-106-RSO-5", "MS-CL-703-RSQ-L"], "CARD");

  // Ayesha's bag is left with the A16 Example 1 items so it can be reproduced at checkout.
  db().prepare("DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE customer_id = ?)").run(ayesha);
  for (const sku of ["MS-HL-103-NVY-5", "MS-TB-701-COG-L", "MS-SC-809-GRD"]) addToCart({ customerId: ayesha }, variantBySku[sku], 1);
  // Waleed Hussain's bag holds the A16 Example 2 items.
  db().prepare("DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE customer_id = ?)").run(sarah);
  for (const sku of ["MS-BT-501-BLK-5", "MS-CL-703-RSQ-L"]) addToCart({ customerId: sarah }, variantBySku[sku], 1);

  // Renumber orders chronologically so MS-YYYYMMDD-NNNN matches each (back-dated) order date.
  const all = db().prepare("SELECT id, order_number, placed_at FROM orders ORDER BY placed_at, id").all() as { id: number; order_number: string; placed_at: string }[];
  const perDay = new Map<string, number>();
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" });
  tx(() => {
    for (const o of all) db().prepare("UPDATE orders SET order_number = ? WHERE id = ?").run(`MS-9${String(o.id).padStart(7, "0")}-9999`, o.id);
    db().prepare("DELETE FROM order_number_sequence").run();
    for (const o of all) {
      const parts = fmt.formatToParts(new Date(o.placed_at));
      const d = ["year", "month", "day"].map((t) => parts.find((x) => x.type === t)!.value).join("");
      const n = (perDay.get(d) ?? 0) + 1;
      perDay.set(d, n);
      const num = `MS-${d}-${String(n).padStart(4, "0")}`;
      db().prepare("UPDATE orders SET order_number = ? WHERE id = ?").run(num, o.id);
      db().prepare("UPDATE stock_movements SET order_number = ? WHERE order_id = ?").run(num, o.id);
      db().prepare("UPDATE notifications SET subject = replace(subject, ?, ?), body = replace(body, ?, ?) WHERE order_id = ?").run(o.order_number, num, o.order_number, num, o.id);
      db().prepare("UPDATE staff_alerts SET message = replace(message, ?, ?) WHERE order_id = ?").run(o.order_number, num, o.id);
      db().prepare("INSERT INTO order_number_sequence (order_date, last_value) VALUES (?, ?) ON CONFLICT(order_date) DO UPDATE SET last_value = excluded.last_value").run(d, n);
    }
  });

  db().prepare("UPDATE staff_alerts SET is_read = 1 WHERE created_at < ?").run(new Date(Date.now() - 3600_000).toISOString());
  const s = getSettings();
  console.log(`Seeded ${P.length} products, ${Object.keys(variantBySku).length} variants.`);
  console.log(`Exchange rate: ${rate ? `LIVE £1 = Rs ${(rate.rate4 / 10_000).toFixed(4)}` : `DEMONSTRATION £1 = Rs ${(s.demoRate4 / 10_000).toFixed(2)}`}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
