import { Listing, type SearchParams } from "@/components/shop/Listing";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim().slice(0, 80) ?? "";
  return (
    <Listing
      base={{ q }}
      searchParams={sp}
      eyebrow="Search"
      title={q ? `“${q}”` : "Search the collection"}
      intro={q ? null : "Use the search icon above to look for a style, colour or product code."}
      path={`/search?q=${encodeURIComponent(q)}`}
    />
  );
}
