#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, mkdir, open, readFile, realpath, rename, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE = 'foundry-mcp-bridge';
const VERSION = '0.8.4';
const QUERIES = 'queries.js';
const ADAPTER = 'pf1-reborn-adapter.mjs';
const BACKUP = `${QUERIES}.pf1-reborn-0.8.4-original`;
const MARKER = '// PF1 Reborn MCP v1 adapter';
const PREVIOUS_ADAPTERS = [
  '7b34a5f3c5590b69853517d48904325796c5950c933c23800d045516d04e08ac',
  '9f7b4adafe234243fc7bdbbcd5ec033e6d723bbb34be3d42d155524405bd89fa',
  'ac04189ee5834fddb253b91435f5bef7a4b1a8474bce808f6a4e3852b02a2750',
  'f239e5808028df8ad1ef44a22adb4735bb01219699fa2a6bc581aa0b2739d637',
];
const LOCK = '.pf1-reborn-install.lock';
export const RELEASE = Object.freeze({
  'queries.js': '33253527acba6fb2f2e710e7888d2e24e03779f1ecb30274ce9e44cf511f140d',
  'data-access.js': '1db7f6e2fcb2a892126a6a164e4f3c371268c90ef4be30c3d29e064dd60e3823',
  'main.js': '169abb12ddc7793f9c8dbcb7d01484a50f28d79cc82c550384a4ed70cf43d6b0',
  'socket-bridge.js': '9fa70c3f199288097b5e766981a16531b5b479a799b19293925dcb01e5c6452d',
  'settings.js': '6de978bad8cdc1f27106822cb39f8bb085e42856c9d827b78b8332f4607c3a1a',
  'constants.js': 'b8acbaa6a835c96898fcdde75c9fa3f7048eab57c6825a4244a9e3556a000b59',
});

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const error = message => { throw new Error(message); };
const branch = route =>
  `            if (game.system?.id === 'pf1-reborn') return await routePf1(game, this.dataAccess, '${route}', data);\n`;
const edits = [
  ['getCharacterInfo', 'return await this.dataAccess.getCharacterInfo(identifier);'],
  ['getCharacterEntity', 'return await this.dataAccess.getCharacterEntity(data);'],
  ['searchCompendium', 'return await this.dataAccess.searchCompendium(data.query, data.packType, data.filters);'],
  ['listCreaturesByCriteria', 'const result = await this.dataAccess.listCreaturesByCriteria(data);',
    '            const result = game.system?.id === \'pf1-reborn\'\n' +
    '                ? await routePf1(game, this.dataAccess, \'listCreaturesByCriteria\', data)\n' +
    '                : await this.dataAccess.listCreaturesByCriteria(data);'],
  ['useItem', 'return await this.dataAccess.useItem({'],
  ['searchCharacterItems', 'return await this.dataAccess.searchCharacterItems({'],
];

export function patchQueries(source) {
  if (source.includes(MARKER)) error('queries.js already contains a PF1 Reborn adapter marker');
  let patched = `${MARKER}\nimport { routePf1 } from './${ADAPTER}';\n${source}`;
  for (const [route, call, replacement] of edits) {
    const anchor = `            ${call}\n`;
    if (patched.split(anchor).length !== 2) error(`unexpected query signature: ${route}`);
    patched = patched.replace(anchor, replacement ? `${replacement}\n` : branch(route) + anchor);
  }
  return patched;
}

export function verifyManifest(manifest) {
  if (manifest.id !== MODULE || manifest.version !== VERSION ||
      manifest.esmodules?.length !== 1 || manifest.esmodules[0] !== 'dist/main.js') {
    error(`target must be the ${MODULE} ${VERSION} module (dist/main.js)`);
  }
}

