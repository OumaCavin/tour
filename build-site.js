#!/usr/bin/env node
// Assemble the static site into the dist directory for the Vercel deployment.
//
// Only the files a browser actually requests are published. The backend
// source, the documentation, the deployment configuration and the image
// folders that nothing references stay out of the public site.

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

    console.log(`Built ${fileCount} files into ${path.relative(ROOT, OUTPUT)}/`);
}

build();
