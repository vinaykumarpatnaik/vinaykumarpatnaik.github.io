# Vinay Kumar Patnaik

Personal site: https://vinaykumarpatnaik.com

Lead Software Engineer who designs and builds scalable systems, currently leading retail engineering at Alo Yoga.

## What is here
- `index.html` and `home.js`: the home page.
- `projects/<name>/`: one page for each project. The app demos live in `projects/<name>/app/`.
- `projects/shared.css`, `projects/apps.css` and `projects/fonts/`: what the project pages share.
- `projects/links.js`: keeps the address on the section being read. A home section has its own path, such as `/projects/` or `/experience/`; a section inside a project page is `/projects/price-upload/#how`. These work without the script too.
- `scripts/build-sections.mjs`: writes one copy of the home page for each of its sections. Run `node scripts/build-sections.mjs` after changing `index.html`; add `--check` to see whether the copies are up to date.

The site is static HTML, CSS and JavaScript, hosted on GitHub Pages. The only build step is the one above. There is no server and no request to any other site; every page with content carries a policy that enforces this. All demos run on made-up data.
