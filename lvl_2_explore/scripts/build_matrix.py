#!/usr/bin/env python3
"""
Step 3 - Build the samples x mutations matrix from Dharini snippy-fasta outputs.

Inputs
  data/raw/vcf/<GenBankID>/<GenBankID>_annotated.vcf   one folder per sample
  data/processed/metadata.csv                           from build_metadata.py

Outputs (output/)
  mutation_matrix.csv          samples x mutations, 1 = carries the mutation, 0 = not found
  mutation_info.csv            one row per mutation: position, change, type, effect, gene, protein, count, freq, class
  sample_info.csv              one row per sample: metadata + mutation counts
  sample_type_summary.csv      one row per sample: number of mutations per variant type
                               (one column per type found in the data: snp, del, ins, complex, ...)
  sample_effect_summary.csv    one row per sample: number of mutations per snpEff effect
                               (one column per effect found in the data, nothing hardcoded)

Run from the project folder:
    python scripts/build_matrix.py
"""

import argparse
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent

def effect_parts(effect: str) -> list[str]:
    """
    Split a snpEff effect into its parts. Most mutations have one effect; a few have several
    joined by '&', e.g. 'frameshift_variant&stop_gained' -> ['frameshift_variant', 'stop_gained'].
    The full effect stays in mutation_info.csv; the parts are what the Effect filter matches on,
    so such a mutation is found under Frameshift and under Stop gained (and listed once).
    """
    return [p for p in effect.split("&") if p]


def parse_info(info: str) -> dict:
    """'AB=0;DP=20;TYPE=snp;ANN=...' -> {'AB': '0', 'DP': '20', 'TYPE': 'snp', 'ANN': '...'}"""
    fields = {}
    for item in info.split(";"):
        key, _, value = item.partition("=")
        fields[key] = value
    return fields


def parse_ann(ann: str, alt: str) -> dict:
    """
    Take the first snpEff annotation for this ALT allele. snpEff sorts annotations by
    severity, so the first one is the most important (e.g. missense in LSDV005 rather
    than 'upstream' of a neighbouring gene).
    ANN fields: Allele|Annotation|Impact|Gene_Name|Gene_ID|Feature_Type|Feature_ID|
                Transcript_BioType|Rank|HGVS.c|HGVS.p|...
    """
    if not ann:
        return {"effect": "", "impact": "", "gene": "", "hgvs_c": "", "protein": ""}
    annotations = [a.split("|") for a in ann.split(",")]
    chosen = next((a for a in annotations if a[0] == alt), annotations[0])
    chosen += [""] * (11 - len(chosen))
    return {
        "effect": chosen[1],
        "impact": chosen[2],
        "gene": chosen[3],
        "hgvs_c": chosen[9],
        "protein": chosen[10],
    }


def read_vcf(path: Path) -> list[dict]:
    """Read one annotated VCF into a list of mutations (one dict per variant line)."""
    mutations = []
    with open(path) as fh:
        for line in fh:
            if line.startswith("#"):
                continue
            cols = line.rstrip("\n").split("\t")
            chrom, pos, _id, ref, alt_field, *_rest = cols
            info = parse_info(cols[7])
            for alt in alt_field.split(","):  # snippy writes one ALT per line, but be safe
                ann = parse_ann(info.get("ANN", ""), alt)
                mutations.append({
                    "key": f"{pos}:{ref}>{alt}",
                    "chrom": chrom,
                    "pos": int(pos),
                    "ref": ref,
                    "alt": alt,
                    "type": info.get("TYPE", ""),
                    **ann,
                })
    return mutations


def find_samples(vcf_dir: Path) -> dict[str, Path]:
    """{GenBank ID: annotated VCF path}, taking the ID from the folder name."""
    samples = {}
    for folder in sorted(p for p in vcf_dir.iterdir() if p.is_dir()):
        vcf = folder / f"{folder.name}_annotated.vcf"
        if vcf.exists():
            samples[folder.name] = vcf
        else:
            print(f"  ! {folder.name}: no {vcf.name}, skipped")
    return samples


def get_status(sample_keys: set, key: str) -> int:
    """
    Matrix value for one sample x mutation.
    1 = mutation found in the sample's VCF, 0 = not found.
    Later: return NA when snps.aligned.fa shows no data ('-' or 'N') at this position.
    """
    return 1 if key in sample_keys else 0


def classify(count: int, n_samples: int) -> str:
    if count == n_samples:
        return "core"
    if count == 1:
        return "singleton"
    return "shared"


