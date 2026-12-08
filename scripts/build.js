// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// npm run build: the plugin's package, dist/<id>-<version>.thatch, a zip
// with thatch-plugin.json at its root, the code its main names and what
// that imports (src/), its skills for Claude (skills/), and the licence.
// It refuses a manifest whose version is not package.json's, whose main
// is not in the package, or whose skills break Thatch's rules (Thatch
// 0.4, skills.rs): text only (.md, .json, .yaml, .yml), nothing
// executable, a SKILL.md with name and description, at most 256 KB a
// skill and 1 MB together.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip } from './zip.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// files are what the package holds: [{ name, data }], sorted.
export function files(root = ROOT) {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'thatch-plugin.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (m.version !== pkg.version) throw new Error(`thatch-plugin.json's version ${m.version} is not package.json's ${pkg.version}`);
  const out = [{ name: 'thatch-plugin.json', data: fs.readFileSync(path.join(root, 'thatch-plugin.json')) }];
  for (const f of ['LICENSE', 'README.md']) if (fs.existsSync(path.join(root, f))) out.push({ name: f, data: fs.readFileSync(path.join(root, f)) });
  const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((d) => {
    const rel = `${dir}/${d.name}`;
    if (d.isDirectory()) return walk(rel);
    return /\.(js|css|svg|png|json)$/.test(d.name) && !/\.test\.js$/.test(d.name) ? [{ name: rel, data: fs.readFileSync(path.join(root, rel)) }] : [];
  });
  out.push(...walk('src'));
  out.push(...skillFiles(root, m));
  if (m.main && !out.some((f) => f.name === m.main)) throw new Error(`main ${m.main} is not in the package`);
  // In code point order, not the locale's: the same anywhere.
  const order = (a, b) => (a.name === 'thatch-plugin.json' ? -1 : b.name === 'thatch-plugin.json' ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return { manifest: m, files: out.sort(order) };
}

export const MAX_SKILL = 256 * 1024;
export const MAX_SKILLS = 1024 * 1024;

// frontmatter is a SKILL.md's name and description, or null.
export function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!m) return null;
  const get = (k) => { const r = new RegExp(`^${k}:[ \t]*(.+)$`, 'm').exec(m[1]); return r ? r[1].trim().replace(/^(['"])(.*)\1$/, '$2') : ''; };
  const name = get('name');
  const description = get('description');
  return name && description ? { name, description } : null;
}

// skillFiles are the files of the manifest's skills, checked.
export function skillFiles(root, m) {
  const out = [];
  let total = 0;
  for (const s of (m.contributions && m.contributions.skills) || []) {
    const dir = s.path.replace(/\/+$/, '');
    if (!/^skills\/[a-z0-9-]+$/.test(dir)) throw new Error(`the skill ${s.id}: ${s.path} is not a folder skills/<name>`);
    const walk = (rel) => fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap((d) => {
      const r = `${rel}/${d.name}`;
      if (d.isDirectory()) return walk(r);
      if (!d.isFile()) throw new Error(`the skill ${s.id}: ${r} is not a file`);
      if (!/\.(md|json|ya?ml)$/.test(d.name)) throw new Error(`the skill ${s.id}: ${r} is not a text file a skill may have (.md, .json, .yaml)`);
      if (fs.statSync(path.join(root, r)).mode & 0o111) throw new Error(`the skill ${s.id}: ${r} is executable`);
      const data = fs.readFileSync(path.join(root, r));
      if (data.includes(0) || data.toString('utf8') !== new TextDecoder().decode(data)) throw new Error(`the skill ${s.id}: ${r} is not UTF-8 text`);
      return [{ name: r, data }];
    });
    const files = walk(dir);
    const size = files.reduce((n, f) => n + f.data.length, 0);
    if (size > MAX_SKILL) throw new Error(`the skill ${s.id} is larger than ${MAX_SKILL / 1024} KB`);
    total += size;
    const md = files.find((f) => f.name === `${dir}/SKILL.md`);
    if (!md || !frontmatter(md.data.toString('utf8'))) throw new Error(`the skill ${s.id} has no ${dir}/SKILL.md with name and description`);
    out.push(...files);
  }
  if (total > MAX_SKILLS) throw new Error(`the skills are larger than ${MAX_SKILLS / 1024} KB together`);
  return out;
}

export function build(root = ROOT, outDir = path.join(root, 'dist')) {
  const { manifest, files: fs_ } = files(root);
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${manifest.id}-${manifest.version}.thatch`);
  fs.writeFileSync(out, zip(fs_));
  return { out, count: fs_.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { out, count } = build();
  const sum = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
  console.log(`${path.relative(process.cwd(), out)}: ${count} files, ${fs.statSync(out).size} bytes, SHA-256 ${sum}`);
}
