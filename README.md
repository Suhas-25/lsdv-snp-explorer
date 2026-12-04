# LSDV Mutation Explorer

Interactive dashboard for **Level 2: mutation distribution** of Lumpy Skin Disease Virus (LSDV) in India.
Filter mutations by variant type, impact, effect and gene, pick a mutation, and see which samples
carry it on a district-level India map and a collection timeline.

This dashboard runs on **real data**: annotated VCFs from the Dharini `snippy-fasta`
pipeline, merged into a samples × mutations matrix, with districts matched by **LGD code** to
Dharini's own district boundaries.

**Live preview (`dynamic-filters` branch, four linked filters):** https://lsdv-snp-explorer-git-dynamic-filters-bio-info1.vercel.app
— public, no login; updates automatically 1–2 minutes after every `git push` to `dynamic-filters`.
The production site https://lsdv-snp-explorer.vercel.app shows `main` (the real-data dashboard,
merged from `dharini-matrix`).

> Current data: 5 NCL-BAIF isolates (Maharashtra: Ahmednagar, Nashik, Pune · Odisha: Angul, Mayurbhanj),
> 273 unique mutations vs reference NC_003027.1.

---

## Features

| Feature | What it does |
|---|---|
| **Four filters** | **Variant type** (SNP, Deletion, Insertion, Complex, …), **Impact** (HIGH → MODERATE → LOW → MODIFIER), **Effect** (every snpEff effect found, e.g. Synonymous, Frameshift, Missense, Upstream gene, Stop gained …) and **Gene** (LSDV001 … by name). Every option comes **from the data**: a new type, impact, effect or gene in new VCFs appears automatically, with no code change |
| **Linked filters** | Each dropdown shows only values that still have mutations given the other filters, with counts (e.g. Type = Insertion → Effect shows `Frameshift (6)`). If a change leaves another filter with nothing (e.g. SNP after Frameshift), that filter goes back to "All" |
| **Combined effects** | A mutation such as `18619:AA>T` (`frameshift_variant&stop_gained`) is kept whole and found under **each** of its effects (Frameshift and Stop gained), but listed only once. So the Effect counts add up to slightly more than the number of mutations (now 277 vs 273: 3 combined mutations); Type and Impact counts add up exactly |
| **Mutation dropdown** | Mutations of the current filters in two sections: **"Varies between samples"** (most common first, e.g. `41403 GA→G · LSDV047 · 4/5`) and **"Found in all samples"** (e.g. `2475 C→A · LSDV005 · 5/5`). The default is always a varying mutation |
| **All [selection]** | First option in the mutation list (e.g. "All HIGH-impact frameshift deletion mutations in LSDV047"): the map shows, per district, how many of those mutations its samples carry |
| **All mutations listed** | All 273 mutations can be selected; counts in the dropdowns are true totals (e.g. Missense 57, All effects 273). Mutations found in every sample are kept, but placed last, so the first view still shows a mutation with a geographic pattern |
| **India map** | Dharini district shapes; only samples **carrying the selection** get a dot, and their districts are shaded. Samples without it are not drawn (hovering a state still shows how many samples were sequenced there) |
| **District panel** (right of the map) | Only districts with samples carrying the selection, grouped by state (collapsible), most samples first, with the number of samples (and mutation count in "All" mode). Hover highlights the district on the map, click zooms to it. Scrolls, and shows a search box from 12 districts, so it scales as samples from more districts and states are added. On narrow screens it moves below the map |
| **Colours** | One colour per state (Maharashtra blue, Odisha orange). Per-district shades were dropped because they become indistinguishable with many districts; district names are in the map labels and the panel |
| **Sample tooltip** | Kept short: GenBank ID, place (village, district, state) and collection date |
| **Mutation cards** | Position, change, gene, protein change, type, effect (all parts, e.g. "Frameshift + Stop gained"), impact, samples (n of N, %) |
| **State filter** | Click any state on the map that has samples to show only that state (map, district panel, timeline); "Show all states" clears it. No state names are hardcoded, so new states work automatically. (The old Maharashtra / Odisha summary cards were removed: they could not grow with more states, and the sample count is already in the mutation cards. The separate samples card was removed for the same reason.) |
| **Timeline** | Real collection dates with play / pause / reset. Playback **builds up**: samples collected on or before the current date stay on the map, and only the newly added date's districts pulse; the map zooms to fit all samples shown so far. The axis runs from the first to the last collection date (labelled at both ends), so no empty months are shown |

