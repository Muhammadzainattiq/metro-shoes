import Link from "next/link";
import Image from "next/image";
import { categoryTree } from "@/lib/services/catalogue";
import { getCustomer } from "@/lib/auth/session";
import { cartCount } from "@/lib/services/cart";
import { wishlistIds } from "@/lib/services/wishlist";
import { getSettings } from "@/lib/settings";
import { getShopContext, readCartIdentity } from "@/lib/storefront";
import { setRegionAction } from "@/app/(shop)/actions";
import { IconBag, IconHeart, IconUser } from "@/components/icons";
import { MobileNav } from "./MobileNav";
import { SearchToggle } from "./SearchToggle";
import { RegionSelect } from "./RegionSelect";

const FEATURE: Record<string, { title: string; text: string; image: string; href: string }> = {
  shoes: { title: "The Bridal Atelier", text: "Satin, crystal and sculpted heels for the season of celebration.", image: "/images/catalogue/bridal-satin-heel.jpg", href: "/shoes/bridal-formal" },
  handbags: { title: "Structured Leather", text: "Top handles and totes cut to carry the everyday beautifully.", image: "/images/catalogue/ed-bag-carry.jpg", href: "/handbags" },
  accessories: { title: "Finishing Touches", text: "Silk scarves, fine belts and gold-tone jewellery.", image: "/images/catalogue/ed-flatlay.jpg", href: "/accessories" },
};

