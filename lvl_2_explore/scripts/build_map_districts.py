#!/usr/bin/env python3
"""
Build a small district-boundary GeoJSON for the explorer from Dharini's map files.

Takes every district of each state that has samples (state LGD codes from metadata.csv),
from data/map/boundaries/<stateLGD>.json, and writes one FeatureCollection with
properties {state, state_lgd, district, district_lgd}. Sub-district shapes are left out
to keep the file small; they can be added when sub-district LGD codes are available.

Run from the project folder:
    python scripts/build_map_districts.py
"""

import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser(description="Build districts.json for the explorer map")
    parser.add_argument("--metadata", type=Path, default=ROOT / "data/processed/metadata.csv")
    parser.add_argument("--map-dir", type=Path, default=ROOT / "data/map")
    parser.add_argument("--out", type=Path, default=ROOT / "output/districts.json")
    parser.add_argument("--simplify", type=float, default=0.01,
                        help="border simplification in degrees (0 = keep full detail)")
    args = parser.parse_args()

    meta = pd.read_csv(args.metadata, dtype=str).fillna("")
    states = {str(s["id"]): s["name"] for s in json.loads((args.map_dir / "india-states.json").read_text())}
    districts = json.loads((args.map_dir / "india-districts.json").read_text())

    features = []
    for state_lgd in sorted(set(meta["state_lgd"]) - {""}, key=int):
        boundary_file = args.map_dir / "boundaries" / f"{state_lgd}.json"
        if not boundary_file.exists():
            print(f"  ! Missing {boundary_file.name} - download it from the Dharini repo")
            continue
        shapes = json.loads(boundary_file.read_text())["districts"]
        names = {str(d["id"]): d["name"] for d in districts.get(state_lgd, [])}
        for district_lgd, geometry in shapes.items():
            features.append({
                "type": "Feature",
                "properties": {
                    "state": states.get(state_lgd, state_lgd),
                    "state_lgd": int(state_lgd),
                    "district": names.get(district_lgd, district_lgd),
                    "district_lgd": int(district_lgd),
                },
                "geometry": geometry,
            })

    missing = sorted(set(meta["district_lgd"]) - {str(f["properties"]["district_lgd"]) for f in features} - {""})
    if missing:
        print(f"  ! Sample district LGD codes with no shape: {', '.join(missing)}")

    collection = {"type": "FeatureCollection", "features": features}
    if args.simplify > 0:
        collection = simplify(collection, args.simplify)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(collection, separators=(",", ":")))
    print(f"Wrote {args.out}  ({len(features)} districts, {args.out.stat().st_size / 1024:.0f} KB)")


def simplify(collection: dict, tolerance: float) -> dict:
    """Thin out border points with GDAL's ogr2ogr (only to make the browser file smaller)."""
    if not shutil.which("ogr2ogr"):
        print("  ! ogr2ogr not found - writing full-detail borders")
        return collection
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp) / "in.json", Path(tmp) / "out.json"
        src.write_text(json.dumps(collection))
        subprocess.run(["ogr2ogr", "-f", "GeoJSON", "-simplify", str(tolerance), str(dst), str(src)], check=True)
        return json.loads(dst.read_text())


if __name__ == "__main__":
    main()
