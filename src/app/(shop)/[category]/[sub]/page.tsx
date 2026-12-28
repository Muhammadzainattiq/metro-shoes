import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { findCategory } from "@/lib/services/catalogue";
import { Listing, type SearchParams } from "@/components/shop/Listing";

type Params = Promise<{ category: string; sub: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { category, sub } = await params;
  const found = await findCategory(category, sub);
  return { title: found?.sub ? `${found.sub.name} · ${found.top.name}` : "Not found" };
}

export default async function SubcategoryPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { category, sub } = await params;
  const found = await findCategory(category, sub);
  if (!found?.sub) notFound();
  return (
    <Listing
      base={{ category: found.top.slug, sub: [found.sub.slug] }}
      searchParams={await searchParams}
      eyebrow={found.top.name}
      title={found.sub.name}
      intro={found.sub.description}
      path={`/${category}/${sub}`}
    />
  );
}
