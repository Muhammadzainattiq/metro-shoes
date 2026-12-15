import { Listing, type SearchParams } from "@/components/shop/Listing";

export const metadata = { title: "Sale" };

export default async function SalePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Listing
      base={{ sale: true }}
      searchParams={await searchParams}
      eyebrow="Final Pieces"
      title="The Sale"
      intro="Sale items can be returned within 14 days for an exchange or store credit. Promotional codes do not apply to sale items."
      path="/sale"
    />
  );
}
