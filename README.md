# robertseitzberg.com

Static site for [robertseitzberg.com](https://robertseitzberg.com). Plain HTML, CSS and JavaScript — no build step.

Everything that goes live is in `public/`. `wrangler.jsonc` tells Cloudflare to serve that folder.

## Cloudflare (Workers) settings

- Project name: `robertseitzberg-site` (must match `name` in `wrangler.jsonc`)
- Build command: `exit 0` (or leave empty)
- Deploy command: `npx wrangler deploy`
- Path: `/`

Every push to `main` deploys automatically.
