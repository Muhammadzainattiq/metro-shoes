import Link from "next/link";
import { categoryTree } from "@/lib/services/catalogue";
import { getShopContext } from "@/lib/storefront";
import { setRegionAction } from "@/app/(shop)/actions";
import { formatRate } from "@/lib/money";
import { NewsletterForm } from "./NewsletterForm";
import { RegionSelect } from "./RegionSelect";

export async function Footer() {
  const [tree, ctx] = await Promise.all([await categoryTree(), getShopContext()]);
  return (
    <footer className="no-print mt-24 bg-noir text-ivory/85">
      <div className="container-lux grid gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-sm">
          <p className="text-2xl uppercase tracking-[0.4em] text-ivory">Metro</p>
          <p className="mt-1 text-[0.6rem] uppercase tracking-[0.6em] text-champagne">Shoes · Est. Faisalabad</p>
          <p className="mt-6 leading-relaxed text-ivory/70">Women&apos;s footwear, handbags and accessories, made with care and delivered across Pakistan and the United Kingdom.</p>
          <div className="mt-8"><NewsletterForm region={ctx.region} dark /></div>
        </div>
        {tree.map((c) => (
          <div key={c.id}>
            <p className="eyebrow mb-5 !text-champagne">{c.name}</p>
            <ul className="space-y-2.5">
              {c.children.map((s) => (
                <li key={s.id}><Link href={`/${c.slug}/${s.slug}`} className="link-u text-ivory/75 hover:text-ivory">{s.name}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-ivory/10">
        <div className="container-lux grid gap-6 py-8 text-sm md:grid-cols-3">
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-ivory/70">
            <li><Link href="/delivery-returns" className="link-u">Delivery & returns</Link></li>
            <li><Link href="/size-guide" className="link-u">Size guide</Link></li>
            <li><Link href="/contact" className="link-u">Contact</Link></li>
            <li><Link href="/privacy" className="link-u">Privacy</Link></li>
            <li><Link href="/account/orders" className="link-u">Track an order</Link></li>
          </ul>
          <form action={setRegionAction} className="md:justify-self-center">
            <RegionSelect key={ctx.region} region={ctx.region} className="text-ivory/80 [&_option]:text-noir" />
          </form>
          <p className="text-ivory/50 md:text-right">
            {ctx.rate ? `£1 = Rs ${formatRate(ctx.rate.rate4)} (${ctx.rate.kind === "DEMO" ? "demonstration rate" : ctx.rate.kind.toLowerCase() + " rate"}) · ` : ""}© {new Date().getFullYear()} Metro Shoes
          </p>
        </div>
        <p className="container-lux pb-8 text-xs text-ivory/40">
          Academic demonstration store. Card payments run in a clearly labelled sandbox; emails and SMS messages are simulated and stored in the demo outbox.
        </p>
      </div>
    </footer>
  );
}
