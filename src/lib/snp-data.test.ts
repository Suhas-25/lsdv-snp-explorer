import { describe, expect, it } from "vitest";
import data from "@/data/explorer_data.json";
import {
  ANY, NO_FILTERS, changeFilter, mutationsFor, optionName, optionsFor, prettyEffect, samples, selectionCounts, snps,
  type Filters,
} from "./snp-data";

const only = (f: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...f });
const keys = (f: Partial<Filters>) => mutationsFor(only(f)).map((m) => m.key);

describe("Filter options come from the data", () => {
  it("offers every type, impact and effect listed in the JSON, nothing hardcoded", () => {
    expect(optionsFor("type", NO_FILTERS).map((o) => o.value).sort()).toEqual([...data.meta.types].sort());
    expect(optionsFor("impact", NO_FILTERS).map((o) => o.value)).toEqual(data.meta.impacts);
    expect(optionsFor("effect", NO_FILTERS).map((o) => o.value)).toEqual(data.meta.effects);
  });
  it("orders impacts by severity and effects from most to least common", () => {
    expect(data.meta.impacts).toEqual(["HIGH", "MODERATE", "LOW", "MODIFIER"]);
    const counts = optionsFor("effect", NO_FILTERS).map((o) => o.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });
  it("makes readable names from the snpEff values", () => {
    expect(prettyEffect("missense_variant")).toBe("Missense");
    expect(prettyEffect("disruptive_inframe_deletion")).toBe("Disruptive inframe deletion");
    expect(optionName("type", "del")).toBe("Deletion");
    expect(optionName("type", "snp")).toBe("SNP");
    expect(optionName("type", "something_new")).toBe("Something_new");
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
  it("Type and Impact counts add up to exactly the number of mutations", () => {
    for (const field of ["type", "impact"] as const)
      expect(optionsFor(field, NO_FILTERS).reduce((n, o) => n + o.count, 0)).toBe(snps.length);
  });
});

describe("Filters work together", () => {
  it("combines filters: insertion + frameshift = 6 frameshift insertions", () => {
    const list = mutationsFor(only({ type: "ins", effect: "frameshift_variant" }));
    expect(list.length).toBe(6); // 5 plain frameshift + 13856:T>TA (frameshift + stop lost + splice)
    expect(list.every((m) => m.type === "ins" && m.effects.includes("frameshift_variant"))).toBe(true);
  });
  it("shows only options that still have mutations, with counts that follow the other filters", () => {
    const f = only({ type: "snp" });
    const effects = optionsFor("effect", f).map((o) => o.value);
    expect(effects).not.toContain("frameshift_variant");
    for (const o of optionsFor("effect", f)) expect(mutationsFor({ ...f, effect: o.value }).length).toBe(o.count);
    for (const o of optionsFor("gene", f)) expect(mutationsFor({ ...f, gene: o.value }).length).toBe(o.count);
  });
  it("resets a filter that would leave nothing (SNP chosen after Frameshift)", () => {
    const next = changeFilter(only({ effect: "frameshift_variant" }), "type", "snp");
    expect(next).toEqual(only({ type: "snp", effect: ANY }));
    expect(changeFilter(only({ effect: "missense_variant" }), "type", "snp")).toEqual(only({ type: "snp", effect: "missense_variant" }));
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
