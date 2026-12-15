import { Listing, type SearchParams } from "@/components/shop/Listing";

export const metadata = { title: "New Arrivals" };

export default async function NewArrivalsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Listing
      base={{ newArrivals: true }}
      searchParams={await searchParams}
      eyebrow="Just Arrived"
      title="New Arrivals"
      intro="The latest heels, flats, handbags and finishing touches from our Faisalabad atelier."
      banner="/images/catalogue/ed-lounge.jpg"
      path="/new-arrivals"
    />
  );
}