export async function Header() {
  const [tree, customer, ctx, identity] = await Promise.all([await categoryTree(), getCustomer(), getShopContext(), readCartIdentity()]);
  const count = await cartCount(identity);
  const wish = (await wishlistIds(customer?.id)).length;
  const s = await getSettings();

  const nav = [
    { label: "Home", href: "/" },
    { label: "New Arrivals", href: "/new-arrivals" },
    ...tree.map((c) => ({ label: c.name, href: `/${c.slug}`, slug: c.slug, children: c.children })),
    { label: "Sale", href: "/sale" },
  ];

  return (
    <header className="sticky top-0 z-40 no-print">
      <div className="bg-espresso text-ivory/90">
        <p className="container-lux py-2 text-center text-[0.68rem] uppercase tracking-[0.28em]">{s.announcement}</p>
      </div>
      <div className="border-b hairline bg-ivory/95 backdrop-blur supports-[backdrop-filter]:bg-ivory/85">
        <div className="container-lux grid grid-cols-[1fr_auto_1fr] items-center py-4 md:py-5">
          <div className="flex items-center gap-4">
            <MobileNav
              items={nav.map((n) => ({ label: n.label, href: n.href, children: "children" in n ? n.children?.map((c) => ({ label: c.name, href: `${n.href}/${c.slug}` })) : undefined }))}
              signedIn={!!customer}
            />
            <form action={setRegionAction} className="hidden md:block">
              <RegionSelect key={ctx.region} region={ctx.region} />
            </form>
            <span className="hidden text-[0.68rem] uppercase tracking-[0.2em] text-cocoa lg:inline">
              {ctx.currency === "GBP" ? "Prices in GBP · VAT included" : ctx.ukUnavailable ? "UK pricing unavailable" : "Prices in PKR · tax included"}
            </span>
          </div>
          <Link href="/" className="text-center" aria-label="Metro Shoes – home">
            <span className="block text-[1.55rem] uppercase leading-none tracking-[0.42em] md:text-[1.9rem]">Metro</span>
            <span className="mt-1 block text-[0.58rem] uppercase tracking-[0.62em] text-gold">Shoes · Est. Faisalabad</span>
          </Link>
          <nav aria-label="Account" className="flex items-center justify-end gap-4 md:gap-6">
            <SearchToggle />
            <Link href={customer ? "/account" : "/login"} className="hidden items-center gap-2 sm:flex" aria-label="My account">
              <IconUser />
              <span className="hidden text-[0.68rem] uppercase tracking-[0.2em] xl:inline">{customer ? customer.full_name.split(" ")[0] : "Sign in"}</span>
            </Link>
            <Link href="/wishlist" className="relative" aria-label={`Wishlist, ${wish} items`}>
              <IconHeart />
              {wish > 0 && <span className="absolute -right-2 -top-1.5 text-[0.62rem] text-gold">{wish}</span>}
            </Link>
            <Link href="/bag" className="relative flex items-center gap-2" aria-label={`Shopping bag, ${count} items`}>
              <IconBag />
              <span key={count} className="min-w-4 animate-bump text-[0.72rem]">{count}</span>
            </Link>
          </nav>
        </div>

        <nav aria-label="Main" className="relative hidden border-t hairline lg:block">
          <ul className="container-lux flex justify-center gap-10">
            {nav.map((item) => (
              <li key={item.href} className="group">
                <Link href={item.href} className={`link-u inline-block py-3.5 text-[0.72rem] uppercase tracking-[0.26em] ${item.label === "Sale" ? "text-rose" : ""}`}>
                  {item.label}
                </Link>
                {"children" in item && item.children && item.children.length > 0 && (
                  <div className="invisible absolute inset-x-0 top-full z-50 translate-y-1 border-b border-t hairline bg-ivory opacity-0 shadow-[0_30px_60px_-40px_rgba(43,30,23,0.35)] transition-all duration-300 ease-out group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
                    <div className="container-lux grid grid-cols-[1fr_1fr_1.4fr] gap-12 py-10">
                      <div>
                        <p className="eyebrow mb-5">{item.label}</p>
                        <ul className="space-y-3">
                          {item.children.map((c) => (
                            <li key={c.slug}>
                              <Link href={`${item.href}/${c.slug}`} className="link-u text-[1.05rem]">{c.name}</Link>
                            </li>
                          ))}
                          <li className="pt-2">
                            <Link href={item.href} className="text-[0.7rem] uppercase tracking-[0.24em] text-gold">View all {item.label}</Link>
                          </li>
                        </ul>
                      </div>
                      <div>
                        <p className="eyebrow mb-5">Discover</p>
                        <ul className="space-y-3 text-[1.05rem]">
                          <li><Link className="link-u" href={`${item.href}?sort=newest`}>New in</Link></li>
                          <li><Link className="link-u" href={`${item.href}?sort=best-selling`}>Best sellers</Link></li>
                          <li><Link className="link-u" href={`/sale?category=${item.slug}`}>On sale</Link></li>
                          {item.slug === "shoes" && <li><Link className="link-u" href="/size-guide">Size guide</Link></li>}
                        </ul>
                      </div>
                      {item.slug && FEATURE[item.slug] && (
                        <Link href={FEATURE[item.slug].href} className="group/f grid grid-cols-[1fr_1.1fr] items-end gap-6">
                          <div className="img-zoom relative aspect-[4/5] bg-porcelain">
                            <Image src={FEATURE[item.slug].image} alt="" fill sizes="240px" className="object-cover" />
                          </div>
                          <div className="pb-2">
                            <p className="eyebrow mb-3">Featured</p>
                            <p className="text-2xl">{FEATURE[item.slug].title}</p>
                            <p className="note mt-2">{FEATURE[item.slug].text}</p>
                            <span className="mt-4 inline-block text-[0.7rem] uppercase tracking-[0.24em] underline underline-offset-4">Explore</span>
                          </div>
                        </Link>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </div>
      {ctx.rate?.notice && (
        <div className="border-b hairline bg-porcelain">
          <p className="container-lux py-1.5 text-center text-[0.75rem] text-cocoa">{ctx.rate.notice}</p>
        </div>
      )}
      {ctx.ukUnavailable && (
        <div className="border-b hairline bg-porcelain">
          <p className="container-lux py-1.5 text-center text-[0.75rem] text-rose">
            We cannot obtain a current exchange rate, so prices are shown in PKR and UK checkout is temporarily unavailable.
          </p>
        </div>
      )}
    </header>
  );
}
