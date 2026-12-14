# Cloudflare Pages Deployment

The website is deployed to Cloudflare Pages. The payment service stays on
Railway, so this deployment covers the static site only.

## The plan and what it costs

Cloudflare Pages is free for this site and its terms allow commercial use.
The free plan covers up to 100 projects, unlimited bandwidth, 500 builds a
month, one build at a time, 20,000 files per site, 25 MiB per file and 100
custom domains per project. The site uses 66 files, the largest is 1.2 MB, and
a build runs in a few seconds.

One clause of the Cloudflare terms is worth knowing about. Section 2.2.1(h)
bars processing or collecting credit card information on a property that
receives free services. This site does neither. The card number is entered
into the Stripe.js frame, goes straight to Stripe and never reaches this site
or Cloudflare. The site only sends the resulting payment method identifier to
the payment service.

## Why this host and not Vercel

The Vercel Hobby plan is not available for this site. Section 4 of the Vercel
Terms of Service, last updated 19 October 2026, reads:

> You shall only use the Services under a Hobby plan for your personal or
> non-commercial use.

The site advertises paid safari packages and takes payments, which is
commercial use, and the same section lets Vercel disable a Hobby project
without notice. Vercel Pro is $20 a month. Cloudflare Pages has no commercial
restriction and no cost.

The build is not tied to any host. The build script writes to `dist/`, which
Vercel, Cloudflare Pages and Netlify all accept. The `vercel.json` file is
kept, so the same build works on Vercel if the project moves to a paid team.

## What is published

The build script assembles a clean folder with just the files a browser
requests. The backend source, the documentation, the deployment configuration
and the image folders that nothing references stay out of the public site.

| Published | Not published |
| --- | --- |
| The 14 pages plus `404.html` | `server.js` and the package manifests |
| `css/`, `js/`, `images/` | `documents/` |
| `favicon.ico` | `Dockerfile`, `docker-compose.yml`, `nginx.conf` |
| `_headers` with the response headers | The SQL scripts and the environment template |
| | `imgs/`, `assets/`, `scss/` (nothing references them) |

## How the build works

```bash
node build-site.js    # assembles dist/ and writes _headers
node verify-site.js   # checks every local link and image resolves
```

Both scripts use nothing but the Node standard library. The build command runs
them in sequence, so a deployment fails when a page points at a file that does
not exist. Run them locally before you push.

The `_headers` file carries the response headers. The content security policy
in it is generated during the build: the origin of the payment service is read
from `js/config.js`, so the browser allows the pages to reach it. Until that
origin is configured, any https endpoint is allowed for the API calls.

## Connecting the repository

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) and create a
   Pages project.
2. Connect the GitHub repository `OumaCavin/tour`.
3. Use these build settings:

   | Setting | Value |
   | --- | --- |
   | Framework preset | None |
   | Build command | `node build-site.js && node verify-site.js` |
   | Build output directory | `dist` |
   | Root directory | `/` |
   | Production branch | `master` |

4. Add the environment variable `NODE_VERSION` set to `20`.
5. Deploy. The project gets a URL such as
   `https://kenya-safari-tours.pages.dev`.

The npm dependencies are installed during the build because `package.json`
is also the manifest of the payment service. The static build needs none of
them, and the install is cached after the first build.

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

The service only accepts requests from an allowed origin. Add the Pages
domain to `CORS_ORIGIN` on Railway, a comma separated list:

```
CORS_ORIGIN=https://oumacavin.github.io,https://<your-project>.pages.dev
```

Without that the browser blocks the request even though the service is up.

## The M-PESA and Stripe webhooks

Both stay pointed at the Railway backend. This deployment is the website only,
it never receives a webhook.

```
Stripe      ->  https://<your-railway-domain>/api/webhooks/stripe
M-PESA      ->  https://<your-railway-domain>/api/payment/mpesa
```

The webhook secret, the Stripe secret key, the Resend key and the Supabase
credentials stay in Railway. The Pages project needs none of them.

## A custom domain

Add the domain under Workers and Pages, then the project, then Custom
domains. When the domain uses Cloudflare DNS the certificate is issued
automatically. Keep the GitHub Pages deployment until the custom domain
resolves and the site is confirmed, then point the domain at Cloudflare.

## Deploying from the command line

```bash
npm install -g wrangler
npx wrangler pages deploy dist --project-name kenya-safari-tours
```

## The GitHub Pages deployment

The site files stay in the repository root, so GitHub Pages keeps working from
the same branch. Nothing about the GitHub Pages setup is removed by this
deployment.
