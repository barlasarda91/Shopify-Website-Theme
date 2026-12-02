# Boxx Coffee Roasters – Shopify theme (BoxxWIP)

Version-controlled copy of the live Shopify theme for boxxcoffee.la. Dawn-based; changes are CSS/HTML overrides, not edits to Dawn core.

**This repo is the record, not a deploy pipeline.** Nothing here reaches the store until it is pasted or uploaded into Shopify.

## Baseline
`main` starts as the live theme export of 02 Dec 2026 (`theme_export__boxxcoffee-la-boxxwip__02DEC2026-1200pm`).

## Branches
- `main` – matches what is live in Shopify.
- `temp/<name>` – temporary or seasonal changes (e.g. `temp/holiday-banner`). Merge to `main` only when the change goes live. To revert a live temp change, restore the files from `main`.
- `feature/<name>` – longer builds that are not live yet.

## Workflow
1. Branch from `main`.
2. Make the change here first.
3. Paste or upload the changed files into Shopify (Online Store > Themes > Edit code).
4. Once confirmed live, merge to `main`.

## Keeping the repo in sync
Edits made in the Shopify theme editor are not captured here. They live in `config/settings_data.json` and in template/section JSON (`templates/*.json`, `sections/*.json`). After any editor session:
1. Online Store > Themes > three-dot menu > Download theme file.
2. Replace the matching files in this repo and commit to `main`.

## Notes
- Klaviyo browser submissions use the client endpoint (`a.klaviyo.com/client/...`). The server-side endpoint causes CORS errors.
- Do not commit private API keys. The Mapbox `pk.` token in `sections/boxx-wholesale.liquid` is a public token and is fine.
