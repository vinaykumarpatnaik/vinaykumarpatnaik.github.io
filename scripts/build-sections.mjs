#!/usr/bin/env node
// Gives each section of the home page and of every project page a path of its own, such as /projects/ or /projects/price-upload/how/.
// GitHub Pages has no server, so each path is a copy of its page with its own title, opened at that section. autofocus opens it
// there even without JavaScript. The life dashboard demo gets a folder for each of its pages in the same way.
// Usage: node scripts/build-sections.mjs [--check]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const at = p => fileURLToPath(new URL('../' + p, import.meta.url)), read = p => readFileSync(at(p), 'utf8');
const once = (text, from, to) => { if (text.split(from).length !== 2) throw new Error('Expected exactly one: ' + from); return text.replace(from, () => to); };
const check = process.argv.includes('--check'), stale = [];
function put(file, page) {
  if (check) { if (!existsSync(at(file)) || read(file) !== page) stale.push(file); return; }
  mkdirSync(dirname(at(file)), { recursive: true }); writeFileSync(at(file), page); console.log(file);
}

function sections(source) {
  const page = read(source), [, title] = /<title>(.*?)<\/title>/.exec(page), home = source === 'index.html', ids = new Set();
  if (/href="[^"]*#/.test(page)) throw new Error('An address with # in ' + source);
  for (const [, tag, attributes, path, name] of page.matchAll(/<(h[23])([^>]*)>(?:(?!<\/h[23]>).)*<\/h[23]><a class="here" href="([^"]+)" aria-label="Link to ([^"]+)"/g)) {
    const id = path.split('/').at(-2), folder = home ? path : '/' + dirname(source) + '/' + id + '/';
    if (path !== folder || ids.has(path) || !page.includes(` id="${id}"`)) throw new Error('A link that leads nowhere: ' + path);
    ids.add(path);
    const opening = `<${tag}${attributes}>`, link = `<a class="here" href="${path}"`, end = page.indexOf(link), start = page.lastIndexOf(opening, end);
    const opened = page.slice(0, start) + `<${tag}${attributes} tabindex="-1" autofocus>` + page.slice(start + opening.length);
    put(path.slice(1) + 'index.html', once(opened, `<title>${title}</title>`, `<title>${home ? name + ' — Vinay Kumar Patnaik' : name + ', ' + title}</title>`));
  }
  if (!ids.size) throw new Error('No sections in ' + source);
}
sections('index.html');
for (const d of readdirSync(at('projects'), { withFileTypes: true })) if (d.isDirectory() && existsSync(at(`projects/${d.name}/index.html`)) && read(`projects/${d.name}/index.html`).includes('class="here"') && read(`projects/${d.name}/index.html`).includes(`<link rel="canonical" href="https://vinaykumarpatnaik.com/projects/${d.name}/">`)) sections(`projects/${d.name}/index.html`);

const demo = 'projects/life-dashboard/app/';
for (const name of ['today', 'goals', 'money', 'wheel', 'year', 'settings'])
  put(`${demo}${name}/index.html`, read(demo + 'index.html').replace(/ (href|src)="(?![/#]|https?:)([^"]*)"/g, ' $1="../$2"'));
if (stale.length) { console.error('Out of date: ' + stale.join(', ')); process.exit(1); }
