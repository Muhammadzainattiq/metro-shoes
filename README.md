# Metro Shoes

Next.js e-commerce store with an admin back office, using a local SQLite database.

## Run it on a new computer

```bash
git clone https://github.com/Muhammadzainattiq/metro-shoes.git
cd metro-shoes
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The database (`storage/metro-shoes.db`) is **not** stored on GitHub because it holds customer data. `npm run dev` and `npm start` create it and load the full product catalogue automatically if it is empty. Existing data is never overwritten.

Each computer has its own database: accounts, orders and admin edits made on one do not appear on another. To share a catalogue change through GitHub, make it in `scripts/seed.ts` or `scripts/catalogue.ts`.

## Updating an existing copy

```bash
git pull
npm install
npm run dev
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run db:setup` | Seed an empty database and add any missing catalogue products (runs automatically) |
| `npm run db:reset` | **Deletes** the local database and seeds it again from scratch |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |
| `npm run build` | Production build |
