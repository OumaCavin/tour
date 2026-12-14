# Cloudflare Deployment

The website is deployed to Cloudflare. The payment service stays on Railway, so
this deployment covers the static site only.

## The build settings

The project is a Cloudflare Worker that serves the static site.

| Setting | Value |
| --- | --- |
| Build command | `node build-site.js && node verify-site.js` |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |
| Production branch | `master` |

The build command assembles the published site into `dist/`. The deploy
command hands that folder to Wrangler, which uploads it as the static assets of
the Worker. The `wrangler.toml` file in the repository root tells Wrangler
where the assets are:

```toml
name = "kenya-safari-tours"
compatibility_date = "2026-12-14"

[assets]
directory = "./dist"
not_found_handling = "404-page"
html_handling = "auto-trailing-slash"
```

There is no Worker script, so the assets are served directly and the assets
binding is left out.

* `not_found_handling = "404-page"` serves `404.html` with a 404 status for a
  request that matches no file.
* `html_handling = "auto-trailing-slash"` serves the individual page files
  without a redirect. The pages link to each other with `about.html` and load
  images with `images/`, so a redirect to `/about/` would break those
  relative paths.

## Why the first build failed

The build stopped at `uv sync` with a connection error against
`mirrors.cloud.aliyuncs.com`. The repository root carried a `pyproject.toml`
belonging to the Python helper scripts, so the build system installed the
Python dependencies as well, and the package index it points at is not
reachable from the build environment.

That file now lives in `documents/`, next to the scripts that use it. The
build only installs the npm dependencies.

## The plan and what it costs

Cloudflare is free for this site and its terms allow commercial use. The free
plan covers up to 100 projects, unlimited bandwidth, 500 builds a month, one
build at a time, 20,000 files per site, 25 MiB per file and 100 custom domains
per project. The site uses 66 files, the largest is 1.2 MB, and a build runs
in a few seconds.

One clause of the Cloudflare terms is worth knowing about. Section 2.2.1(h)
bars processing or collecting credit card information on a property that
receives free services. This site does neither. The card number is entered
into the Stripe.js frame, goes straight to Stripe and never reaches this site
or Cloudflare. The site only sends the resulting payment method identifier to
the payment service.

## Why not Vercel

The Vercel Hobby plan is not available for this site. Section 4 of the Vercel
Terms of Service, last updated 19 October 2026, reads:

> You shall only use the Services under a Hobby plan for your personal or
> non-commercial use.

The site advertises paid safari packages and takes payments, which is
commercial use, and the same section lets Vercel disable a Hobby project
without notice. Vercel Pro is $20 a month. Cloudflare has no commercial
restriction and no cost.

The build is not tied to any host. The build script writes to `dist/`, which
Vercel, Cloudflare Pages and Netlify all accept. The site is published to
Vercel as well, see `documents/VERCEL_DEPLOYMENT.md` for that setup.

## Cloudflare Pages

Pages serves a static folder without a Worker, and the address has no account
prefix in it. A project named `kenya-safari-tours` is served from
`kenya-safari-tours.pages.dev`.

Create a Pages project with these settings:

| Setting | Value |
| --- | --- |
| Project name | `kenya-safari-tours` |
| Framework preset | None |
| Build command | `node build-site.js && node verify-site.js` |
| Build output directory | `dist` |
| Root directory | `/` |
| Production branch | `master` |

Add the environment variable `NODE_VERSION` set to `20`. The `_headers` file,
the content security policy and the link check all work the same way on both.

To deploy from the command line instead of the dashboard:

```bash
npm run deploy:pages
```

### Moving off the Worker address

Keep the Worker until the Pages address is confirmed. Once the site is live on
`kenya-safari-tours.pages.dev`, the Worker project can be deleted from the
Cloudflare dashboard and `npm run deploy:worker` stops being used.

While both are live, add both addresses to `CORS_ORIGIN` on Railway.

Add the environment variable `NODE_VERSION` set to `20`. The `_headers`
file and the link check work the same way on both.

## What is published

The published site lives in `public/`. The build script assembles a clean
folder from it with just the files a browser requests. The backend source, the documentation, the deployment configuration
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
from `public/js/config.js`, so the browser allows the pages to reach it. Until that
origin is configured, any https endpoint is allowed for the API calls.

## Connecting the payment service

The pages call the payment service at `BASE_URL` in `public/js/config.js`. Point it
at the Railway deployment:

```js
window.API_CONFIG.BASE_URL = 'https://<your-railway-domain>.railway.app';
```

Every request goes through that value. The contact form in `js/main.js` and
the quote, card and M-PESA requests in `public/payment.html` all read it. There are
no relative `/api/` calls and no hardcoded API domains. The only
`localhost` value is the development branch, which applies when the page
itself is served from localhost.

The service only accepts requests from an allowed origin. Add the Cloudflare
domain to `CORS_ORIGIN` on Railway, a comma separated list:

```
CORS_ORIGIN=https://oumacavin.github.io,https://<your-worker-domain>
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
credentials stay in Railway. The Cloudflare project needs none of them.

## A custom domain

Add the domain under Workers and Pages, then the project, then Custom
domains. When the domain uses Cloudflare DNS the certificate is issued
automatically. Keep the GitHub Pages deployment until the custom domain
resolves and the site is confirmed, then point the domain at Cloudflare.

## Deploying from the command line

```bash
npm install
node build-site.js && node verify-site.js
npx wrangler deploy
```

## The GitHub Pages deployment

The site files live in the `public/` directory, so GitHub Pages is served by
the workflow in `.github/workflows/pages.yml`. It runs the same build and the
same link check, then publishes the result to the same address.

**Set the publishing source once.** Repository Settings, Pages, Build and
deployment, Source, then **GitHub Actions**. Until that is done the address
serves the repository root, which no longer holds a homepage, and the site
returns a 404.

## A note on the dependencies

`npm audit` reports four moderate severity advisories. They sit in the
`glob` and `minimatch` packages, reached through the react-email renderer
that the Resend SDK depends on. The vulnerable behaviour is a denial of
service through a glob pattern that a caller controls, and this service never
passes one. `npm audit fix` cannot resolve them without a breaking change
to a direct dependency, so they are left as they are.
