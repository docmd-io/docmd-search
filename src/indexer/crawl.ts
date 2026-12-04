/**
 * --------------------------------------------------------------------
 * docmd-search : offline semantic search for docs, zero-config.
 *
 * @package     docmd-search (and ecosystem)
 * @website     https://docmd.io/search
 * @repository  https://github.com/docmd-io/docmd-search
 * @license     MIT
 * @copyright   Copyright (c) 2026-present docmd.io
 *
 * [docmd-source] - Please do not remove this header.
 * --------------------------------------------------------------------
 */

import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';

/** Pre-compile a minimal glob (`**` and `*`) into a RegExp once per crawl. */
function compileSimpleGlob(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, '/');
  const regex = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '§§')
    .replace(/\*/g, '[^/]*')
    .replace(/§§\//g, '(.*/)?')
    .replace(/§§/g, '.*');
  return new RegExp(`^${regex}$`);
}

/** Crawl a directory in parallel and return deterministically sorted matching file paths. */
export async function crawl(
  rootDir: string,
  include: string[],
  exclude: string[]
): Promise<string[]> {
  const results: string[] = [];
  const includeRes = include.map(compileSimpleGlob);
  const excludeRes = exclude.map(compileSimpleGlob);

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    const subdirs: Promise<void>[] = [];

    for (const entry of entries) {
      // Skip symlinks to prevent circular traversal loops and external escapes
      if (entry.isSymbolicLink()) continue;

      const fullPath = join(dir, entry.name);
      const rel = relative(rootDir, fullPath).replace(/\\/g, '/');

      if (excludeRes.some((re) => re.test(rel))) continue;

      if (entry.isDirectory()) {
        // Also prune directories matching `**/dir/**` prefixes like `**/node_modules/**`
        const relWithSlash = `${rel}/`;
        if (excludeRes.some((re) => re.test(relWithSlash))) continue;
        subdirs.push(walk(fullPath));
      } else if (entry.isFile() && includeRes.some((re) => re.test(rel))) {
        results.push(fullPath);
      }
    }

    if (subdirs.length > 0) {
      await Promise.all(subdirs);
    }
  }

  await walk(rootDir);
  results.sort();
  return results;
}
