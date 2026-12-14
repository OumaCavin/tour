# Vercel Deployment

The website is also published to Vercel, alongside the Cloudflare deployment.
The payment service stays on Railway in every case.

The project is the one behind `tour-kappa-lac.vercel.app`. It is connected to
the same GitHub repository, so it rebuilds on every push to the production
branch and never drifts from the Cloudflare deployment.

## The build settings

| Setting | Value |
| --- | --- |
| Framework preset | None, set by `vercel.json` |
| Build command | `node build-site.js && node verify-site.js` |
| Output directory | `dist` |
| Install command | skipped, set by `vercel.json` |
| Production branch | `master` |

`vercel.json` in the repository root carries these settings, so they apply
without anyone changing the dashboard:

```json
{
  "framework": null,
  "installCommand": "echo 'The static build needs no packages'",
  "buildCommand": "node build-site.js && node verify-site.js",
  "outputDirectory": "dist",
  "headers": [ ... ]
}
```

The build assembles the published site from `public/` into `dist/`. The
`installCommand` override skips the dependency install, because the static
build uses nothing but the Node standard library.

## The response headers

Cloudflare reads the `_headers` file that the build writes into the published
folder. Vercel does not read that file, so the same rules live in
`vercel.json` under `headers`:

| Rule | Headers |
| --- | --- |
| Every path | Content Security Policy, X-Content-Type-Options, Referrer-Policy, X-Frame-Options, Permissions-Policy |
| `/css/`, `/js/`, `/images/`, `/favicon.ico` | Cache-Control, one year and immutable |

One difference is worth knowing. On Cloudflare the content security policy is
generated during the build and names the origin of the payment service, so the
browser only allows that origin. Vercel reads its configuration before the
build runs, so the policy there allows any https endpoint for the API calls.
Both are safe to run. If the Vercel deployment is the one that serves
customers and the tighter policy matters, replace `connect-src 'self' https:`
in `vercel.json` with the origin of the payment service.

## Keeping the deployments in step

All three deployments build from the same source and the same build script:

| Deployment | Published from | Source |
| --- | --- | --- |
| Vercel | `tour-kappa-lac.vercel.app` | `dist/`, built by `build-site.js` |
| Cloudflare | `kenya-safari-tours.cavin-otieno012.workers.dev` | `dist/`, built by `build-site.js` |
| GitHub Pages | `oumacavin.github.io/tour` | `dist/`, built by the Pages workflow |

That means the link check runs before any of them publish, and a page that
points at a missing file fails the build instead of shipping.

To publish a change, push to `master`. Every deployment picks it up. The
`Working` branch is a copy of `master` and is not a production branch for
any of the three.

## Connecting the payment service

The pages call the payment service at `BASE_URL` in `public/js/config.js`.
Point it at the Railway deployment:

```js
window.API_CONFIG.BASE_URL = 'https://<your-railway-domain>.railway.app';
```

Every request goes through that value. The contact form in `js/main.js` and
the quote, card and M-PESA requests in `public/payment.html` all read it.
There are no relative `/api/` calls and no hardcoded API domains.

The service only accepts requests from an allowed origin. Add every domain
that serves the site to `CORS_ORIGIN` on Railway, a comma separated list:

```
CORS_ORIGIN=https://oumacavin.github.io,https://tour-kappa-lac.vercel.app,https://kenya-safari-tours.pages.dev,https://kenya-safari-tours.cavin-otieno012.workers.dev
```

Without that the browser blocks the request even though the service is up.

## The M-PESA and Stripe webhooks

Both stay pointed at the Railway backend. The website deployments never
receive a webhook.

```
Stripe      ->  https://<your-railway-domain>/api/webhooks/stripe
M-PESA      ->  https://<your-railway-domain>/api/payment/mpesa
```

The webhook secret, the Stripe secret key, the Resend key and the Supabase
credentials stay in Railway. The Vercel project needs none of them.

## Deploying from the command line

```bash
npm install
node build-site.js && node verify-site.js
npx vercel --prod
```

## A note on the plan

The Vercel Hobby plan is not available for this site. Section 4 of the Vercel
Terms of Service, last updated 19 October 2026, reads:

> You shall only use the Services under a Hobby plan for your personal or
> non-commercial use.

The site advertises paid safari packages and takes payments, which is
commercial use, and the same section lets Vercel disable a Hobby project
without notice. Vercel Pro is $20 a month. The Cloudflare deployment has no
such restriction and no cost, so it is the one to rely on.
