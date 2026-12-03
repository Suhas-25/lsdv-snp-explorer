import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Dna, MapPinned, CalendarRange, Activity } from "lucide-react";
import { DistrictPanel } from "@/components/DistrictPanel";
import { IndiaMap } from "@/components/IndiaMap";
import { Timeline } from "@/components/Timeline";
import { collectionEvents, collectionPlayback, DATE_HOLD_MS, DATE_TRAVEL_MS, filterCollectionDate } from "@/lib/collection-timeline";
import {
  ALL_MUTATIONS, ANY, NO_FILTERS, mutationsFor, optionName, optionsFor, prettyEffect, reference, samples, samplesWithSnp,
  changeFilter, selectionCounts, snps, type Field, type Filters,
} from "@/lib/snp-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Mutation Distribution | LSDV Genomic Surveillance" },
      { name: "description", content: "Interactive map and timeline of LSDV samples carrying a selected mutation across India." },
      { property: "og:title", content: "Mutation Distribution | LSDV" },
      { property: "og:description", content: "Explore where Lumpy Skin Disease Virus mutations are circulating in India." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

// The four filters, in header order. All options come from the data.
const FILTER_MENUS: { field: Field; title: string; all: string; width: string }[] = [
  { field: "type", title: "Variant type", all: "All types", width: "min-w-[130px]" },
  { field: "impact", title: "Impact", all: "All impacts", width: "min-w-[130px]" },
  { field: "effect", title: "Effect", all: "All effects", width: "w-[230px]" },
  { field: "gene", title: "Gene", all: "All genes", width: "min-w-[140px]" },
];
// Words for the active filters, e.g. "HIGH-impact frameshift deletion mutations in LSDV047".
function describe(f: Filters) {
  const words = [
    f.impact !== ANY && `${f.impact}-impact`,
    f.effect !== ANY && prettyEffect(f.effect).toLowerCase(),
    f.type !== ANY && optionName("type", f.type).replace(/^(?!SNP|MNP)./, (c) => c.toLowerCase()),
    "mutations",
  ].filter(Boolean).join(" ");
  return `${words}${f.gene !== ANY ? ` in ${f.gene}` : ""}`;
}
// All mutations are offered. Those found in every sample are listed in their own section after
// the ones that vary between samples, and are never picked by default (they light up every district).
type Option = ReturnType<typeof mutationsFor>[number];
const firstKey = (list: Option[]) => (list.find((m) => m.cls !== "core") ?? list[0])?.key ?? ALL_MUTATIONS;

function Panel({ icon: Icon, title, children, className = "", dense = false }: { icon: typeof Dna; title: string; children: React.ReactNode; className?: string; dense?: boolean }) {
  return (
    <section className={`panel panel-hover min-w-0 ${dense ? "panel-tight" : ""} ${className}`}>
      <h2 className={`flex items-center gap-2 font-display font-semibold text-foreground ${dense ? "mb-2 text-sm" : "mb-4 text-base"}`}>
        <span className={`grid place-items-center rounded-md bg-primary/10 text-primary ${dense ? "h-6 w-6" : "h-7 w-7"}`}><Icon className={dense ? "h-3.5 w-3.5" : "h-4 w-4"} /></span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Index() {
  const [hover, setHover] = useState<string | null>(null);

  // Variant type · Impact · Effect · Gene filters → Mutation. Each filter's options and counts
  // follow the other active filters.
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const menus = useMemo(() => FILTER_MENUS.map((m) => ({ ...m, options: optionsFor(m.field, filters) })), [filters]);
  const options = useMemo(() => mutationsFor(filters), [filters]);
  const [key, setKey] = useState(() => firstKey(mutationsFor(NO_FILTERS)));
  const allMode = key === ALL_MUTATIONS;
  const snp = allMode ? null : snps.find((s) => s.key === key) ?? null;
  const counts = useMemo(() => (allMode ? selectionCounts(filters) : null), [allMode, filters]);
  const scope = describe(filters);
  const countLabel = scope;

  const hits = useMemo(() => {
    if (counts) return samples.filter((s) => (counts.get(s.id) ?? 0) > 0).map((s) => ({ ...s, status: `${counts.get(s.id)} mutations` }));
    return snp ? samplesWithSnp(snp) : [];
  }, [counts, snp]);

  const [elapsed, setElapsed] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  // State filter: click a state on the map (any state with samples) to show only that state.
  const [filter, setFilter] = useState<string | null>(null);
  const stateHits = filter ? hits.filter((h) => h.state === filter) : hits;
  const dates = collectionEvents(stateHits.filter((h) => h.date)).map(([date]) => date);
  const frame = elapsed === null ? null : collectionPlayback(dates, elapsed);
  const selectedDate = frame?.date ?? null;
  // Camera follows playback: it settles on the current date's districts and starts gliding toward the next date's while the cursor travels.
  const cameraDate = frame ? (frame.dwelling ? frame.date : dates[dates.indexOf(frame.date) + 1] ?? frame.date) : null;
  // District panel: hover highlights a district on the map; click zooms to it (playback takes over the camera while playing).
  const [pickDistrict, setPickDistrict] = useState<string | null>(null);
  const [hoverDistrict, setHoverDistrict] = useState<string | null>(null);
  const zoomTo = cameraDate ? [...new Set(filterCollectionDate(stateHits, cameraDate).map((h) => h.districtLgd))] : pickDistrict ? [pickDistrict] : null;
  useEffect(() => {
    if (!playing) return;
    let frameId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = now - last;
      last = now;
      setElapsed((current) => (current ?? 0) + delta);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [playing]);
  useEffect(() => {
    if (frame?.complete) setPlaying(false);
  }, [frame?.complete]);
  const resetTimeline = () => { setPlaying(false); setElapsed(null); setHover(null); };
  const playPause = () => {
    if (playing) { setPlaying(false); return; }
    if (elapsed === null || frame?.complete) setElapsed(0);
    setHover(null); setPickDistrict(null);
    setPlaying(true);
  };
  const carriers = new Set(filterCollectionDate(hits, selectedDate).map((h) => h.id));
  const visible = filterCollectionDate(samples, selectedDate);
  const seek = (date: string) => {
    const index = dates.indexOf(date);
    if (index < 0) return;
    setPlaying(false); setElapsed(index * (DATE_HOLD_MS + DATE_TRAVEL_MS)); setHover(null);
  };
  const sampledStates = new Set(samples.map((s) => s.state));
  const toggle = (state: string | null) => { resetTimeline(); setFilter((c) => (state === null || c === state ? null : state)); };

  // Changing a filter resets any other filter left with no mutations, then jumps to the most common
  // varying mutation of the new list (or to "All" when a single gene is chosen: a gene-centred view).
  const chooseFilter = (field: Field, value: string) => {
    resetTimeline();
    const next = changeFilter(filters, field, value);
    setFilters(next);
    setKey(next.gene !== ANY ? ALL_MUTATIONS : firstKey(mutationsFor(next)));
  };
  const filterName = (field: Field) => (filters[field] === ANY ? FILTER_MENUS.find((m) => m.field === field)!.all : optionName(field, filters[field]));

  const cards: [string, string | number][] = allMode
    ? [
        ["Variant type", filterName("type")], ["Impact", filterName("impact")], ["Effect", filterName("effect")],
        ["Gene", filterName("gene")], ["Mutations", options.length],
        ["Samples with ≥1", `${hits.length} of ${samples.length}`],
        ["Most in one sample", Math.max(0, ...[...(counts?.values() ?? [])])],
      ]
    : snp
      ? [
          ["Position", snp.position], ["Change", `${snp.ref}→${snp.alt}`], ["Gene", snp.gene || "—"], ["Protein", snp.protein || "—"],
          ["Type", optionName("type", snp.type)], ["Effect", snp.effects.map(prettyEffect).join(" + ") || "—"], ["Impact", snp.impact || "—"],
          ["Samples", `${snp.count} of ${samples.length} (${Math.round(snp.freq * 100)}%)`],
        ]
      : [];

  return (
    <div className="min-h-screen bg-background">
      <header className="hero-band">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end gap-4 px-6 py-3">
          <div className="w-full">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] opacity-75">LSDV Genomic Surveillance</p>
            <h1 className="font-display text-xl font-bold md:text-2xl">Mutation Distribution</h1>
            <p className="font-mono text-[11px] opacity-75">Reference {reference} · {samples.length} NCL-BAIF isolates (Dharini snippy-fasta) · {snps.length} mutations · {new Set(samples.map((s) => s.state)).size} states</p>
          </div>
          {menus.map((m) => (
            <label key={m.field} className={`flex ${m.width} flex-col gap-0.5`}>
              <span className="text-[11px] font-medium uppercase tracking-wider opacity-80">{m.title}</span>
              <select value={filters[m.field]} onChange={(e) => chooseFilter(m.field, e.target.value)} className="snp-select">
                <option value={ANY}>{m.all} ({m.field === "gene" ? m.options.length : mutationsFor({ ...filters, [m.field]: ANY }).length})</option>
                {m.options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
              </select>
            </label>
          ))}
          <label className="flex min-w-[260px] flex-1 flex-col gap-0.5">
            <span className="text-[11px] font-medium uppercase tracking-wider opacity-80">Mutation</span>
            <select value={key} onChange={(e) => { resetTimeline(); setKey(e.target.value); }} className="snp-select">
              <option value={ALL_MUTATIONS}>All {scope} ({options.length})</option>
              {([["Varies between samples", options.filter((s) => s.cls !== "core")], ["Found in all samples", options.filter((s) => s.cls === "core")]] as const)
                .filter(([, list]) => list.length)
                .map(([title, list]) => (
                  <optgroup key={title} label={`${title} (${list.length})`}>
                    {list.map((s) => <option key={s.key} value={s.key}>{s.label} · {s.count}/{samples.length}</option>)}
                  </optgroup>
                ))}
            </select>
          </label>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-6 py-6">
        {/* Samples carrying the selection: one slim full-width bar, so it lines up with the panels below. */}
        <button type="button" onClick={() => toggle(null)} title="Show all samples"
          className={`panel panel-hover stat-pop relative flex w-full flex-wrap items-center gap-x-5 gap-y-1 overflow-hidden !py-3 text-left`}>
          <span className="absolute inset-y-0 left-0 w-1 bg-primary" />
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{allMode ? `Samples with ${scope}` : "Samples with mutation"}</p>
            <p className="font-display leading-tight text-foreground">
              <span className="text-2xl font-bold">{hits.length}</span>
              <span className="text-sm text-muted-foreground"> of {samples.length} sequenced</span>
            </p>
          </div>
          <div className="h-2 min-w-[120px] flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${samples.length ? (hits.length / samples.length) * 100 : 0}%` }} />
          </div>
          <span className="font-mono text-sm font-semibold text-foreground">{samples.length ? Math.round((hits.length / samples.length) * 100) : 0}%</span>
        </button>

        <div className="min-w-0 space-y-4">
            <Panel icon={Dna} title={allMode ? `All ${scope}` : "Selected mutation"}>
              {cards.length ? (
                <dl className="grid grid-cols-2 gap-3 font-mono text-sm sm:grid-cols-4">
                  {cards.map(([k, v]) => (
                    <div key={k} className="tile-pop min-w-0 rounded-lg bg-muted px-3 py-2"><dt className="text-[11px] uppercase text-muted-foreground">{k}</dt><dd className="truncate text-lg font-semibold text-foreground" title={String(v)}>{v}</dd></div>
                  ))}
                </dl>
              ) : <p className="text-sm text-muted-foreground">No {countLabel}. Change a filter.</p>}
            </Panel>
          <Panel icon={MapPinned} title="Geographic distribution" dense>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {filter ? (
                <>
                  <span>Showing <b className="text-foreground">{filter}</b> only ({stateHits.length} of {hits.length} samples)</span>
                  <button type="button" onClick={() => toggle(null)} className="rounded-md border border-border px-2 py-0.5 font-medium text-foreground hover:bg-muted">Show all states ✕</button>
                </>
              ) : <span>Click a state on the map to show only that state</span>}
            </div>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_250px]">
              <div className="h-[min(65vh,600px)] min-h-[340px] w-full">
                <IndiaMap active={allMode || !!snp} all={visible} carriers={carriers} counts={counts} countLabel={countLabel} hover={hover} onHover={setHover} highlight={hoverDistrict ?? pickDistrict} focus={filter} blink={playing && !!frame?.dwelling} zoomTo={zoomTo} onStateClick={(n) => sampledStates.has(n) && toggle(n)} />
              </div>
              <DistrictPanel all={visible} carriers={carriers} counts={counts} active={allMode || !!snp} focus={filter}
                selected={pickDistrict} onSelect={setPickDistrict} onHover={setHoverDistrict} className="max-h-80 lg:h-[min(65vh,600px)] lg:max-h-none" />
            </div>
            <div className="mt-1.5 border-t border-border/70 pt-1.5">
              <h3 className="mb-1 flex items-center gap-2 font-display text-sm font-semibold text-foreground">
                <span className="grid h-6 w-6 place-items-center rounded-md bg-primary/10 text-primary"><CalendarRange className="h-3.5 w-3.5" /></span>
                Collection timeline
              </h3>
              <Timeline hits={stateHits.filter((h) => h.date)} selectedDate={selectedDate} cursorTime={frame?.time ?? null} playing={playing} complete={frame?.complete ?? false} onPlayPause={playPause} onRestart={resetTimeline} onSeek={seek} />
            </div>
          </Panel>
        </div>

        <p className="flex items-center gap-2 text-xs text-muted-foreground"><Activity className="h-3.5 w-3.5" /> Samples are plotted at district centroids, matched by LGD code. Only samples carrying the selection are shown. Mutations found in all samples are listed last in the mutation menu. A mutation with a combined effect (e.g. frameshift + stop gained) is counted under each of its effects, so the Effect counts can add up to more than the number of mutations. State and national boundaries: DataMeet (official Survey of India outline); district boundaries: Dharini (LGD). Reference genome: {reference}</p>
      </main>
    </div>
  );
}