**Selection flow: Variant type · Impact · Effect · Gene → Mutation**

```
Variant type ▼     Impact ▼         Effect ▼            Gene ▼              Mutation ▼
All types (273)    All impacts      Frameshift (81)     All genes        →  All frameshift mutations (81)
Deletion (107)     HIGH (82)        Stop gained (2)     LSDV047 (3)         ── Varies between samples ──
Insertion (15)     …                Upstream gene (40)  …                   41403 GA→G · LSDV047 · 4/5
```
- All filters start at "All"; the first view shows the most common mutation that varies between samples.
- Changing any filter updates the options and counts of the others and selects the most common varying mutation of the new list.
- Choosing a gene opens "All … in <gene>" (per-sample counts on the map); pick one mutation from the list to see it alone.
- "All effects" + a gene = every mutation in that gene, whatever its effect (a gene-centred view).
- Why a gene filter: to answer questions like "which samples have any change in gene X?" and to find mutations of a gene
  without scrolling the whole list. Gene names come from snpEff (`ANN` Gene_Name); non-coding mutations carry the nearest gene's name.

**Mutation classes**
- **core** – in every sample (differences of all these isolates from the reference). Shown in the dashboard
  under "Found in all samples"; selecting one marks every sampled district. "Core" depends on the sample set:
  with more samples, a mutation missing from even one sample moves to "Varies between samples"
- **shared** – in some samples (the informative ones)
- **singleton** – in one sample only (new mutation or possible artefact)

---

## Where the data comes from

The data files in `src/data/` are **generated** by the Python scripts in this repo's
[`lvl_2_explore/`](lvl_2_explore/) folder (pandas + openpyxl, no bioinformatics tools needed).
Only the scripts are in git; the input data (`data/`) and outputs (`output/`) stay local:

```
Dharini snippy-fasta run per sample ──► <GenBankID>_annotated.vcf
NCBI_41Samples_NCL_with_LGD.xlsx  ─┐
NCBI_41Samples_metadata.xlsx      ─┴─► build_metadata.py      ─► data/processed/metadata.csv
annotated VCFs + metadata.csv       ─► build_matrix.py        ─► output/mutation_matrix.csv, mutation_info.csv,
                                                                  sample_info.csv, sample_type_summary.csv,
                                                                  sample_effect_summary.csv
matrix outputs                      ─► build_explorer_json.py ─► output/explorer_data.json   → src/data/
Dharini boundaries/<stateLGD>.json  ─► build_map_districts.py ─► output/districts.json       → src/data/
```

| Script | Does |
|---|---|
| `build_metadata.py` | Joins the LGD sheet and the NCBI sheet on **GenBank ID**; dates → `YYYY-MM-DD`; adds state/district names from the Dharini map files; warns about missing dates or unknown LGD codes |
| `build_matrix.py` | Reads each annotated VCF, keys mutations as `POS:REF>ALT`, takes effect / impact / gene / protein from snpEff `ANN` (first = most severe), builds the 1/0 matrix, counts, frequency and class |
| `build_explorer_json.py` | Packages samples + mutations (with carrier lists) into one JSON for the UI |
| `build_map_districts.py` | Extracts the districts of every sampled state from Dharini's boundary files, simplifies them (ogr2ogr) |

**Matching rules**
- Samples are identified by **GenBank ID without version** (`PP488409`), never by entry number.
- Districts are matched by **LGD code**, not name (e.g. Angul = "Anugul" in the map, code 344).
- Matrix value `0` means "not found in the VCF" (not yet "confirmed reference"; see Limitations).

### Matrix outputs (`lvl_2_explore/output/`) and why each exists

