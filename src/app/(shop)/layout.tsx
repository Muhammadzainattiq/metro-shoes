import { Header } from "@/components/shop/Header";
import { Footer } from "@/components/shop/Footer";
import { RevealObserver } from "@/components/shop/Reveal";
import { ClientDiagnostics } from "@/components/shop/ClientDiagnostics";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-ivory focus:p-3">Skip to content</a>
      <Header />
      <main id="main" className="min-h-[60vh]">{children}</main>
      <Footer />
      <RevealObserver />
      <ClientDiagnostics />
    </>
  );
}
