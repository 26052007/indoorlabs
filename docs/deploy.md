# Deploying to Cloudflare Pages (free)

The site is a static export, so Cloudflare Pages hosts it for free with unlimited bandwidth.

## One-time setup (about 5 minutes)

1. Create a free account at <https://dash.cloudflare.com/sign-up>.
2. Go to **Workers & Pages → Create → Pages → Connect to Git**, and pick the `indoorlabs` repository.
   Cloudflare needs read access to the private repo; it asks for it during this step.
3. Use these settings:

   | Setting | Value |
   | --- | --- |
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | `npm run build` |
   | Build output directory | `out` |
   | Environment variable | `NODE_VERSION` = `22` |

4. Save and deploy. The site appears at `https://<project-name>.pages.dev`. Choosing the project name `indoorlabs` gives `indoorlabs.pages.dev` if it is free.

Every push to `main` then deploys automatically. Every pull request gets its own preview URL.

## What the build does

`npm run build` runs `next build` (writes `out/`) and then `scripts/build-sw.cjs`, which writes `out/sw.js`
with a list of every file in the export. That list is what makes the site work offline after the first visit.
`public/_headers` sets caching and security headers.

## Regenerating assets

- Manuals: edit `docs/manuals/*.html`, then `npm run build:manuals` (needs Playwright's Chromium).
- App icons: `npm run build:icons`.
