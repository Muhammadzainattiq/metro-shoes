export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <section className="container-lux max-w-3xl space-y-5 py-16 text-cocoa">
      <p className="eyebrow">Your Data</p>
      <h1 className="display text-espresso">Privacy Notice</h1>
      <p>We collect the details needed to deliver your orders — your name, email address, mobile number and delivery addresses — and your order history to provide tracking, returns and loyalty rewards.</p>
      <p>Passwords are stored only as secure one-way hashes. We never store full card numbers or security codes: our payment gateway gives us a token and the last four digits only.</p>
      <p>Technical error reports are recorded to help us fix problems; passwords, card details and security tokens are removed before anything is logged.</p>
      <p>You can update your details at any time in My Account, and you may unsubscribe from marketing emails whenever you wish.</p>
    </section>
  );
}
