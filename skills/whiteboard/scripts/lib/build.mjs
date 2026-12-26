// A stamp of the code itself. The version number says which release this is, but a copy can change
// without it moving, and a server left running from the older copy would go on answering with the
// old rules and the old page. So the scripts and the page are hashed, and a server whose stamp is
// not this one's is replaced.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const folders = [scripts, path.join(scripts, 'lib'), path.join(scripts, '..', 'assets')];

function stamp() {
  const hash = crypto.createHash('sha1');
  try {
    for (const dir of folders) for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name);
      if (!fs.statSync(file).isFile() || !/\.(mjs|js|css|html|svg)$/.test(name)) continue;
      hash.update(name);
      hash.update(fs.readFileSync(file));
    }
  } catch { return 'unknown'; } // a copy that cannot read itself is treated as its own build
  return hash.digest('hex').slice(0, 12);
}

export const BUILD = stamp();
