# Metro Shoes

Next.js e-commerce store with an admin back office, using a Supabase Postgres database.

## Run it on a new computer

```bash
git clone https://github.com/Muhammadzainattiq/metro-shoes.git
cd metro-shoes
npm install
```

Create a file called `.env.local` containing the database connection string (Supabase dashboard > Connect > Session pooler, with your database password filled in):

```
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@<pooler-host>:5432/postgres
```

Then run `npm run dev` and open [http://localhost:3000](http://localhost:3000).

`.env.local` is never committed. Every computer using the same `DATABASE_URL` shares the same accounts, orders and stock.

The tables are defined in `supabase/migrations`. Row Level Security is on with no public policies, so only the server can read them.

## Updating an existing copy

```bash
git pull
npm install
npm run dev
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run db:seed` | Fill an empty database with the demo catalogue, accounts and orders |
| `npm run db:add-products` | Add any missing catalogue products |
| `npm run db:reset -- --yes-erase-everything` | **Erases** the shared database and seeds it again from scratch |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |
| `npm run build` | Production build |
