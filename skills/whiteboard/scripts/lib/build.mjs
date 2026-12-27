// A stamp of the code itself. The version number says which release this is, but a copy can change
// without it moving. So the scripts and the page are hashed: two copies with the same stamp are the
// same code. When the version is the same and the stamp is not, the copy whose files were written
// last is the newer one. Only a newer copy ever replaces a server that is running (see control.mjs).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const folders = [scripts, path.join(scripts, 'lib'), path.join(scripts, '..', 'assets')];

function stamp() {
  const hash = crypto.createHash('sha1');
  let built = 0;
  try {
    for (const dir of folders) for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name);
      const at = fs.statSync(file);
      if (!at.isFile() || !/\.(mjs|js|css|html|svg)$/.test(name)) continue;
      built = Math.max(built, Math.floor(at.mtimeMs));
      hash.update(name);
      hash.update(fs.readFileSync(file));
    }
  } catch { return { build: 'unknown', built: 0 }; } // a copy that cannot read itself never claims to be the newer one
  return { build: hash.digest('hex').slice(0, 12), built };
}

export const { build: BUILD, built: BUILT } = stamp();
