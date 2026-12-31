#!/usr/bin/env node
// Gives each section of the home page a path of its own, such as /projects/. GitHub Pages has no server, so each path is a copy
// of index.html with its own title, opened at that section. autofocus opens it there even without JavaScript.
// Usage: node scripts/build-sections.mjs [--check]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = p => fileURLToPath(new URL('../' + p, import.meta.url)), home = readFileSync(at('index.html'), 'utf8');
const once = (text, from, to) => { if (text.split(from).length !== 2) throw new Error('Expected exactly one: ' + from); return text.replace(from, () => to); };
const title = /<title>(.*?)<\/title>/.exec(home)[0], stale = [];
for (const [, id] of home.matchAll(/<(?:section|footer) id="([a-z-]+)"/g)) {
  const [heading, attributes, name] = new RegExp(`<h2([^>]*)>(?:(?!</h2>).)*</h2><a class="here" href="/${id}/" aria-label="Link to ([^"]+)"`).exec(home);
  let page = once(home, title, `<title>${name} — Vinay Kumar Patnaik</title>`);
  page = once(page, heading, heading.replace('<h2' + attributes, `<h2${attributes} tabindex="-1" autofocus`));
  const file = `${id}/index.html`;
  if (process.argv.includes('--check')) { if (!existsSync(at(file)) || readFileSync(at(file), 'utf8') !== page) stale.push(file); continue; }
  mkdirSync(at(id), { recursive: true }); writeFileSync(at(file), page); console.log(file);
}
if (stale.length) { console.error('Out of date: ' + stale.join(', ')); process.exit(1); }
