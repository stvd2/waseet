# Synthetic Preview isolation

`VERCEL_ENV=preview` selects the offline synthetic gateway. It permits only `GET /api/storefront`, `GET /api/platform/config.js`, and `GET /api/staging/status`. Every other API request returns 503 without importing the real catalog application. This includes authentication, admin and merchant mutations, payments, uploads, mail, WhatsApp, and AI operations.

The checked-in fixtures contain test merchants and products, local asset paths, and zero ratings/reviews. Home does not mount a cloud adapter when public configuration is absent or Preview is synthetic. It uses synthetic fixtures when its local storefront request fails. Synthetic state uses a separate browser storage key and sample submission is disabled.

## Nonsecret Preview settings

Set `STAGING_DATA_MODE=synthetic` and `STAGING_EXTERNAL_SERVICES=disabled`. These are the only supported Preview settings. Missing settings retain the same safe defaults. Other values fail closed at build time and at the API gateway. The decision uses `VERCEL_ENV`, not `NODE_ENV`.

Preview builds disable root `.env` loading and inherited public `VITE_*` injection. Generated public config blanks every MANUS and Supabase field. Preview metadata uses relative canonical links, blocks indexing, and includes a same-origin content security policy. Nonpreview public config retains the MANUS whitelist and reads only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for browser Supabase access. It never exposes a service-role key or invents a fallback endpoint.

## Future staging database configuration

The user creates the separate staging Supabase project and enters its configuration directly in Vercel. No keys are requested or stored by this task. These names are reserved for a future explicitly implemented database mode:

- `STAGING_SUPABASE_URL`
- `STAGING_SUPABASE_PUBLISHABLE_KEY`
- `STAGING_SUPABASE_SERVICE_ROLE_KEY`
- `STAGING_CATALOG_DATABASE_URL`

None of these four settings is consumed while synthetic mode is active. Supplying them does not enable database access. No database mode is implemented; changing `STAGING_DATA_MODE` to such a mode fails closed.

These changes are local only. They do not deploy or change Vercel settings. Nonpreview requests still delegate unchanged to the existing catalog handler. Production behavior must not be used as a staging fallback.
