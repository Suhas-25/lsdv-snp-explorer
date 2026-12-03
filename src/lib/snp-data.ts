// Data comes from lvl_2_explore/scripts: build_matrix.py → build_explorer_json.py → explorer_data.json.
// Each mutation lists its carriers (GenBank IDs), which is the samples × mutations matrix in compact form.
import data from "@/data/explorer_data.json";

type RawSample = (typeof data.samples)[number];
type RawMutation = (typeof data.mutations)[number];

export type Sample = {
  id: string;            // GenBank ID (without version), the key used everywhere
  sampleId: string;      // lab name, e.g. NCL-BAIF-LSDV063
  state: string;
  stateLgd: number | null;
  district: string;      // name as in the sample sheet (e.g. "Angul")
  districtLgd: string;   // LGD code as text; joins samples to the district shapes on the map
  location: string;
  type: string;
  host: string;
  date: string;          // YYYY-MM-DD, "" when unknown
  totalMutations: number;
  privateMutations: number;
  effects: Record<string, number>;
};

export type Snp = {
  key: string; position: number; ref: string; alt: string; label: string;
  type: string; effect: string; effects: string[]; impact: string; gene: string; protein: string;
  count: number; freq: number; cls: string; carriers: string[];
};

export const reference = data.meta.reference;

export const samples: Sample[] = data.samples.map((s: RawSample) => ({
  id: s.id, sampleId: s.sample_id, state: s.state, stateLgd: s.state_lgd,
  district: s.district_label || s.district, districtLgd: String(s.district_lgd ?? ""),
  location: s.location, type: s.sample_type, host: s.host, date: s.date ?? "",
  totalMutations: s.total_mutations, privateMutations: s.private_mutations,
  effects: s.effects as Record<string, number>,
}));

export const snps: Snp[] = data.mutations.map((m: RawMutation) => ({
  key: m.key, position: m.pos, ref: m.ref, alt: m.alt,
  label: `${m.pos} ${m.ref}→${m.alt}${m.gene ? ` · ${m.gene}` : ""}`,
  type: m.type, effect: m.effect, effects: m.effects, impact: m.impact,
  gene: m.gene, protein: m.protein, count: m.count, freq: m.freq, cls: m.class, carriers: m.carriers,
}));

// ---- Filters: Variant type, Impact, Effect, Gene ----------------------------------------------
// Every option comes from the data (build_explorer_json.py lists types, impacts and effects), so a
// new value in new VCFs shows up in its dropdown without code changes.
export type Field = "type" | "impact" | "effect" | "gene";
export type Filters = Record<Field, string>;
export const FIELDS: Field[] = ["type", "impact", "effect", "gene"];

// Dropdown values meaning "no filter" (for any field) and "all mutations of the selection".
export const ANY = "__any__";
export const ALL_MUTATIONS = "__all__";
export const NO_FILTERS: Filters = { type: ANY, impact: ANY, effect: ANY, gene: ANY };

// A mutation passes when it matches every chosen filter. Effect matches on any part of a combined
// effect: "frameshift_variant&stop_gained" is found under Frameshift and under Stop gained, and is
// still one mutation (never listed twice).
function matches(s: Snp, field: Field, value: string) {
  if (value === ANY) return true;
  return field === "effect" ? s.effects.includes(value) : s[field] === value;
}

function passes(s: Snp, f: Filters, skip?: Field) {
  return FIELDS.every((field) => field === skip || matches(s, field, f[field]));
}

// Mutations of the selection, most common first.
export function mutationsFor(f: Filters) {
  return snps.filter((s) => passes(s, f)).sort((a, b) => b.count - a.count || a.position - b.position);
}

// Display names, made from the data values (no fixed list).
const TYPE_NAMES: Record<string, string> = { snp: "SNP", mnp: "MNP", ins: "Insertion", del: "Deletion", complex: "Complex" };
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export function prettyEffect(effect: string) {
  return capital(effect.replace(/_variant$/, "").replaceAll("_", " "));   // missense_variant → Missense
}
export function optionName(field: Field, value: string) {
  if (field === "type") return TYPE_NAMES[value] ?? capital(value);
  if (field === "effect") return prettyEffect(value);
  return value;
}

// Order of each dropdown: types by count, impacts by severity, effects by count (all from the
// JSON meta), genes by name (LSDV001 … LSDV156 follow the genome). Values not in the meta lists go last.
const ORDER: Record<Exclude<Field, "gene">, string[]> = {
  type: data.meta.types, impact: data.meta.impacts, effect: data.meta.effects,
};

// Options for one dropdown, given the other active filters: only values that still have
// mutations, each with its count. Counts for Effect can add up to more than the mutation total,
// because a combined-effect mutation counts under each of its parts.
export function optionsFor(field: Field, f: Filters) {
  const counts = new Map<string, number>();
  for (const s of snps) {
    if (!passes(s, f, field)) continue;
    const values = field === "effect" ? s.effects : [s[field]];
    for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const rank = (v: string) => {
    if (field === "gene") return 0;
    const i = ORDER[field].indexOf(v);
    return i < 0 ? Infinity : i;
  };
  return [...counts]
    .map(([value, count]) => ({ value, label: optionName(field, value), count }))
    .sort((a, b) => rank(a.value) - rank(b.value) || a.value.localeCompare(b.value, undefined, { numeric: true }));
}

// After one filter changes, any other filter whose value no longer has mutations goes back to
// "All", so the selection never ends up empty because of an old choice.
export function changeFilter(f: Filters, field: Field, value: string): Filters {
  const next = { ...f, [field]: value };
  let changed = true;
  while (changed) {
    changed = false;
    for (const other of FIELDS) {
      if (other === field || next[other] === ANY) continue;
      if (!optionsFor(other, next).some((o) => o.value === next[other])) { next[other] = ANY; changed = true; }
    }
  }
  return next;
}

// For "All …" mode: how many of the selected mutations each sample carries.
export function selectionCounts(f: Filters) {
  const counts = new Map<string, number>();
  for (const m of mutationsFor(f))
    for (const id of m.carriers) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export function samplesWithSnp(snp: Snp) {
  const carriers = new Set(snp.carriers);
  return samples.filter((s) => carriers.has(s.id)).map((s) => ({ ...s, status: "Present" }));
}

// Colour by state only: per-district shades stop being distinguishable once a state has many
// districts. District names are shown in the map labels and the district panel instead.
const stateColor: Record<string, string> = { Maharashtra: "var(--mh)", Odisha: "var(--od)" };
export function districtTone(state: string, _district?: string) {
  return stateColor[state] ?? "var(--primary)";
}
