#!/usr/bin/env python3
"""
Step 0 - Build one clean metadata table for all samples.

Joins the LGD sheet (IDs, state/district LGD codes, location, sample type) with the
older NCBI sheet (host, collection date) on GenBank ID, adds names from the Dharini
map files, and writes data/processed/metadata.csv.

Run from the project folder:
    python scripts/build_metadata.py
"""

import argparse
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent

OUTPUT_COLUMNS = [
    "genbank_id", "sample_id",
    "state", "state_lgd", "district", "district_lgd", "district_map_name",
    "location", "sample_type", "host", "collection_date",
]


def clean_genbank_id(value) -> str:
    """'PP488409.1 ' -> 'PP488409' (the version suffix is dropped so every source matches)."""
    return str(value).strip().split(".")[0]


def clean_sample_type(value) -> str:
    """'nasal swab' / 'Nasal Swab' -> 'Nasal Swab'."""
    return str(value).strip().title() if pd.notna(value) else ""


def load_lgd_sheet(path: Path) -> pd.DataFrame:
    df = pd.read_excel(path, dtype=str)
    df = df.rename(columns={
        "Sample-ID Number": "sample_id",
        "GenBank_ID": "genbank_id",
        "District Name": "district",
        "State LGD Code": "state_lgd",
        "District LGD Code": "district_lgd",
        "Location": "location",
        "Sample Type": "sample_type",
    })
    df["genbank_id"] = df["genbank_id"].map(clean_genbank_id)
    for col in ["sample_id", "district", "location"]:
        df[col] = df[col].str.strip()
    df["state_lgd"] = df["state_lgd"].str.strip()
    df["district_lgd"] = df["district_lgd"].str.strip()
    df["sample_type"] = df["sample_type"].map(clean_sample_type)
    return df


def load_ncbi_sheet(path: Path) -> pd.DataFrame:
    df = pd.read_excel(path, dtype=str)
    df = df.rename(columns={"GenBank ID": "genbank_id", "host": "host", "date": "date"})
    df["genbank_id"] = df["genbank_id"].map(clean_genbank_id)
    df["host"] = df["host"].str.strip()
    # '12-Aug-2023' -> '2023-08-12'; empty stays empty
    parsed = pd.to_datetime(df["date"].str.strip(), format="%d-%b-%Y", errors="coerce")
    df["collection_date"] = parsed.dt.strftime("%Y-%m-%d").fillna("")
    return df[["genbank_id", "host", "collection_date"]]


def load_map_names(map_dir: Path):
    """Return {state_lgd: state_name} and {district_lgd: (state_lgd, district_name)} from the Dharini map files."""
    states = json.loads((map_dir / "india-states.json").read_text())
    districts = json.loads((map_dir / "india-districts.json").read_text())
    state_names = {str(s["id"]): s["name"] for s in states}
    district_names = {
        str(d["id"]): (str(state_id), d["name"])
        for state_id, items in districts.items()
        for d in items
    }
    return state_names, district_names


def main():
    parser = argparse.ArgumentParser(description="Merge sample metadata sheets into data/processed/metadata.csv")
    parser.add_argument("--lgd-sheet", type=Path, default=ROOT / "data/raw/metadata/NCBI_41Samples_NCL_with_LGD.xlsx")
    parser.add_argument("--ncbi-sheet", type=Path, default=ROOT / "data/raw/metadata/NCBI_41Samples_metadata.xlsx")
    parser.add_argument("--map-dir", type=Path, default=ROOT / "data/map")
    parser.add_argument("--out", type=Path, default=ROOT / "data/processed/metadata.csv")
    args = parser.parse_args()

    lgd = load_lgd_sheet(args.lgd_sheet)
    ncbi = load_ncbi_sheet(args.ncbi_sheet)
    state_names, district_names = load_map_names(args.map_dir)

    warnings = []

    # Same samples in both sheets?
    only_lgd = sorted(set(lgd.genbank_id) - set(ncbi.genbank_id))
    only_ncbi = sorted(set(ncbi.genbank_id) - set(lgd.genbank_id))
    if only_lgd:
        warnings.append(f"In LGD sheet but not NCBI sheet (no host/date): {', '.join(only_lgd)}")
    if only_ncbi:
        warnings.append(f"In NCBI sheet but not LGD sheet (dropped, no LGD codes): {', '.join(only_ncbi)}")
    for name, df in [("LGD", lgd), ("NCBI", ncbi)]:
        dups = sorted(df.genbank_id[df.genbank_id.duplicated()].unique())
        if dups:
            warnings.append(f"Duplicate GenBank IDs in {name} sheet: {', '.join(dups)}")

    # The LGD sheet is the master list: every sample that can go on the map.
    meta = lgd.merge(ncbi, on="genbank_id", how="left")
    meta["host"] = meta["host"].fillna("")
    meta["collection_date"] = meta["collection_date"].fillna("")

    # Names from the map files, looked up by LGD code.
    meta["state"] = meta["state_lgd"].map(state_names).fillna("")
    meta["district_map_name"] = meta["district_lgd"].map(lambda c: district_names.get(c, ("", ""))[1])

    # Checks against the map files.
    for _, row in meta.iterrows():
        gid = row.genbank_id
        if not row.collection_date:
            warnings.append(f"{gid} ({row.sample_id}): no collection date")
        if row.state_lgd not in state_names:
            warnings.append(f"{gid}: state LGD {row.state_lgd} not found in india-states.json")
        if row.district_lgd not in district_names:
            warnings.append(f"{gid}: district LGD {row.district_lgd} not found in india-districts.json")
        elif district_names[row.district_lgd][0] != row.state_lgd:
            warnings.append(f"{gid}: district LGD {row.district_lgd} belongs to state "
                            f"{district_names[row.district_lgd][0]}, sheet says {row.state_lgd}")
    for state in sorted(meta.state_lgd.unique()):
        if not (args.map_dir / "boundaries" / f"{state}.json").exists():
            warnings.append(f"Missing map file boundaries/{state}.json (state {state_names.get(state, state)}) - download it")

    meta = meta.sort_values("genbank_id")[OUTPUT_COLUMNS]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    meta.to_csv(args.out, index=False)

    # Summary
    print(f"Wrote {args.out.relative_to(ROOT) if args.out.is_relative_to(ROOT) else args.out}  ({len(meta)} samples)")
    summary = meta.groupby(["state", "district_map_name", "district_lgd"]).size().reset_index(name="samples")
    print(summary.to_string(index=False))
    if warnings:
        print(f"\nWarnings ({len(warnings)}):")
        for w in warnings:
            print(f"  ! {w}")
    else:
        print("\nNo warnings.")


if __name__ == "__main__":
    main()
