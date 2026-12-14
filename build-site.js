#!/usr/bin/env node
// Assemble the static site into the dist directory for the deployment.
//
// Only the files a browser actually requests are published. The backend
// source, the documentation, the deployment configuration and the image
// folders that nothing references stay out of the public site.
//
// The build also writes the _headers file, which Cloudflare Pages turns into
// response headers. Vercel ignores it.

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUTPUT = path.join(ROOT, 'dist');

// The pages of the site
const PAGES = [
    'index.html',
    'about.html',
    'amboseli.html',
    'confirmation.html',
    'contact.html',
    'destinations.html',
    'lamu.html',
    'masai-mara.html',
    'mount-kenya.html',
    'naivasha.html',
    'nakuru.html',
    'payment.html',
    'services.html',
    'tsavo.html',
    '404.html'
];

// The asset folders the pages load
const ASSET_DIRECTORIES = ['css', 'js', 'images'];

// The single asset files the pages load
const ASSET_FILES = ['favicon.ico'];

let fileCount = 0;

function copyFile(source, destination) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    fileCount += 1;
}

function copyDirectory(source, destination) {
    if (!fs.existsSync(source)) {
        console.warn(`Skipping the missing directory ${path.relative(ROOT, source)}`);
        return;
    }
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
        const from = path.join(source, entry.name);
        const to = path.join(destination, entry.name);
        if (entry.isDirectory()) {
            copyDirectory(from, to);
        } else {
            copyFile(from, to);
        }
    }
}

// The origin of the payment service, read from the front end configuration.
// It is part of the content security policy, so that the browser allows the
// pages to reach the service.
function readApiOrigin() {
    const configPath = path.join(ROOT, 'js', 'config.js');
    if (!fs.existsSync(configPath)) {
        return null;
    }

    const config = fs.readFileSync(configPath, encoding='utf-8');
    const match = config.match(/BASE_URL:\s*['"`](https?:\/\/[^'"`]+)['"`]/);
    if (!match) {
        return null;
    }

    try {
        const url = new URL(match[1]);
        // A placeholder is not a real origin yet.
        if (url.hostname.includes('your-project-name')) {
            return null;
        }
        return url.origin;
    } catch (err) {
        return null;
    }
}

// The response headers. Cloudflare Pages reads this file from the root of the
// published site.
function writeHeaders() {
    const apiOrigin = readApiOrigin();
    const connectSource = apiOrigin ? `'${apiOrigin}'` : "https:";

    const content = `# Cloudflare Pages response headers
# The content security policy is generated during the build. The origin of
# the payment service is read from js/config.js, so that the browser allows
# the pages to reach it. Until that origin is configured, any https endpoint
# is allowed for the API calls.

/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: geolocation=(), microphone=(), camera=()
  Content-Security-Policy: default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; script-src 'self' 'unsafe-inline' https://js.stripe.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://code.jquery.com https://unpkg.com; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com; font-src 'self' https://cdnjs.cloudflare.com data:; img-src 'self' data: https:; connect-src 'self' ${connectSource}; frame-src https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com; form-action 'self'; upgrade-insecure-requests

/*.html
  Cache-Control: public, max-age=0, must-revalidate

/css/*
  Cache-Control: public, max-age=31536000, immutable

/js/*
  Cache-Control: public, max-age=31536000, immutable

/images/*
  Cache-Control: public, max-age=31536000, immutable

/favicon.ico
  Cache-Control: public, max-age=31536000, immutable
`;

    fs.writeFileSync(path.join(OUTPUT, '_headers'), content, 'utf-8');
    fileCount += 1;
    console.log(apiOrigin
        ? `The content security policy allows the payment service at ${apiOrigin}`
        : 'The payment service origin is not configured yet, any https endpoint is allowed for the API calls');
}

function build() {
    fs.rmSync(OUTPUT, { recursive: true, force: true });
    fs.mkdirSync(OUTPUT, { recursive: true });

    for (const page of PAGES) {
        const source = path.join(ROOT, page);
        if (!fs.existsSync(source)) {
            console.warn(`Skipping the missing page ${page}`);
            continue;
        }
        copyFile(source, path.join(OUTPUT, page));
    }

    for (const directory of ASSET_DIRECTORIES) {
        copyDirectory(path.join(ROOT, directory), path.join(OUTPUT, directory));
    }

    for (const file of ASSET_FILES) {
        const source = path.join(ROOT, file);
        if (fs.existsSync(source)) {
            copyFile(source, path.join(OUTPUT, file));
        } else {
            console.warn(`Skipping the missing asset ${file}`);
        }
    }

    writeHeaders();

    console.log(`Built ${fileCount} files into ${path.relative(ROOT, OUTPUT)}/`);
}

build();
