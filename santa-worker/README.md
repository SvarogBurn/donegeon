# Secret Santa on Cloudflare

Donegeon's Secret Santa on a Cloudflare Worker with a D1 database (free plan, no card), for when Donegeon's own database
(Neon) is away. Friends open their links here; once Donegeon's server is back it brings the groups into its own
database by itself, and from then on every link here goes to the same page on Donegeon.

## Put it up (once)

```sh
cd santa-worker
npm install
npx wrangler login                                   # a free Cloudflare account, in the browser
npx wrangler d1 create donegeon-santa                # paste the database_id it prints into wrangler.jsonc
npm run migrate                                      # makes the tables in that database
npx wrangler secret put ORGANIZER_KEY                # the organizer's key: type a long password of your own
cd ../frontend && npm run build:santa && cd ../santa-worker
npm run deploy                                       # prints https://donegeon-santa.<account>.workers.dev
```

Open `https://donegeon-santa.<account>.workers.dev/secretsanta`, type the organizer's key, add everyone, and share the
group link (or each person's own link). The links point at the Worker's address.

`ORGANIZER_USERNAME` in `wrangler.jsonc` is the Donegeon account the group belongs to once it is moved.

## Moving into Donegeon

On Render, set `SANTA_IMPORT_FROM` (the Worker's address, `https://donegeon-santa.<account>.workers.dev`) and
`SANTA_IMPORT_KEY` (the same organizer's key), and deploy. At start, and when its database comes back, Donegeon's server
asks the Worker for everything (`GET /api/santa-export`) and adds every group to the account named `ORGANIZER_USERNAME`,
with the same links, wishlists and draw (`backend/src/lib/santaImport.ts`). Then it tells the Worker
(`POST /api/santa-moved`), which from then on redirects every `/secretsanta/…` page to Donegeon and refuses changes.
Keep the Worker up: the links sent from it keep working that way.

## Trying it locally

```sh
npx wrangler d1 migrations apply donegeon-santa --local
cd ../frontend && npm run build:santa && cd ../santa-worker
npx wrangler dev --var ORGANIZER_KEY:anykey          # http://localhost:8787/secretsanta
```
