import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { findCategory } from "@/lib/services/catalogue";
import { Listing, type SearchParams } from "@/components/shop/Listing";

type Params = Promise<{ category: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await findCategory((await params).category);
  return { title: found?.top.name ?? "Not found" };
}

export default async function CategoryPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { category } = await params;
  const found = await findCategory(category);
  if (!found) notFound();
  return (
    <Listing
      base={{ category: found.top.slug }}
      searchParams={await searchParams}
      eyebrow="Metro Shoes"
      title={found.top.name}
      intro={found.top.description}
      banner={found.top.image}
      path={`/${category}`}
    />
  );
}
