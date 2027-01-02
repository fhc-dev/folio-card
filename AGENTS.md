# AGENTS.md — fhc-dev/folio-card

Folio Card lets Substack writers import an essay, pick sentences, and create quote or list cards
for Substack Notes, X, and LinkedIn. Live at https://folio-card.pages.dev.
Cards are 1:1, 4:5, or 16:9 and export as 2x PNGs.

**Stack:** React 19, Vite 6, strict TypeScript, Tailwind CSS 4, Vitest; Cloudflare Pages Functions and D1.

## Commands
- Install: `npm ci`
- Run: `npm run dev` → http://localhost:5173 (landing `/`, studio `/app`); Vite also serves `/api/import`.
- Test: `npm test`
- Typecheck: `npm run typecheck` and `npx tsc -p tsconfig.functions.json --noEmit`
- Build: `npm run build` → `dist/`; preview static output with `npm run preview`.

## Key paths
- `src/App.tsx`, `src/components/`: landing and studio; `src/index.css`: design tokens and styles.
- `src/lib/`: import, text, typography, PNG export (`exportPng.ts`), and license logic; `src/data/`: presets.
- `functions/api/import.ts`, `functions/api/webhooks/paddle.ts`: edge endpoints. Vite and the deployed import function share `src/lib/importer.ts`.
- `public/`: fonts, legal pages, and security headers (`_headers`). `migrations/`: D1 SQL. `wrangler.toml`: Cloudflare config.
- `src/__tests__/`: Vitest tests. `scripts/license-keygen.mjs`: offline license issuing.

## Workflow
- For non-trivial changes, write a plan and get the user's approval before editing.
- Work on a feature branch from `main` (`git switch -c feat/<name> main`). Never merge, push to `main`, or deploy unless the user explicitly asks.
- Deployment is a manual Cloudflare Pages Direct Upload; pushing to GitHub does not deploy. Keep Direct Upload and never connect Git integration or recreate the Pages project. Any deployment must include both `dist/` and the compiled `functions/`. Do not upload manually unless the user explicitly asks.
- Both author and committer must be `fhc-dev <364056584+fhc-dev@users.noreply.github.com>`. Use `git -c user.name=fhc-dev -c user.email=364056584+fhc-dev@users.noreply.github.com commit ...` and verify with `git log -1 --format='%an <%ae> %cn <%ce>'`.
- Never commit secrets, credentials, `.env` files, real personal data, or the owner's private email addresses (including personal Gmail and Outlook accounts). The only allowed addresses are the public contact `swlee.dev.9511@gmail.com` and the fhc-dev no-reply address above. Never publish private financial holdings or phone numbers. Check `git diff --cached` before committing.
- Use only free tools and plans; do not enable paid services or incur unexpected costs.

## Project rules
- The private license key (`license-private.jwk`) must never be in the repo, the build output, or a deployment. Only the public verification key in `src/lib/license.ts` belongs here. Do not regenerate the key pair without the user's approval.
- Never rewrite the author's words: cards preserve source text verbatim unless the user edits it.
- Keep live Paddle checkout paused and the default `VITE_CHECKOUT_MODE=demo`; do not enable `paddle` mode unless the user explicitly asks.
- Keep the existing Cloudflare backend; do not migrate to Spring or add paid services. Preserve SSRF, CORS, signature-verification, and CSP protections. Never expose server secrets through `VITE_*` variables.
- Preserve self-hosted fonts; `await document.fonts.ready` before rasterizing PNG exports.
- `CLAUDE.md` contains some outdated architecture notes; follow `README.md` and this file if they conflict.

## Verification before saying done
- Run `npm test`, `npm run typecheck`, `npx tsc -p tsconfig.functions.json --noEmit`, and `npm run build`. If cards or exports change, check all affected presets in 1:1, 4:5, and 16:9 for clipping.
- For UI changes, open the affected page with the Chrome DevTools tool at 1440×900 and 390×844 and take screenshots. Confirm zero console errors and no horizontal overflow at both sizes.
- Emulate `prefers-reduced-motion: reduce` and confirm animations and motion are disabled or reduced.
- Report the checks performed and anything that could not be verified.

## Frontend quality standard (Anti-Slop)
- Text contrast ≥4.5:1. At most 2 font families and 6 font sizes; do not use Inter by default.
- Visible `:focus-visible` styles on every interactive element. Respect reduced motion. Never use `transition: all`.
- No purple gradients, glow, or glassmorphism. No AI-cliché copy, invented stats, or invented testimonials.
- No horizontal overflow at 1440px or 390px.
- Design taste: premium and restrained, Scandinavian-minimal or brutalist; prefer hyperrealistic materials to flat or childish graphics. Avoid flashy or tacky looks, dark backgrounds with gold lighting, and miniature dioramas.
- Prefer modern web platform features (Modern Web Guidance). For design reviews, use Impeccable `/impeccable critique` or `/impeccable audit` when relevant.
