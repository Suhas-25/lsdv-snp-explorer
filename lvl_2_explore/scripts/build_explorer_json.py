#!/usr/bin/env python3
"""
Package the matrix outputs into one JSON file for the explorer UI.

Inputs (output/, from build_matrix.py)
  mutation_info.csv, sample_info.csv, sample_type_summary.csv, sample_effect_summary.csv

Output
  output/explorer_data.json
    {
      "meta":          {reference, n_samples, n_mutations, types, impacts, effects, states},
      "samples":       [{id, sample_id, state, district_lgd, date, ..., types: {snp: 140, ...},
                         effects: {missense_variant: 55, ...}}],
      "mutations":     [{key, pos, ref, alt, type, effect, effects: [parts], impact, gene, protein,
                         count, freq, class, carriers: [ids]}]
    }
  The filter options (types, impacts, effects) are read from the data, so a new value in new
  VCFs appears in the explorer without code changes.
  The 1/0 matrix is not repeated: each mutation lists its carriers, which is the same information.

Run from the project folder:
    python scripts/build_explorer_json.py
"""

import argparse
import json
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
REFERENCE = "NC_003027.1"
# snpEff's own severity scale, used only to order the Impact options. Any other value found in
# the data is still offered, after these.
IMPACT_ORDER = ["HIGH", "MODERATE", "LOW", "MODIFIER"]


def to_int(value):
    return int(value) if str(value).strip() not in ("", "nan") else None


def main():
    parser = argparse.ArgumentParser(description="Build explorer_data.json from the matrix outputs")
    parser.add_argument("--in-dir", type=Path, default=ROOT / "output")
    parser.add_argument("--out", type=Path, default=ROOT / "output/explorer_data.json")
    args = parser.parse_args()

    mutation_info = pd.read_csv(args.in_dir / "mutation_info.csv", dtype=str).fillna("")
    sample_info = pd.read_csv(args.in_dir / "sample_info.csv", dtype=str).fillna("")
    type_table = pd.read_csv(args.in_dir / "sample_type_summary.csv", index_col="genbank_id")
    effects = pd.read_csv(args.in_dir / "sample_effect_summary.csv", index_col="genbank_id")

    effect_names = list(effects.columns)   # every effect found, most common first (build_matrix.py)
    by_count = lambda col: [v for v in mutation_info[col].value_counts().index if v]
    types = by_count("type")
    impacts = sorted(by_count("impact"),
                     key=lambda i: (IMPACT_ORDER.index(i) if i in IMPACT_ORDER else len(IMPACT_ORDER), i))

    samples = []
    for _, s in sample_info.sort_values(["state", "district_map_name", "genbank_id"]).iterrows():
        samples.append({
            "id": s.genbank_id,
            "sample_id": s.sample_id,
            "state": s.state,
            "state_lgd": to_int(s.state_lgd),
            "district": s.district_map_name or s.district,   # name as on the Dharini map
            "district_label": s.district,                     # name as in the sample sheet
            "district_lgd": to_int(s.district_lgd),
            "location": s.location,
            "sample_type": s.sample_type,
            "host": s.host,
            "date": s.collection_date or None,
            "total_mutations": int(s.total_mutations),
            "types": {t: int(type_table.loc[s.genbank_id, t]) for t in type_table.columns},
            "private_mutations": int(s.private_mutations),
            "effects": {e: int(effects.loc[s.genbank_id, e]) for e in effect_names},
        })

    mutations = []
    for _, m in mutation_info.iterrows():
        mutations.append({
            "key": m.key,
            "pos": int(m.pos),
            "ref": m.ref,
            "alt": m.alt,
            "type": m.type,
            "effect": m.effect,
            "effects": [p for p in m.effect.split("&") if p],
            "impact": m.impact,
            "gene": m.gene,
            "hgvs_c": m.hgvs_c,
            "protein": m.protein,
            "count": int(m["count"]),
            "freq": float(m.freq),
            "class": m["class"],
            "carriers": m.carriers.split(";") if m.carriers else [],
        })

    data = {
        "meta": {
            "reference": REFERENCE,
            "generated": date.today().isoformat(),
            "n_samples": len(samples),
            "n_mutations": len(mutations),
            "types": types,
            "impacts": impacts,
            "effects": effect_names,
            "states": sorted({(s["state_lgd"], s["state"]) for s in samples}),
        },
        "samples": samples,
        "mutations": mutations,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, indent=1, ensure_ascii=False))
    size_kb = args.out.stat().st_size / 1024
    print(f"Wrote {args.out}  ({len(samples)} samples, {len(mutations)} mutations, {size_kb:.0f} KB)")


if __name__ == "__main__":
    main()