def main():
    parser = argparse.ArgumentParser(description="Build the mutation matrix from annotated VCFs + metadata")
    parser.add_argument("--vcf-dir", type=Path, default=ROOT / "data/raw/vcf")
    parser.add_argument("--metadata", type=Path, default=ROOT / "data/processed/metadata.csv")
    parser.add_argument("--out", type=Path, default=ROOT / "output")
    args = parser.parse_args()

    # ---- Part A: read the VCFs -------------------------------------------------
    samples = find_samples(args.vcf_dir)
    if not samples:
        raise SystemExit(f"No <ID>/<ID>_annotated.vcf found in {args.vcf_dir}")

    per_sample = {sid: read_vcf(path) for sid, path in samples.items()}
    sample_keys = {sid: {m["key"] for m in muts} for sid, muts in per_sample.items()}
    sample_ids = list(samples)
    n = len(sample_ids)

    # ---- Part B: union of mutations + matrix -----------------------------------
    # One row of annotation per unique mutation (identical across samples: same ref + same snpEff db).
    info_by_key = {}
    for muts in per_sample.values():
        for m in muts:
            info_by_key.setdefault(m["key"], m)
    keys = sorted(info_by_key, key=lambda k: (info_by_key[k]["pos"], k))

    matrix = pd.DataFrame(
        [[get_status(sample_keys[sid], k) for k in keys] for sid in sample_ids],
        index=pd.Index(sample_ids, name="genbank_id"),
        columns=keys,
    )

    # ---- Part C: per-mutation and per-sample numbers ---------------------------
    counts = matrix.sum(axis=0)
    mutation_info = pd.DataFrame([info_by_key[k] for k in keys])
    mutation_info["count"] = counts.values
    mutation_info["freq"] = (mutation_info["count"] / n).round(3)
    mutation_info["class"] = [classify(c, n) for c in mutation_info["count"]]
    mutation_info["carriers"] = [";".join(matrix.index[matrix[k] == 1]) for k in keys]
    mutation_info = mutation_info[[
        "key", "chrom", "pos", "ref", "alt", "type",
        "effect", "impact", "gene", "hgvs_c", "protein",
        "count", "freq", "class", "carriers",
    ]]

    singletons = set(mutation_info.loc[mutation_info["class"] == "singleton", "key"])
    parts_of = {k: effect_parts(e) for k, e in zip(mutation_info["key"], mutation_info["effect"])}

    stats = []
    for sid in sample_ids:
        ks = sample_keys[sid]
        stats.append({
            "genbank_id": sid,
            "total_mutations": len(ks),
            "private_mutations": len(ks & singletons),
        })
    stats = pd.DataFrame(stats)

    metadata = pd.read_csv(args.metadata, dtype=str).fillna("")
    sample_info = metadata.merge(stats, on="genbank_id", how="right")
    missing_meta = sample_info.loc[sample_info["sample_id"].isna(), "genbank_id"].tolist()
    sample_info = sample_info.fillna("")

    # One column per variant type found in the data (most common first). A new type in new VCFs
    # becomes a new column automatically. Each mutation has one type, so a row adds up to the
    # sample's total_mutations.
    type_counts = matrix.T.groupby(mutation_info.set_index("key")["type"]).sum().T
    type_names = sorted(type_counts.columns, key=lambda t: (-int(mutation_info["type"].eq(t).sum()), t))
    type_summary = type_counts[type_names]
    type_summary.columns.name = None

    # One column per effect found in the data (most common first). A new effect in new VCFs
    # becomes a new column here and a new option in the explorer's Effect filter automatically.
    # A mutation with a combined effect counts under each of its parts, so a row can add up to
    # slightly more than the sample's total_mutations.
    effect_totals = pd.Series([p for k in keys for p in parts_of[k]], dtype=str).value_counts()
    effect_names = sorted(effect_totals.index, key=lambda e: (-effect_totals[e], e))
    effect_summary = pd.DataFrame(
        [[sum(e in parts_of[k] for k in sample_keys[sid]) for e in effect_names] for sid in sample_ids],
        index=pd.Index(sample_ids, name="genbank_id"),
        columns=effect_names,
    )

    # ---- Write -----------------------------------------------------------------
    args.out.mkdir(parents=True, exist_ok=True)
    matrix.to_csv(args.out / "mutation_matrix.csv")
    mutation_info.to_csv(args.out / "mutation_info.csv", index=False)
    sample_info.to_csv(args.out / "sample_info.csv", index=False)
    type_summary.to_csv(args.out / "sample_type_summary.csv")
    effect_summary.to_csv(args.out / "sample_effect_summary.csv")

    # ---- Summary ---------------------------------------------------------------
    cls = mutation_info["class"].value_counts()
    print(f"{n} samples, {len(keys)} unique mutations "
          f"(core {cls.get('core', 0)}, shared {cls.get('shared', 0)}, singleton {cls.get('singleton', 0)})")
    print(f"\nMutations per type ({len(type_names)} types found):")
    print(mutation_info["type"].value_counts().loc[type_names].rename_axis(None).to_string())
    combined = sum(len(p) > 1 for p in parts_of.values())
    print(f"\nMutations per effect ({len(effect_names)} effects found; "
          f"{combined} mutations have a combined effect and count under each part):")
    print(effect_totals.loc[effect_names].to_string())
    print("\nPer sample:")
    print(sample_info[["genbank_id", "district_map_name", "collection_date",
                       "total_mutations", "private_mutations"]].to_string(index=False))
    if missing_meta:
        print(f"\n  ! No metadata row for: {', '.join(missing_meta)}")
    print(f"\nWrote 5 files to {args.out}")


if __name__ == "__main__":
    main()
