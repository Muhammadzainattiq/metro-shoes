export const metadata = { title: "Contact" };

export default function ContactPage() {
  return (
    <section className="container-lux grid max-w-5xl gap-14 py-16 md:grid-cols-2">
      <div>
        <p className="eyebrow">Customer Care</p>
        <h1 className="display mt-3">Contact Us</h1>
        <p className="mt-6 text-lg text-cocoa">Our client advisers are available Monday to Saturday, 10:00 – 19:00 (Pakistan time), to help with sizing, orders and returns.</p>
      </div>
      <dl className="space-y-8">
        <div><dt className="label">Flagship boutique</dt><dd className="mt-2">Metro Shoes, MM Alam Road, Gulberg III, Faisalabad</dd></div>
        <div><dt className="label">Telephone (Pakistan)</dt><dd className="mt-2">+92 42 0000 0000 <span className="text-sm text-cocoa">(demonstration number)</span></dd></div>
        <div><dt className="label">Telephone (United Kingdom)</dt><dd className="mt-2">+44 20 0000 0000 <span className="text-sm text-cocoa">(demonstration number)</span></dd></div>
        <div><dt className="label">Email</dt><dd className="mt-2">care@metroshoes.example</dd></div>
        <p className="note">Order questions? Please have your order number (MS-YYYYMMDD-NNNN) ready.</p>
      </dl>
    </section>
  );
}