export function inspectQueries(current, backup, adapter, expectedAdapter, originalHash = RELEASE[QUERIES], previousHashes = PREVIOUS_ADAPTERS) {
  const pristine = hash(current) === originalHash;
  if (backup && hash(backup) !== originalHash) error('original backup checksum mismatch');
  const upgrade=adapter && !adapter.equals(expectedAdapter) && previousHashes.includes(hash(adapter));
  if (adapter && !upgrade && !adapter.equals(expectedAdapter)) error('installed adapter bytes differ; refusing to overwrite or delete');
  if (!pristine && !backup) error('queries.js checksum mismatch and no verified original backup');
  const original = backup ?? current;
  const patched = Buffer.from(patchQueries(original.toString('utf8')));
  if (!pristine && !current.equals(patched)) error('queries.js checksum mismatch: not the pinned original or exact patch');
  return {
    original, patched, pristine, upgrade,
    status: upgrade ? 'upgrade available' : pristine ? (adapter ? 'original queries with staged adapter' : 'pristine') :
      (adapter ? 'installed' : 'patched queries missing adapter'),
  };
}

async function regular(path, optional = false) {
  let stat;
  try {
    stat = await lstat(path);
  } catch (cause) {
    if (optional && cause.code === 'ENOENT') return null;
    throw cause;
  }
  if (!stat.isFile()) error(`not a regular file: ${path}`);
  return { bytes: await readFile(path), mode: stat.mode & 0o777 };
}

async function atomic(path, bytes, mode, replace = false) {
  const staging = join(dirname(path), `.${basename(path)}.${randomUUID()}.new`);
  const file = await open(staging, 'wx', mode);
  let moved = false;
  try {
    try {
      await file.chmod(mode);
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    if (replace) {
      await rename(staging, path);
      moved = true;
    } else await link(staging, path);
  } finally {
    if (!moved) await unlink(staging);
  }
}

async function operate(action, root, dist) {
  verifyManifest(JSON.parse((await regular(join(root, 'module.json'))).bytes.toString('utf8')));
  const installedFiles = await Promise.all(Object.entries(RELEASE).filter(([name]) => name !== QUERIES)
    .map(async ([name, digest]) => [name, hash((await regular(join(dist, name))).bytes) === digest]));
  for (const [name, matches] of installedFiles) {
    if (!matches) error(`dist/${name} checksum mismatch; refusing to modify this build`);
  }
  const queriesPath = join(dist, QUERIES), backupPath = join(dist, BACKUP), adapterPath = join(dist, ADAPTER);
  const [queries, backup, adapter, expected] = await Promise.all([
    regular(queriesPath), regular(backupPath, true), regular(adapterPath, true),
    readFile(new URL('./adapter.mjs', import.meta.url)),
  ]);
  const state = inspectQueries(queries.bytes, backup?.bytes, adapter?.bytes, expected);
  if (action === 'check') return state.status;
  if (action === 'install') {
    if (!backup) await atomic(backupPath, state.original, queries.mode);
    if (!adapter || state.upgrade) await atomic(adapterPath, expected, queries.mode, !!adapter);
    if (state.pristine) await atomic(queriesPath, state.patched, queries.mode, true);
    return 'installed';
  }
  if (!state.pristine) await atomic(queriesPath, state.original, backup.mode, true);
  if (adapter) await unlink(adapterPath);
  return 'pristine';
}

async function main([action, path, ...rest]) {
  if (!['check', 'install', 'restore'].includes(action) || !path || rest.length) {
    error('Usage: node install.mjs <check|install|restore> <isolated foundry-mcp-bridge directory>');
  }
  const root = await realpath(path);
  const dist = join(root, 'dist');
  if (!(await lstat(dist)).isDirectory()) error('dist must be a real directory, not a symlink');
  const state = await operate('check', root, dist);
  if (action === 'check') return state;
  const lock = join(dist, LOCK);
  try {
    await mkdir(lock);
  } catch (cause) {
    if (cause.code === 'EEXIST') error(`installer lock exists: ${lock}`);
    throw cause;
  }
  try {
    const expected = await operate(action, root, dist);
    if (await operate('check', root, dist) !== expected) error('could not verify the completed operation');
    return expected;
  } finally {
    await rmdir(lock);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(await main(process.argv.slice(2)));
  } catch (cause) {
    console.error(cause.message);
    process.exitCode = 1;
  }
}
