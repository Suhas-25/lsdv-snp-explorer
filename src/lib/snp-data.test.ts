import { describe, expect, it } from "vitest";
import data from "@/data/explorer_data.json";
import {
  ANY, NO_FILTERS, changeFilter, mutationsFor, optionsFor, prettyEffect, samples, selectionCounts, snps, typeName,
  type Filters,
} from "./snp-data";

const only = (f: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...f });
const keys = (f: Partial<Filters>) => mutationsFor(only(f)).map((m) => m.key);

describe("Filter options come from the data", () => {
  it("offers every effect listed in the JSON and every gene, nothing hardcoded", () => {
    expect(optionsFor("effect", NO_FILTERS).map((o) => o.value)).toEqual(data.meta.effects);
    expect(optionsFor("gene", NO_FILTERS).length).toBe(new Set(snps.map((s) => s.gene).filter(Boolean)).size);
  });
  it("orders effects from most to least common and genes by name", () => {
    const genes = optionsFor("gene", NO_FILTERS).map((o) => o.value);
    expect(genes.slice(0, 3)).toEqual(["LSDV003", "LSDV005", "LSDV006"]);
    const counts = optionsFor("effect", NO_FILTERS).map((o) => o.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });
  it("makes readable names from the snpEff values", () => {
    expect(prettyEffect("missense_variant")).toBe("Missense");
    expect(prettyEffect("disruptive_inframe_deletion")).toBe("Disruptive inframe deletion");
    expect(typeName("del")).toBe("Deletion");
    expect(typeName("snp")).toBe("SNP");
    expect(typeName("something_new")).toBe("Something_new");
  });
});

describe("Combined effects", () => {
  it("finds 18619:AA>T (frameshift + stop gained) under both of its effects", () => {
    expect(keys({ effect: "frameshift_variant" })).toContain("18619:AA>T");
    expect(keys({ effect: "stop_gained" })).toContain("18619:AA>T");
  });
  it("finds 13856:T>TA under frameshift, stop lost and splice region", () => {
    for (const e of ["frameshift_variant", "stop_lost", "splice_region_variant"]) expect(keys({ effect: e })).toContain("13856:T>TA");
  });
  it("never lists a mutation twice, and All still lists all 273", () => {
    expect(new Set(keys({})).size).toBe(snps.length);
    expect(snps.length).toBe(273);
    for (const o of optionsFor("effect", NO_FILTERS)) {
      const list = keys({ effect: o.value });
      expect(new Set(list).size).toBe(list.length);
      expect(list.length).toBe(o.count);
    }
  });
  it("Effect counts add up to more than 273 only because of the combined mutations", () => {
    const sum = optionsFor("effect", NO_FILTERS).reduce((n, o) => n + o.count, 0);
    const extra = snps.reduce((n, s) => n + Math.max(0, s.effects.length - 1), 0);
    expect(sum).toBe(snps.length + extra);
    expect(sum).toBe(277);
  });
});

describe("Filters work together", () => {
  it("shows only genes that have the chosen effect, with counts that follow it", () => {
    const f = only({ effect: "frameshift_variant" });
    for (const o of optionsFor("gene", f)) expect(mutationsFor({ ...f, gene: o.value }).length).toBe(o.count);
    for (const o of optionsFor("effect", only({ gene: "LSDV026" }))) expect(keys({ gene: "LSDV026", effect: o.value }).length).toBe(o.count);
  });
  it("resets the gene when it has no mutations of the new effect", () => {
    const gene = optionsFor("gene", only({ effect: "missense_variant" }))[0]!.value;
    const other = data.meta.effects.find((e) => !keys({ effect: e, gene }).length)!;
    expect(changeFilter(only({ effect: "missense_variant", gene }), "effect", other)).toEqual(only({ effect: other, gene: ANY }));
  });
  it("orders the mutation list from most to least common", () => {
    const counts = mutationsFor(only({ effect: "frameshift_variant" })).map((m) => m.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });
  it("narrows to one gene (LSDV047 frameshift at 41403)", () => {
    expect(keys({ effect: "frameshift_variant", gene: "LSDV047" })).toContain("41403:GA>G");
    expect(mutationsFor(only({ gene: "LSDV047" })).every((m) => m.gene === "LSDV047")).toBe(true);
  });
});

describe("Per-sample counts", () => {
  it("match sample_effect_summary.csv for every effect", () => {
    for (const e of data.meta.effects) {
      const counts = selectionCounts(only({ effect: e }));
      for (const s of samples) expect(counts.get(s.id) ?? 0).toBe(s.effects[e] ?? 0);
    }
  });
  it("with no filter equal each sample's total mutations", () => {
    const counts = selectionCounts(NO_FILTERS);
    for (const s of samples) expect(counts.get(s.id)).toBe(s.totalMutations);
  });
});
