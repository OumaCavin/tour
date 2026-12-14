# Vercel Deployment

The website is deployed to Vercel. The payment service stays on Railway, so
this deployment covers the static site only.

## The plan and what it costs

The Hobby plan is not available for this site. Section 4 of the Vercel Terms
of Service, last updated 19 October 2026, reads:

> You shall only use the Services under a Hobby plan for your personal or
> non-commercial use.

The site advertises paid safari packages and takes payments, which is
commercial use. The same section lets Vercel disable or remove a project
without notice, so a site running on Hobby could be taken down once it starts
earning.

| Plan | Price | Commercial use |
| --- | --- | --- |
| Vercel Hobby | Free | Not permitted by the terms |
| Vercel Pro | $20 a month, one deploying seat included | Permitted |
| Cloudflare Pages | Free | No commercial restriction in the terms |
| Netlify | Free, 300 credits a month | No commercial restriction in the terms |
| Railway static service | Uses the existing Railway account | Already the backend host |

The build is not tied to Vercel. The build script writes to `dist/`, which is
the output directory that Vercel, Cloudflare Pages and Netlify all accept, so
the same build works on any of them.

## What is published

The build script assembles a clean folder with just the files a browser
requests. The backend source, the documentation, the deployment configuration
and the image folders that nothing references stay out of the public site.

| Published | Not published |
| --- | --- |
| The 14 pages plus `404.html` | `server.js` and the package manifests |
| `css/`, `js/`, `images/` | `documents/` |
| `favicon.ico` | `Dockerfile`, `docker-compose.yml`, `nginx.conf` |
| | The SQL scripts and the environment template |
| | `imgs/`, `assets/`, `scss/` (nothing references them) |

## How the build works

```bash
node build-site.js    # assembles dist/
node verify-site.js   # checks every local link and image resolves
```

Both scripts use nothing but the Node standard library, so the deployment
skips the install step. The build command runs them in sequence, so a
deployment fails when a page points at a file that does not exist. Run them
locally before you push.

## Connecting the repository

1. Sign in at [vercel.com](https://vercel.com) and import the repository
   `OumaCavin/tour`.
2. Set the production branch to `master`.
3. Leave the root directory at the repository root. The framework preset, the
   build command and the output directory come from `vercel.json`.
4. Deploy. The first deployment gives you a URL such as
   `https://kenya-safari-tours.vercel.app`.

## Connecting the payment service

The pages call the payment service at `BASE_URL` in `js/config.js`. Point it
at the Railway deployment:

```js
window.API_CONFIG.BASE_URL = 'https://<your-railway-domain>.railway.app';
```

Every request goes through that value. The contact form in `js/main.js` and
the quote, card and M-PESA requests in `payment.html` all read it. There are
no relative `/api/` calls and no hardcoded API domains. The only
`localhost` value is the development branch, which applies when the page
itself is served from localhost.

The service only accepts requests from an allowed origin. Add the Vercel
domain to `CORS_ORIGIN` on Railway, a comma separated list:

```
CORS_ORIGIN=https://oumacavin.github.io,https://<your-vercel-domain>
```

Without that the browser blocks the request even though the service is up.

## The M-PESA and Stripe webhooks

Both stay pointed at the Railway backend. The Vercel deployment is the website
only, it never receives a webhook.

```
Stripe      ->  https://<your-railway-domain>/api/webhooks/stripe
M-PESA      ->  https://<your-railway-domain>/api/payment/mpesa
```

The webhook secret, the Stripe secret key, the Resend key and the Supabase
credentials stay in Railway. The Vercel project needs none of them.

## A custom domain

Add the domain in the Vercel project under Settings, Domains. Vercel writes
the DNS records for you. Keep the GitHub Pages deployment until the custom
domain resolves and the site is confirmed, then point the domain at Vercel.

## The GitHub Pages deployment

The site files stay in the repository root, so GitHub Pages keeps working from
the same branch. Nothing about the GitHub Pages setup is removed by the Vercel
deployment.
