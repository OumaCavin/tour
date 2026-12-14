# Vercel Deployment

The website is deployed to Vercel. The payment service stays on Railway, so
this deployment covers the static site only.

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

`vercel.json` runs both in sequence, so a deployment fails when a page points
at a file that does not exist. Run them locally before you push.

## Connecting the repository

1. Sign in at [vercel.com](https://vercel.com) and import the repository
   `OumaCavin/tour`.
2. Set the production branch to `master`.
3. Leave the root directory at the repository root. The framework preset, the
   build command and the output directory come from `vercel.json`.
4. Deploy. The first deployment gives you a URL such as
   `https://tour.vercel.app`.

## Connecting the payment service

The pages call the payment service at `BASE_URL` in `js/config.js`. Point it
at the Railway deployment:

```js
window.API_CONFIG.BASE_URL = 'https://<your-railway-domain>.railway.app';
```

The service only accepts requests from an allowed origin. Add the Vercel
domain to `CORS_ORIGIN` on Railway, a comma separated list:

```
CORS_ORIGIN=https://oumacavin.github.io,https://tour.vercel.app
```

Without that the browser blocks the request even though the service is up.

## A custom domain

Add the domain in the Vercel project under Settings, Domains. Vercel writes
the DNS records for you. Keep the GitHub Pages deployment until the custom
domain resolves and the site is confirmed, then point the domain at Vercel.

## The GitHub Pages deployment

The site files stay in the repository root, so GitHub Pages keeps working from
the same branch. Nothing about the GitHub Pages setup is removed by the Vercel
deployment.

## Note on the build

The build installs the npm dependencies before it runs, because `package.json`
is also the manifest of the payment service. The static build itself needs no
packages. Removing that step would mean splitting the backend into its own
repository.
