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
  label: `${m.pos} ${m.ref}→${m.alt}`,   // position + change; gene and samples are on the cards
  type: m.type, effect: m.effect, effects: m.effects, impact: m.impact,
  gene: m.gene, protein: m.protein, count: m.count, freq: m.freq, cls: m.class, carriers: m.carriers,
}));

// ---- Filters: Impact, Gene ----------------------------------------------------------------------
// Every option comes from the data (build_explorer_json.py lists the impacts; genes come from the
// mutations), so a new impact or gene in new VCFs shows up in its dropdown without code changes.
// The effect is not a filter (mentor feedback); it is shown in full on the mutation card.
export type Field = "impact" | "gene";
export type Filters = Record<Field, string>;
export const FIELDS: Field[] = ["impact", "gene"];

// Dropdown values meaning "no filter" (for any field) and "all mutations of the selection".
export const ANY = "__any__";
export const ALL_MUTATIONS = "__all__";
export const NO_FILTERS: Filters = { impact: ANY, gene: ANY };

// A mutation passes when it matches every chosen filter. Each mutation has exactly one impact and
// one gene, so the option counts add up to the number of mutations.
function matches(s: Snp, field: Field, value: string) {
  return value === ANY || s[field] === value;
}

function passes(s: Snp, f: Filters, skip?: Field) {
  return FIELDS.every((field) => field === skip || matches(s, field, f[field]));
}

// Mutations of the selection, most common first.
export function mutationsFor(f: Filters) {
  return snps.filter((s) => passes(s, f)).sort((a, b) => b.count - a.count || a.position - b.position);
}

// Display names, made from the data values (no fixed list). Type names are for the mutation card.
const TYPE_NAMES: Record<string, string> = { snp: "SNP", mnp: "MNP", ins: "Insertion", del: "Deletion", complex: "Complex" };
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export function prettyEffect(effect: string) {
  return capital(effect.replace(/_variant$/, "").replaceAll("_", " "));   // missense_variant → Missense
}
export function typeName(type: string) {
  return TYPE_NAMES[type] ?? capital(type);   // del → Deletion; an unknown type is still shown
}
// Order of each dropdown: impacts by severity (HIGH → MODERATE → LOW → MODIFIER, from the JSON
// meta), genes by name (LSDV001 … LSDV156 follow the genome). Impacts not in the meta list go last.
const IMPACT_ORDER: string[] = data.meta.impacts;

// Options for one dropdown, given the other active filters: only values that still have
// mutations, each with its count.
export function optionsFor(field: Field, f: Filters) {
  const counts = new Map<string, number>();
  for (const s of snps) {
    if (!passes(s, f, field)) continue;
    const v = s[field];
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const rank = (v: string) => {
    if (field === "gene") return 0;
    const i = IMPACT_ORDER.indexOf(v);
    return i < 0 ? Infinity : i;
  };
  return [...counts]
    .map(([value, count]) => ({ value, label: value, count }))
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
