import { sizeGuide, formatUk } from "@/lib/services/catalogue";

export const metadata = { title: "Size Guide" };

export default async function SizeGuidePage() {
  const rows = await sizeGuide();
  return (
    <section className="container-lux max-w-3xl py-16">
      <p className="eyebrow">Fit &amp; Sizing</p>
      <h1 className="display mt-3">Size Guide</h1>
      <p className="mt-6 text-lg text-cocoa">Metro Shoes footwear is made in UK sizes 3 to 8 (EU 36 to 41). Half sizes are made only for selected styles — each product page shows exactly which sizes are offered, and sizes that are out of stock cannot be selected.</p>
      <div className="mt-12 grid gap-12 md:grid-cols-2">
        <div>
          <h2 className="label mb-4">Footwear</h2>
          <table className="w-full text-left">
            <thead className="label"><tr className="border-b hairline"><th className="py-2 font-normal">UK</th><th className="font-normal">EU</th></tr></thead>
            <tbody className="divide-y divide-sand">{rows.map((r) => <tr key={r.uk_size}><td className="py-2.5">{formatUk(r.uk_size)}</td><td>{r.eu_size}</td></tr>)}</tbody>
          </table>
          <p className="note mt-4">This chart is maintained by our team in the back office; we do not publish conversions we cannot stand behind.</p>
        </div>
        <div>
          <h2 className="label mb-4">Belts</h2>
          <table className="w-full text-left">
            <thead className="label"><tr className="border-b hairline"><th className="py-2 font-normal">Size</th><th className="font-normal">Fits waist</th></tr></thead>
            <tbody className="divide-y divide-sand"><tr><td className="py-2.5">S</td><td>66–76 cm</td></tr><tr><td className="py-2.5">M</td><td>76–86 cm</td></tr><tr><td className="py-2.5">L</td><td>86–96 cm</td></tr></tbody>
          </table>
          <h2 className="label mb-3 mt-10">Finding your fit</h2>
          <p className="text-cocoa">Measure your feet in the late afternoon, standing, and choose the size for the longer foot. Between sizes? Our pointed courts suit the larger size; sandals and flats suit the smaller. Our team will happily advise when they call to confirm your order.</p>
        </div>
      </div>
    </section>
  );
}
