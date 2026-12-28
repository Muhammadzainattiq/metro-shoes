import Link from "next/link";
import { requireCustomer } from "@/lib/auth/session";
import { wishlistProducts } from "@/lib/services/wishlist";
import { getShopContext } from "@/lib/storefront";
import { ProductCard } from "@/components/shop/ProductCard";

export const metadata = { title: "Wishlist" };

export default async function WishlistPage() {
  const c = await requireCustomer("/wishlist");
  const ctx = await getShopContext();
  const products = await wishlistProducts(c.id);
  return (
    <section className="container-lux py-14">
      <p className="eyebrow">Saved for Later</p>
      <h1 className="display mt-3">Wishlist</h1>
      {products.length === 0 ? (
        <div className="py-20 text-center"><p className="text-2xl">Your wishlist is empty</p><p className="note mt-3">Tap the heart on any piece to save it here.</p><Link href="/shoes" className="btn mt-8">Explore footwear</Link></div>
      ) : (
        <div className="mt-12 grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => <div key={p.id} className="reveal"><ProductCard product={p} ctx={ctx} wished back="/wishlist" /></div>)}
        </div>
      )}
    </section>
  );
}
