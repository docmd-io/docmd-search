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

import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import type { Chunk } from '../types.js';
import { runTask } from '../engine.js';

/** Split documents into overlapping chunks by approximate token count. */
export async function chunkDocuments(
  files: string[],
  rootDir: string,
  chunkSize: number,
  chunkOverlap: number
): Promise<Chunk[]> {
  if (files.length === 0) return [];

  const chunks: Chunk[] = [];
  const READ_BATCH_SIZE = 64;

  for (let i = 0; i < files.length; i += READ_BATCH_SIZE) {
    const slice = files.slice(i, i + READ_BATCH_SIZE);
    const documents = await Promise.all(
      slice.map(async (file) => ({
        file: relative(rootDir, file),
        text: await readFile(file, 'utf-8'),
      }))
    );

    // Try single-call batch chunking across the active engine first
    const batchChunks = await runTask<Chunk[]>('search:chunkBatch', {
      documents,
      chunkSize,
      chunkOverlap,
    });

    if (batchChunks && batchChunks.length > 0) {
      chunks.push(...batchChunks);
      continue;
    }

    // Fallback to per-document engine chunking or inline JS
    for (const doc of documents) {
      const engineChunks = await runTask<Chunk[]>('search:chunk', {
        text: doc.text,
        file: doc.file,
        chunkSize,
        chunkOverlap,
      });

      if (engineChunks && engineChunks.length > 0) {
        chunks.push(...engineChunks);
      } else {
        chunks.push(...chunkText(doc.text, doc.file, chunkSize, chunkOverlap));
      }
    }
  }

  return chunks;
}

/** Chunk a single document's text. Splits on headings first, then by size. */
function chunkText(
  text: string,
  file: string,
  maxTokens: number,
  overlap: number
): Chunk[] {
  const chunks: Chunk[] = [];

  // Split by markdown headings
  const sections = text.split(/^(#{1,6}\s+.+)$/m);
  let currentHeading: string | undefined;
  let buffer = '';
  let byteOffset = 0;

  for (const section of sections) {
    if (/^#{1,6}\s+/.test(section)) {
      // Flush previous buffer
      if (buffer.trim()) {
        chunks.push(...splitBySize(buffer, file, currentHeading, byteOffset, maxTokens, overlap));
      }
      currentHeading = section.replace(/^#+\s+/, '').trim();
      byteOffset += Buffer.byteLength(buffer, 'utf-8');
      buffer = '';
    } else {
      buffer += section;
    }
  }

  // Flush remaining
  if (buffer.trim()) {
    chunks.push(...splitBySize(buffer, file, currentHeading, byteOffset, maxTokens, overlap));
  }

  return chunks;
}

/** Split text into chunks of ~maxTokens words with overlap. */
function splitBySize(
  text: string,
  file: string,
  heading: string | undefined,
  startOffset: number,
  maxTokens: number,
  overlap: number
): Chunk[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= maxTokens) {
    return [{
      file,
      heading,
      text: text.trim(),
      range: [startOffset, startOffset + Buffer.byteLength(text, 'utf-8')],
    }];
  }

  const chunks: Chunk[] = [];
  let i = 0;
  while (i < words.length) {
    const slice = words.slice(i, i + maxTokens).join(' ');
    chunks.push({
      file,
      heading,
      text: slice,
      range: [startOffset, startOffset + Buffer.byteLength(slice, 'utf-8')],
    });
    i += maxTokens - overlap;
  }
  return chunks;
}