| File | One row per | Columns | Why we need it |
|---|---|---|---|
| `mutation_matrix.csv` | sample | `genbank_id`, then one column per mutation (`POS:REF>ALT`) with `1` = present, `0` = not found | The core result: **samples × mutations**. Input for the dashboard and for later population methods (Fisher's test, FST, PCA/clustering, Random Forest, LASSO, Isolation Forest). |
| `mutation_info.csv` | mutation | `key, chrom, pos, ref, alt, type, effect, impact, gene, hgvs_c, protein, count, freq, class, carriers` | Describes each matrix column: what the change does (snpEff effect, impact, gene, protein), how common it is (count, freq), its class (core / shared / singleton) and who carries it. Drives the Variant type, Impact, Effect, Gene and Mutation dropdowns and the mutation cards. `effect` keeps snpEff's full value; combined effects are joined by `&`. |
| `sample_info.csv` | sample | metadata (`sample_id, state, district, LGD codes, location, sample_type, host, collection_date`) + `total_mutations, private_mutations` | Describes each matrix row: where and when it was collected, and a per-sample summary. Places samples on the map/timeline; private (singleton) counts flag unusual samples (e.g. PP488403). |
| `sample_type_summary.csv` | sample | `genbank_id` + one column per variant type found in the data (`snp, del, ins, complex`, …), most common first | How many mutations of each type every sample has. A new type becomes a new column automatically. Each mutation has one type, so a row adds up to `total_mutations`. (Replaces the old fixed `snps, indels, complex` columns of `sample_info.csv`.) |
| `sample_effect_summary.csv` | sample | `genbank_id` + one column per snpEff effect found in the data (`synonymous_variant, frameshift_variant, missense_variant, …`), most common first | How many mutations of each effect every sample has. A new effect becomes a new column automatically. A combined-effect mutation counts under each part, so a row can add up to slightly more than `total_mutations`. Used for the effect breakdown in the map tooltip and quick comparisons between samples. |
| `explorer_data.json` | — | `meta`, `samples`, `mutations` (with carrier lists) | The above packed into one file for the website (the matrix is stored compactly as each mutation's carrier list). This is the **data contract** for the Dharini UI/API. |
| `districts.json` | district | GeoJSON with `state, state_lgd, district, district_lgd` | District shapes for the map, from Dharini's LGD boundary files, simplified so the browser loads them quickly. |

Example (current 5 samples): 273 mutations in 104 genes — core 55, shared 183, singleton 35;
types SNP 143, Deletion 107, Insertion 15, Complex 8; impact HIGH 82, MODERATE 68, LOW 83, MODIFIER 40;
11 effects: Synonymous 83, Frameshift 81, Missense 57, Upstream gene 40, Disruptive inframe deletion 5,
Conservative inframe deletion 3, Conservative/Disruptive inframe insertion 2 each, Stop gained 2, Splice region 1, Stop lost 1
(sum 277: the 3 combined-effect mutations count under each of their effects).

### Data files used by the app

| File | Contents |
|---|---|
| `src/data/explorer_data.json` | `meta` (reference, counts, and the filter options `types`, `impacts`, `effects` read from the data), `samples` (metadata + mutation and effect counts), `mutations` (annotation, count, freq, class, carriers) |
| `src/data/districts.json` | District boundaries (GeoJSON) for the sampled states, properties `state`, `state_lgd`, `district`, `district_lgd` — source: Dharini `web/public/data/boundaries/` |
| `src/data/india.json` | India state outlines (DataMeet, official Survey of India boundary) |

---

## Updating the data (e.g. more samples)

1. Run the new samples through Dharini `snippy-fasta`; save each as
   `lvl_2_explore/data/raw/vcf/<GenBankID>/<GenBankID>_annotated.vcf`.
2. Add their rows to the metadata sheets (with LGD codes and collection date).
3. In `lvl_2_explore/`:
   ```sh
   python scripts/build_metadata.py
   python scripts/build_matrix.py
   python scripts/build_explorer_json.py
   python scripts/build_map_districts.py      # only if a new state is added
   ```
4. Copy `output/explorer_data.json` (and `output/districts.json` if rebuilt) into `src/data/`
   (from `lvl_2_explore/`: `cp output/explorer_data.json ../src/data/`).
5. `npm test` — some tests check specific samples and will need updating for new data.

---

## Code layout

| Path | Role |
|---|---|
| `src/lib/snp-data.ts` | Loads `explorer_data.json`; `mutationsFor(filters)`, `optionsFor(field, filters)` (linked options + counts), `changeFilter(...)`, `selectionCounts(filters)`, `prettyEffect(...)`, `samplesWithSnp(...)`, district colours |
| `src/components/DistrictPanel.tsx` | District list beside the map: districts with samples carrying the selection, state groups, counts, search, hover/click to highlight and zoom |
| `src/components/IndiaMap.tsx` | Map: state outlines, LGD district shapes, sample dots, labels (with counts in "All" mode), tooltips, playback zoom |
| `src/components/Timeline.tsx` | Collection timeline with playback |
| `src/lib/collection-timeline.ts` | Date grouping, filtering, axis range (first → last date) and playback frames (shared by timeline, map and tests) |
| `src/routes/index.tsx` | Dashboard page: Effect → Gene → Mutation selection, cards, map, timeline |
| `src/lib/*.test.ts` | Vitest tests for timeline playback, the four linked filters, combined effects and per-sample counts |

---

## Development

Requires Node.js and npm.

```sh
npm install --legacy-peer-deps
npm run dev        # local site (Vite)
npm test           # unit tests
npm run build      # production build
```

### Running the site on your own computer

```sh
cd lsdv-snp-explorer
git checkout dynamic-filters    # this version (main = real-data dashboard without the new filters)
npm install --legacy-peer-deps  # first time only
npm run dev
```

The terminal prints a local link, usually **http://localhost:5173/** (another port if 5173 is busy,
e.g. `npm run dev -- --port 5191`). Open it in a browser.

- Keep that terminal open while using the site; **Ctrl + C** stops it.
- `localhost` works only on your own computer; it cannot be shared.
- Restarting the computer stops the site; run `npm run dev` again.

### Sharing it with others

**Link to share:** https://lsdv-snp-explorer-git-dynamic-filters-bio-info1.vercel.app

- Anyone can open it (computer or phone), no Vercel login needed.
- It always shows the latest push to `dynamic-filters`: run `git push`, wait 1–2 minutes, refresh.
- To check a build: **Vercel → lsdv-snp-explorer → Deployments**, newest `dynamic-filters` row should be **Ready**.
- It is public because **Vercel Authentication is disabled** (Project → Settings → Deployment Protection).
  If that is switched back on, the link asks for a Vercel login.

| Link | Shows |
|---|---|
| https://lsdv-snp-explorer-git-dynamic-filters-bio-info1.vercel.app | This branch (`dynamic-filters`): four linked filters (Type, Impact, Effect, Gene) |
| https://lsdv-snp-explorer.vercel.app | `main`: real Dharini data, merged from `dharini-matrix` (until `dynamic-filters` is merged) |
| https://lsdv-snp-explorer-git-dharini-matrix-bio-info1.vercel.app | Old preview of `dharini-matrix` (now merged into `main`) |

The project is also connected to Lovable, which syncs from `main`.

---

## Limitations / next steps

- **Missing vs reference:** a mutation absent from a VCF is recorded as `0`. Gaps in a genome would
  also give `0`; adding Snippy's `snps.aligned.fa` would allow a third "no data" value.
- **QC report** (e.g. flagging low-variant samples such as PP488403, 83 variants vs ~220) is planned.
- **Sub-district (taluka) mapping:** Dharini's boundary files include taluka shapes keyed by sub-district
  LGD code; needs sub-district codes in the metadata.
- **Gene descriptions:** the Gene dropdown shows locus names (LSDV047); protein names from the GFF could be added
  in `build_matrix.py` to show e.g. `LSDV047 · <product>`.
- **Population methods** (Fisher's test, FST, PCA + clustering, Random Forest, LASSO, Isolation Forest)
  will use the same matrix.
