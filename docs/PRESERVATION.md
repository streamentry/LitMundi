# Preservation and independent restoration

The thousand-year aspiration is a constraint on formats, rights and stewardship, not a guarantee. The corpus must remain usable when its framework, hosting account or domain disappears.

## What the archive contains

Run the producer commands from a validated checkout:

```sh
npm ci
npm run export
npm run verify:archive
```

The export creates `dist-archive/` and a deterministic `dist-archive.zip`. For identical inputs, archive member order, timestamps and bytes are repeatable. The export contains:

| Component | Purpose |
| --- | --- |
| `corpus/` | Canonical UTF-8 NFC text, identities, structures, alignments, source checks, rights and review history |
| `research/` | Translation Gap Atlas, evidence and schema |
| `docs/`, `GOVERNANCE.md`, `CONTRIBUTING.md`, `LICENSE` | Interpretation, stewardship and software/documentation terms |
| `exports/` | JSON, TXT, TSV and EPUB for published editions of public works |
| `review-packets/` | Clearly labelled original/draft comparison packets and unfilled review templates |
| `rights-manifest.json` | Per-edition rights, provenance, attribution and publication state |
| `manifest.json` | Exact file inventory, byte lengths and SHA-256 for every payload file |
| `manifest.sha256` | SHA-256 of the manifest itself |
| `restore.py`, `README.txt` | Independent recovery instructions and executable restorer |

This is an **editorial snapshot**. It includes unpublished drafts and historical assessments for preservation and review. Inclusion does not imply a blanket license or satisfaction of the literary release gate; each edition's rights metadata controls lawful reuse. Portable publication exports and the restored reading site exclude drafts, withdrawn editions and demonstrations. AI-reviewed publications retain their policy, score, model/evidence references and AI disclosure in exported and restored formats. Read `rights-manifest.json` before reuse.

Titles travel with each edition. Portable JSON and the rights manifest record `title` and `original_title`; TSV has the same columns, filled in on its first passage row, so importers should read columns by their headers. TXT starts with the edition title, and EPUB uses it in its title metadata, headings and navigation while preserving the original title in source attribution. The canonical `work.title`, work/edition IDs and URLs are unchanged.

Portable JSON additionally records `canonical_url` and a `source` object with the
exact source edition identity, bibliography, canonical reader URL, witness URL and
catalog URL. Existing fields and content hashes remain available. TXT and EPUB
carry the same citation chain and retain translation-process notes under a separate
edition-provenance label. EPUB navigation and rights/provenance text are marked as
English; literary text, titles and translation labels retain their actual language.

The existing EPUB `dcterms:modified` value derives from the recorded provenance
retrieval date. It is not a reliable timestamp for later package-metadata edits;
use the release revision and download manifest for identifying the exact export.

TSV keeps its existing columns and appends `canonical_url`, `source_edition_id`,
`source_canonical_url`, `source_catalog_url` and `edition_provenance`. The existing
`source_citation` now identifies the actual original bibliography, and `source_url`
is a witness URL (or empty), never a bare edition identifier. Read columns by name.

Every TSV row carries `work_id`, `edition_id`, `language`, `author`,
`translator`, `review_status`, `license`, `passage_id`, `text` and
`canonical_url`. The other columns describe the whole edition,
so only the first passage row fills them in. On later rows, a blank cell in any
column except `text` means "same as the first passage row"; if that cell is blank
too, nothing is recorded. Before sorting, filtering, splitting or combining files,
copy those values down within each file, because the first row holds the source,
review evidence and rights basis. TSV files exported before this change (December 2026) repeat
every value on every row, and the same rule reads them correctly. Column names,
order and escaping are unchanged.

The standalone restorer uses the edition title in HTML, TXT and the library index. For older archives without `edition.title`, it falls back to the original work title in its recorded language. Draft review packets display source and target titles and include their literal snapshots in the unfilled title-review template; a blank rationale is not evidence that a title has been assessed.

Restoration resolves the original source from the archived corpus and keeps its
bibliography separate from translation-process notes. If a portable JSON export
records canonical reader URLs, the restored HTML/TXT retains those recorded URLs.
Older archives without those fields remain restorable; no current domain or
network lookup is needed to invent missing links.

The archive carries bibliographic witness information and source capture hashes; it does not bundle the large historical facsimile PDFs or page images. Independent stewards should obtain lawful witness copies separately and record their own access and reuse conditions.

## Restore on an offline machine

Obtain the archive and retain its expected manifest digest through a separately trusted channel. Extract a trusted copy with Python's standard library:

```sh
python3 -m zipfile -e dist-archive.zip litmundi-archive
python3 litmundi-archive/restore.py --verify-only
python3 litmundi-archive/restore.py --output litmundi-restored
```

Open `litmundi-restored/index.html`, or read the generated per-edition UTF-8 TXT files. This requires Python 3 and its standard library only. No Node, npm, Astro, Git, GitHub credentials, network request or original domain is needed. Output must be outside the archive and in an empty directory; existing files are not overwritten.

The restorer checks the manifest digest, every listed file's byte count and SHA-256, and the complete inventory. It rejects missing or extra files, unsafe paths and symlinks. It reconstructs published editions from their JSON and ordered passage IDs, keeping attribution, status and rights visible. The original JSON remains the authority; generated HTML is disposable.

**Fixity is not authenticity.** A matching internal checksum proves consistency with the supplied manifest. Someone who changes the archive and all its hashes can create a self-consistent replacement. Retain expected digests independently and compare them before trusting provenance. The current release does not claim cryptographic signing or an external institutional deposit.

## What the automated drill tests

`npm run verify:archive` repeats the export and checks byte-identical ZIP output. It checks and extracts the actual exported ZIP into an isolated temporary directory, disables Python network calls, and reconstructs the published corpus with the exported restorer. It verifies every passage and identifier in the restored text, edition titles and original-title attribution, checks draft exclusion, and confirms that content corruption and an unlisted file are rejected. The final command result, rather than this procedure document, is the evidence that a particular snapshot passed.

CI runs this drill and uploads the ZIP plus manifest digest. GitHub Actions retains that artifact for **30 days**. An expiring artifact in the same hosting ecosystem is neither permanent preservation nor an independent mirror.

## Stewardship still required

The repository owner is the only known steward. No independent institution has accepted custody, and no external mirror or scheduled audit is claimed. A practical first handoff is to give an independent custodian the archive and separately recorded digest, ask them to restore it offline, and retain their dated result and storage location with their consent.

Use more than one independent administrative and physical location once custodians agree. Proposed operating targets are an annual fixity audit and a restore drill at least every three years or before a format migration; these are not active automations. Check that rights and successor instructions travel with every copy. Preserve retired identifiers and disagreements rather than silently replacing history.

[Governance and lawful succession](../GOVERNANCE.md) defines how another organization can continue the project. [ADR-0008](adr/0008-portable-publications-and-offline-restoration.md) records the implemented boundaries; [ADR-0007](adr/0007-review-history-and-technical-source-checks.md) explains source-check and review-history evidence.
