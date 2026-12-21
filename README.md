<div align="center">

  <h1>docmd-search</h1>

  <p>
    <b>Offline hybrid BM25 and semantic vector search for documentation and static sites.</b><br/>
    Local embeddings at build time, instant in-browser ranking, and zero external API calls.
  </p>

  <p>
    <a href="https://www.npmjs.com/package/docmd-search"><img src="https://img.shields.io/npm/v/docmd-search.svg?style=flat-square&color=CB3837" alt="npm version"></a>
    <a href="https://www.npmjs.com/package/docmd-search?activeTab=versions"><img src="https://img.shields.io/npm/dm/docmd-search.svg?style=flat-square&color=38bd24" alt="monthly downloads"></a>
    <a href="https://github.com/docmd-io/docmd-search"><img src="https://img.shields.io/github/stars/docmd-io/docmd-search?style=flat-square&logo=github" alt="GitHub stars"></a>
    <a href="https://github.com/docmd-io/docmd-search/blob/main/LICENSE"><img src="https://img.shields.io/github/license/docmd-io/docmd-search.svg?style=flat-square&color=A31F34" alt="MIT licence"></a>
  </p>

  <p><b>
    <a href="https://docs.docmd.io/search/">Documentation</a> &nbsp;•&nbsp;
    <a href="https://www.npmjs.com/package/docmd-search">npm</a> &nbsp;•&nbsp;
    <a href="https://github.com/docmd-io/docmd-search/issues">Issues</a>
  </b></p>

</div>

## Install

```bash
npm install docmd-search
```

Or run the CLI directly against any folder of Markdown files:

```bash
npx docmd-search ./docs
```

## Quick Start

```bash
# Index a folder and launch interactive terminal search
npx docmd-search ./docs

# Index using the built-in multilingual model (200+ languages + code)
npx docmd-search ./docs --model onnx-community/granite-embedding-97m-multilingual-r2-ONNX

# Bring your own Hugging Face ONNX embedding model for a specific language
npx docmd-search ./docs --model Xenova/bge-small-zh-v1.5
```

## Built-in Models & Custom Models (BYOM)

| Option | Model ID | Size (`q8`) | Best For |
| :--- | :--- | :--- | :--- |
| **English (Default)** | `Snowflake/snowflake-arctic-embed-xs` | `~22 MB` | Fast English technical documentation |
| **Multilingual + Code** | `onnx-community/granite-embedding-97m-multilingual-r2-ONNX` | `~93 MB` | Multilingual docs (200+ langs, 52 enhanced + code, 32k context) |
| **Bring Your Own** | Any Hugging Face ONNX repo ID or local path | Custom | Regional / domain-specific models (`--model` or `plugins.search.model`) |

Older models (`Xenova/all-MiniLM-L6-v2`, `Xenova/paraphrase-multilingual-MiniLM-L12-v2`, `Xenova/multilingual-e5-small`, `Xenova/paraphrase-multilingual-mpnet-base-v2`) remain fully supported for backwards compatibility.

## Capabilities

* **Offline by default:** Compiles local BM25 and Int8 quantised vector indexes with no cloud crawlers, API keys, or query telemetry.
* **Lightweight browser client:** Runs hybrid semantic and keyword ranking in the browser with sub-millisecond queries and zero client-side ML weights.
* **Curated & bring-your-own models:** Ships two compact `q8` ONNX defaults (English + Multilingual) and auto-detects dimensions for any custom Hugging Face ONNX model.
* **CLI and programmatic API:** Works standalone on any static site or Markdown directory, as well as inside build pipelines.

**[Read the full docmd-search documentation →](https://docs.docmd.io/search/)**

## Ecosystem

`docmd-search` is an independent library usable with any site or framework, maintained as part of the [docmd](https://github.com/docmd-io/docmd) ecosystem.

## Licence

MIT Licence. See [LICENSE](https://github.com/docmd-io/docmd-search/blob/main/LICENSE) for details.