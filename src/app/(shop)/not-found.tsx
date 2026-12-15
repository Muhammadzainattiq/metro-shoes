import Link from "next/link";

export default function NotFound() {
  return (
    <section className="container-lux py-32 text-center">
      <p className="eyebrow">404</p>
      <h1 className="display mt-4">This page has stepped out</h1>
      <p className="note mx-auto mt-4 max-w-md">The page you are looking for may have moved or is no longer available.</p>
      <Link href="/" className="btn mt-10">Return home</Link>
    </section>
  );
}
