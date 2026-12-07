import { describe, expect, it } from "vitest";
import data from "@/data/explorer_data.json";
import {
  ANY, NO_FILTERS, changeFilter, mutationsFor, optionsFor, prettyEffect, samples, selectionCounts, snps, typeName,
  type Filters,
} from "./snp-data";

const only = (f: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...f });
const keys = (f: Partial<Filters>) => mutationsFor(only(f)).map((m) => m.key);

describe("Filter options come from the data", () => {
  it("offers every impact listed in the JSON and every gene, nothing hardcoded", () => {
    expect(optionsFor("impact", NO_FILTERS).map((o) => o.value)).toEqual(data.meta.impacts);
    expect(optionsFor("gene", NO_FILTERS).length).toBe(new Set(snps.map((s) => s.gene).filter(Boolean)).size);
  });
  it("orders impacts by severity and genes by name", () => {
    expect(optionsFor("impact", NO_FILTERS).map((o) => o.value)).toEqual(["HIGH", "MODERATE", "LOW", "MODIFIER"]);
    expect(optionsFor("gene", NO_FILTERS).map((o) => o.value).slice(0, 3)).toEqual(["LSDV003", "LSDV005", "LSDV006"]);
  });
  it("Impact counts add up to exactly the number of mutations (one impact per mutation)", () => {
    expect(optionsFor("impact", NO_FILTERS).map((o) => o.count)).toEqual([82, 68, 83, 40]);
    expect(optionsFor("impact", NO_FILTERS).reduce((n, o) => n + o.count, 0)).toBe(snps.length);
    expect(snps.length).toBe(273);
  });
  it("makes readable names for the mutation cards", () => {
    expect(prettyEffect("missense_variant")).toBe("Missense");
    expect(prettyEffect("disruptive_inframe_deletion")).toBe("Disruptive inframe deletion");
    expect(typeName("del")).toBe("Deletion");
    expect(typeName("snp")).toBe("SNP");
    expect(typeName("something_new")).toBe("Something_new");
  });
  it("labels mutations by position and change only", () => {
    expect(snps.find((s) => s.key === "57913:GCGA>G")?.label).toBe("57913 GCGA→G");
  });
});

describe("Impact and Gene filters work together", () => {
  it("lists only mutations of the chosen impact, never twice", () => {
    const high = mutationsFor(only({ impact: "HIGH" }));
    expect(high.every((m) => m.impact === "HIGH")).toBe(true);
    expect(new Set(high.map((m) => m.key)).size).toBe(high.length);
    expect(keys({ impact: "HIGH" })).toContain("18619:AA>T");
  });
  it("All impacts lists all 273 mutations", () => {
    expect(new Set(keys({})).size).toBe(snps.length);
  });
  it("shows only genes that have the chosen impact, with counts that follow it", () => {
    const f = only({ impact: "HIGH" });
    for (const o of optionsFor("gene", f)) expect(mutationsFor({ ...f, gene: o.value }).length).toBe(o.count);
    for (const o of optionsFor("impact", only({ gene: "LSDV026" }))) expect(keys({ gene: "LSDV026", impact: o.value }).length).toBe(o.count);
  });
  it("resets the gene when it has no mutations of the new impact", () => {
    const gene = optionsFor("gene", only({ impact: "MODIFIER" })).find((o) => !keys({ gene: o.value, impact: "HIGH" }).length)!.value;
    expect(changeFilter(only({ impact: "MODIFIER", gene }), "impact", "HIGH")).toEqual(only({ impact: "HIGH", gene: ANY }));
    expect(changeFilter(only({ impact: "HIGH", gene: "LSDV026" }), "impact", "HIGH")).toEqual(only({ impact: "HIGH", gene: "LSDV026" }));
  });
  it("orders the mutation list from most to least common", () => {
    const counts = mutationsFor(only({ impact: "HIGH" })).map((m) => m.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });
  it("narrows to one gene (LSDV047 frameshift at 41403 is HIGH impact)", () => {
    expect(keys({ impact: "HIGH", gene: "LSDV047" })).toContain("41403:GA>G");
    expect(mutationsFor(only({ gene: "LSDV047" })).every((m) => m.gene === "LSDV047")).toBe(true);
  });
});

describe("Combined effects are kept whole for the card", () => {
  it("18619:AA>T keeps both parts of frameshift + stop gained", () => {
    const m = snps.find((s) => s.key === "18619:AA>T")!;
    expect(m.effects.map(prettyEffect).join(" + ")).toBe("Frameshift + Stop gained");
  });
});

describe("Per-sample counts", () => {
  it("with no filter equal each sample's total mutations", () => {
    const counts = selectionCounts(NO_FILTERS);
    for (const s of samples) expect(counts.get(s.id)).toBe(s.totalMutations);
  });
  it("per impact add up to each sample's total", () => {
    const sum = new Map<string, number>();
    for (const i of data.meta.impacts) for (const [id, n] of selectionCounts(only({ impact: i }))) sum.set(id, (sum.get(id) ?? 0) + n);
    for (const s of samples) expect(sum.get(s.id)).toBe(s.totalMutations);
  });
});
