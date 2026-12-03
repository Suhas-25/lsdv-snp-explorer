# LSDV Mutation Matrix (Level 2 explorer – trial)

Builds a samples × mutations matrix from Dharini `snippy-fasta` outputs plus sample metadata,
for display on the India map (district / taluka level, matched by LGD code).

## Folders

| Path | Contents | Edited by hand? |
|---|---|---|
| `data/raw/fasta/` | Input genomes from NCBI, named `<GenBankID>.fasta` | No |
| `data/raw/vcf/<GenBankID>/` | Dharini outputs: `<ID>_annotated.vcf`, `<ID>_snps.vcf` | No |
| `data/raw/metadata/` | `NCBI_41Samples_NCL_with_LGD.xlsx` (LGD codes), `NCBI_41Samples_metadata.xlsx` (host, date) | No |
| `data/map/` | Dharini map files (`india-*.json`, `boundaries/<stateLGD>.json`), from `dsih-artpark/dharini` staging `web/public/data` | No |
| `data/processed/` | `metadata.csv` (merged, clean) | Generated |
| `scripts/` | `build_metadata.py`, `build_matrix.py`, `build_explorer_json.py`, `build_map_districts.py` | Code |
| `output/` | `mutation_matrix.csv`, `mutation_info.csv`, `sample_info.csv`, `sample_type_summary.csv`, `sample_effect_summary.csv`, `explorer_data.json`, `districts.json` | Generated |
| `docs/` | Plan notes and roadmap | — |

## Rules
- Samples are identified by **GenBank ID without version** (e.g. `PP488409`), never by Entry No.
- Map matching uses **LGD codes**, not names (e.g. Angul = "Anugul" in the map, code 344).
- `data/raw/` is never modified; everything in `data/processed/` and `output/` can be regenerated.

## Run
```
pip install -r requirements.txt
python scripts/build_metadata.py
python scripts/build_matrix.py
python scripts/build_explorer_json.py
python scripts/build_map_districts.py        # only if a new state is added
cp output/explorer_data.json ../src/data/    # update the dashboard data
```

## Dynamic columns
Nothing about types or effects is hardcoded. When new VCFs bring a new value:
- new **variant type** → new column in `sample_type_summary.csv` + new option in the Variant type filter
- new **effect** → new column in `sample_effect_summary.csv` + new option in the Effect filter
- new **gene** or **impact** → new option in its filter

## In git
Only `scripts/`, this README, `requirements.txt` and `.gitignore` are committed.
`data/`, `output/` and `docs/` stay on the local machine (see `.gitignore`).
