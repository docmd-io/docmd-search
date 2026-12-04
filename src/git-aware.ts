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

/**
 * Git-Aware Incremental Indexing.
 *
 * Combines `git -c core.quotepath=false status --porcelain -z` (for instant
 * working-tree awareness including Unicode & renamed paths) with batched
 * parallel `stat` checks against manifest `mtime` + `size` (catching committed
 * or pulled changes cleanly).
 */

import { stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const STAT_BATCH_SIZE = 64;

/**
 * Check if a directory is a git repository.
 */
export async function isGitRepo(dir: string): Promise<boolean> {
  return existsSync(join(dir, '.git'));
}

/**
 * Get list of changed files using git status (`-z` NUL-delimited, unquoted UTF-8).
 * Returns relative POSIX paths from the repository root.
 */
export async function getChangedFilesFromGit(
  repoDir: string
): Promise<Set<string>> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['-c', 'core.quotepath=false', 'status', '--porcelain', '-z'],
      { cwd: repoDir, maxBuffer: 16 * 1024 * 1024 }
    );

    const changed = new Set<string>();
    const entries = stdout.split('\0');

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || entry.length < 4) continue;

      const x = entry[0];
      const y = entry[1];
      const filePath = entry.slice(3).replace(/\\/g, '/');

      // In `-z` format, renames/copies (`R` or `C`) emit `XY new_path\0old_path\0`
      if (x === 'R' || x === 'C') {
        i++; // skip old_path token
      }

      // Skip deleted files
      if (x === 'D' || y === 'D') continue;

      if (filePath) {
        changed.add(filePath);
      }
    }

    return changed;
  } catch {
    return new Set();
  }
}

/**
 * Get list of changed files using batched parallel mtime + size comparison.
 */
export async function getChangedFilesFromMtime(
  rootDir: string,
  filePaths: string[],
  existingFiles: Record<string, { mtime: number; size: number }>
): Promise<string[]> {
  const changed: string[] = [];

  for (let i = 0; i < filePaths.length; i += STAT_BATCH_SIZE) {
    const batch = filePaths.slice(i, i + STAT_BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (fp) => {
        const rel = relative(rootDir, fp).replace(/\\/g, '/');
        const existing = existingFiles[rel];
        try {
          const fileInfo = await stat(fp);
          if (
            !existing ||
            existing.mtime !== fileInfo.mtimeMs ||
            existing.size !== fileInfo.size
          ) {
            return fp;
          }
          return null;
        } catch {
          return null;
        }
      })
    );
    for (const hit of batchResults) {
      if (hit) changed.push(hit);
    }
  }

  return changed;
}

/**
 * Detect changed files using git working-tree status + manifest mtime/size verification.
 */
export async function detectChangedFiles(
  rootDir: string,
  filePaths: string[],
  existingFiles: Record<string, { mtime: number; size: number }>
): Promise<string[]> {
  const fileSet = new Set(filePaths);
  const changedSet = new Set<string>();

  const [gitRepo, mtimeChanged] = await Promise.all([
    isGitRepo(rootDir),
    getChangedFilesFromMtime(rootDir, filePaths, existingFiles),
  ]);

  for (const fp of mtimeChanged) {
    changedSet.add(fp);
  }

  if (gitRepo) {
    const gitChanged = await getChangedFilesFromGit(rootDir);
    for (const relPath of gitChanged) {
      const absPath = join(rootDir, relPath);
      if (fileSet.has(absPath)) {
        changedSet.add(absPath);
      }
    }
  }

  return Array.from(changedSet);
}

/**
 * Get the detection method being used.
 */
export async function getDetectionMethod(rootDir: string): Promise<string> {
  if (await isGitRepo(rootDir)) {
    return 'git-aware';
  }
  return 'mtime-based';
}
