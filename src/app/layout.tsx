import type { Metadata } from "next";
import "./globals.css";

// Every page reads live stock, prices and sessions from the database.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Metro Shoes — Women's Luxury Footwear, Handbags & Accessories", template: "%s · Metro Shoes" },
  description: "Refined women's footwear, handbags and accessories, delivered across Pakistan and the United Kingdom.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="min-h-screen" suppressHydrationWarning>{children}</body>
    </html>
  );
}
