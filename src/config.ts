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
 * Configuration system.
 *
 * Handles model profiles, defaults, and config resolution.
 * Config is merged in order: defaults → global (~/.docmd-search) → project (_docmd-search) → CLI flags.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

/* ── Model Profiles ────────────────────────────────────────── */

/** Describes an available embedding model. */
export interface ModelProfile {
  /** Model identifier (used for download + config). */
  id: string;
  /** Human-readable name. */
  name: string;
  /** Output vector dimensionality (auto-detected at runtime for custom models). */
  dimensions: number;
  /** Pooling mode expected by the model architecture ('mean' or 'cls'). */
  pooling?: 'mean' | 'cls';
  /** Short description for the TUI wizard. */
  description: string;
  /** Approximate download size. */
  size: string;
  /** Whether this is the recommended default. */
  recommended: boolean;
  /** True when resolved dynamically for a user-supplied custom model ID. */
  custom?: boolean;
}

/**
 * Curated built-in embedding models.
 *
 * All models are loaded in Int8-quantised form (dtype: 'q8') which is
 * 4x smaller and 2-3x faster than fp32 with minimal quality loss.
 * Users can also bring any custom Hugging Face ONNX embedding model via
 * `--model <org/model>` or `plugins.search.model`.
 */
export const AVAILABLE_MODELS: ModelProfile[] = [
  {
    // ~22 MB quantized (q8). Snowflake Arctic Embed XS (CLS pooling).
    id: 'Snowflake/snowflake-arctic-embed-xs',
    name: 'Arctic Embed XS (English)',
    dimensions: 384,
    pooling: 'cls',
    description: 'Fastest (~22 MB). English technical retrieval. Best default for EN docs.',
    size: '~22 MB',
    recommended: true,
  },
  {
    // ~93 MB quantized (q8). IBM Granite 97M Multilingual R2 (CLS pooling, 32k context).
    id: 'onnx-community/granite-embedding-97m-multilingual-r2-ONNX',
    name: 'Granite 97M Multilingual R2',
    dimensions: 384,
    pooling: 'cls',
    description: 'Multilingual (200+ langs, 52 enhanced + code, 32k ctx). Best for i18n docs.',
    size: '~93 MB',
    recommended: false,
  },
];

/**
 * Legacy model profiles preserved for backwards compatibility with existing
 * docmd.config.json files and older indexes.
 */
export const LEGACY_MODEL_PROFILES: ModelProfile[] = [
  {
    id: 'Xenova/all-MiniLM-L6-v2',
    name: 'MiniLM L6 v2 (English, Legacy)',
    dimensions: 384,
    pooling: 'mean',
    description: 'Legacy English model (~22 MB). Still supported for existing configs.',
    size: '~22 MB',
    recommended: false,
  },
  {
    id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2',
    name: 'Multilingual MiniLM L12 v2 (Legacy)',
    dimensions: 384,
    pooling: 'mean',
    description: 'Legacy multilingual model (50+ langs, ~118 MB).',
    size: '~118 MB',
    recommended: false,
  },
  {
    id: 'Xenova/multilingual-e5-small',
    name: 'Multilingual E5 Small (Legacy)',
    dimensions: 384,
    pooling: 'mean',
    description: 'Legacy multilingual model (100+ langs, ~113 MB).',
    size: '~113 MB',
    recommended: false,
  },
  {
    id: 'Xenova/paraphrase-multilingual-mpnet-base-v2',
    name: 'Multilingual MPNet Base v2 (Legacy)',
    dimensions: 768,
    pooling: 'mean',
    description: 'Legacy multilingual model (50+ langs, 768d, ~270 MB).',
    size: '~270 MB',
    recommended: false,
  },
];

function isValidCustomModelId(modelId: string): boolean {
  const s = modelId.trim();
  if (!s || /\s/.test(s)) return false;
  // Standard Hugging Face repo id ("org/model-name") or local directory path
  return /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(s) || s.startsWith('./') || s.startsWith('../') || s.startsWith('/');
}

/**
 * Resolve a model profile by ID.
 *  1. Matches curated `AVAILABLE_MODELS`
 *  2. Matches `LEGACY_MODEL_PROFILES` (100% backwards-compatible)
 *  3. Accepts any valid custom Hugging Face ONNX model ID or local path (BYOM)
 *  4. Falls back to the default recommended model only for empty/invalid input
 */
export function getModelProfile(modelId: string): ModelProfile {
  if (typeof modelId !== 'string' || !modelId.trim()) {
    return getDefaultModel();
  }
  const trimmed = modelId.trim();
  const known =
    AVAILABLE_MODELS.find(m => m.id === trimmed) ??
    LEGACY_MODEL_PROFILES.find(m => m.id === trimmed);
  if (known) return known;

  if (isValidCustomModelId(trimmed)) {
    return {
      id: trimmed,
      name: trimmed,
      dimensions: 384,
      pooling: 'mean',
      description: 'Custom Hugging Face ONNX / local embedding model (BYOM).',
      size: 'custom',
      recommended: false,
      custom: true,
    };
  }

  return getDefaultModel();
}

