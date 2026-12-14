#!/usr/bin/env node
// Check that every local file the built site references actually exists.
//
// The build runs this before the site is published, so a broken link or a
// missing image never reaches the live site.

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUTPUT = path.join(ROOT, 'dist');

const REFERENCE_PATTERN = /(?:href|src)\s*=\s*["']([^"']+)["']/gi;
const CSS_URL_PATTERN = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;

const problems = [];

function isExternal(reference) {
    return /^(https?:|\/\/|mailto:|tel:|data:|javascript:|#)/i.test(reference);
}

function checkReference(page, reference) {
    if (!reference || isExternal(reference)) {
        return;
    }

    const clean = reference.split('#')[0].split('?')[0];
    if (!clean) {
        return;
    }

    const target = path.resolve(path.dirname(path.join(OUTPUT, page)), clean);
    if (!target.startsWith(OUTPUT)) {
        problems.push(`${page} points outside the site: ${reference}`);
        return;
    }
    if (!fs.existsSync(target)) {
        problems.push(`${page} points at a missing file: ${reference}`);
    }
}

function checkPage(page) {
    const content = fs.readFileSync(path.join(OUTPUT, page), encoding='utf-8');
    let match;
    REFERENCE_PATTERN.lastIndex = 0;
    while ((match = REFERENCE_PATTERN.exec(content)) !== null) {
        checkReference(page, match[1]);
    }
}

function checkStylesheet(file) {
    const content = fs.readFileSync(file, encoding='utf-8');
    const page = path.relative(OUTPUT, file);
    let match;
    CSS_URL_PATTERN.lastIndex = 0;
    while ((match = CSS_URL_PATTERN.exec(content)) !== null) {
        checkReference(page, match[1]);
    }
}

function main() {
    if (!fs.existsSync(OUTPUT)) {
        console.error('The dist directory is missing, run the build first.');
        process.exit(1);
    }

    const pages = fs.readdirSync(OUTPUT).filter((name) => name.endsWith('.html'));
    for (const page of pages) {
        checkPage(page);
    }

    const cssDirectory = path.join(OUTPUT, 'css');
    if (fs.existsSync(cssDirectory)) {
        for (const name of fs.readdirSync(cssDirectory)) {
            if (name.endsWith('.css')) {
                checkStylesheet(path.join(cssDirectory, name));
            }
        }
    }

    if (problems.length > 0) {
        console.error(`Found ${problems.length} broken references in the built site:`);
        for (const problem of problems) {
            console.error(`  - ${problem}`);
        }
        process.exit(1);
    }

    console.log(`All references in the built site resolve (${pages.length} pages checked).`);
}

main();