/** Get the default (recommended) model profile. */
export function getDefaultModel(): ModelProfile {
  return AVAILABLE_MODELS.find(m => m.recommended)!;
}

/* ── Search Configuration ──────────────────────────────────── */

/** Full configuration for docmd-search. */
export interface SearchConfig {
  /** Embedding model identifier. */
  model: string;
  /** Max tokens per chunk (default: 256). */
  chunkSize: number;
  /** Chunk overlap in tokens (default: 32). */
  chunkOverlap: number;
  /** Glob patterns to include. */
  include: string[];
  /** Glob patterns to exclude. */
  exclude: string[];
  /** Output directory name (relative to root, default: '_docmd-search'). */
  outDir: string;
  /** Enable incremental indexing (default: true). */
  incremental: boolean;
  /** Max search results to return (default: 10). */
  topK: number;
}

/** Default exclude patterns — common build/cache/system directories. */
const DEFAULT_EXCLUDE = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/site/**',
  '**/.git/**',
  '**/_docmd-search/**',
  '**/.cache/**',
  '**/.next/**',
  '**/.nuxt/**',
  '**/coverage/**',
  '**/.svn/**',
  '**/.hg/**',
  '**/vendor/**',
];

/** Default configuration values. */
export const DEFAULT_CONFIG: SearchConfig = {
  model: getDefaultModel().id,
  chunkSize: 256,
  chunkOverlap: 32,
  include: ['**/*.md', '**/*.txt', '**/*.html'],
  exclude: DEFAULT_EXCLUDE,
  outDir: '_docmd-search',
  incremental: true,
  topK: 10,
};

/* ── Global Configuration (~/.docmd-search/) ───────────────── */

/** Shape of the persisted global config file. */
export interface GlobalConfig {
  /** Selected model identifier. */
  model: string;
  /** Whether the first-run wizard has been completed. */
  wizardCompleted: boolean;
}

const GLOBAL_DIR = join(homedir(), '.docmd-search');
const GLOBAL_CONFIG_FILE = join(GLOBAL_DIR, 'config.json');

/** Ensure the global config directory exists. */
async function ensureGlobalDir(): Promise<void> {
  await mkdir(GLOBAL_DIR, { recursive: true });
}

/** Load global configuration. Returns null if no config exists yet. */
export async function loadGlobalConfig(): Promise<GlobalConfig | null> {
  try {
    const raw = await readFile(GLOBAL_CONFIG_FILE, 'utf-8');
    return JSON.parse(raw) as GlobalConfig;
  } catch {
    return null;
  }
}

/** Save global configuration. Creates the directory if needed. */
export async function saveGlobalConfig(config: GlobalConfig): Promise<void> {
  await ensureGlobalDir();
  await writeFile(GLOBAL_CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
}

/** Check if the first-run wizard has been completed. */
export async function isWizardCompleted(): Promise<boolean> {
  const config = await loadGlobalConfig();
  return config?.wizardCompleted === true;
}

/** Get the global config directory path. */
export function getGlobalDir(): string {
  return GLOBAL_DIR;
}

/* ── Project Configuration (_docmd-search/config.json) ─────── */

/** Load per-project configuration overrides. Returns null if none. */
export async function loadProjectConfig(rootDir: string): Promise<Partial<SearchConfig> | null> {
  try {
    const configPath = join(rootDir, '_docmd-search', 'config.json');
    const raw = await readFile(configPath, 'utf-8');
    return JSON.parse(raw) as Partial<SearchConfig>;
  } catch {
    return null;
  }
}

/* ── Config Resolution ─────────────────────────────────────── */

/**
 * Resolve the final search configuration by merging layers:
 *   defaults → global config → project config → CLI overrides
 *
 * @param rootDir - Project root directory (for loading project config)
 * @param overrides - CLI flags or programmatic overrides
 */
export async function resolveConfig(
  rootDir?: string,
  overrides?: Partial<SearchConfig>
): Promise<SearchConfig> {
  // Start with defaults
  const config = { ...DEFAULT_CONFIG };

  // Layer 2: Global config (model selection from wizard)
  const global = await loadGlobalConfig();
  if (global?.model) {
    config.model = global.model;
  }

  // Layer 3: Project config (per-project overrides)
  if (rootDir) {
    const project = await loadProjectConfig(rootDir);
    if (project) {
      Object.assign(config, project);
    }
  }

  // Layer 4: CLI overrides (highest priority)
  if (overrides) {
    Object.assign(config, overrides);
  }

  return config;
}