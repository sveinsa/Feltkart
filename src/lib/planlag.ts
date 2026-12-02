import { useEffect, useState } from 'react';

/**
 * Gjeldende reguleringsplaner som kartlag oppå bakgrunnen (WMS fra DiBK / Geonorge).
 * Lagnavnene hentes fra tjenestens GetCapabilities når laget slås på, slik at appen
 * følger tjenesten hvis lagene endres. Du kan overstyre lagnavnet i bakgrunnsvelgeren.
 */
export interface PlanOverlay {
  on: boolean;
  /** 0–1 */
  opacity: number;
  /** Eget lagnavn (kommaseparert) som overstyrer det appen finner selv */
  layers?: string;
}

export const PLAN_DEFAULT: PlanOverlay = { on: false, opacity: 0.7 };

export const PLAN_SERVICES: { id: string; name: string; url: string }[] = [
  { id: 'dibk', name: 'DiBK – Nasjonal arealplankartløsning', url: 'https://nap.ft.dibk.no/services/wms/reguleringsplaner/' },
  { id: 'geonorge', name: 'Geonorge – Reguleringsplaner', url: 'https://wms.geonorge.no/skwms1/wms.reguleringsplaner' },
];

export const PLAN_ATTRIBUTION = 'Reguleringsplaner © <a href="https://www.dibk.no/">DiBK</a> og kommunene';

export interface WmsLayer { name: string | null; title: string; children: WmsLayer[] }

const kids = (el: Element, local: string): Element[] =>
  Array.from(el.children).filter((c) => c.localName === local);

/** Leser lagtreet fra et WMS GetCapabilities-svar (1.1.1 eller 1.3.0). Gir null hvis svaret ikke er et WMS-svar. */
export function parseWmsLayers(xml: string): WmsLayer | null {
  let doc: Document;
  try { doc = new DOMParser().parseFromString(xml, 'text/xml'); } catch { return null; }
  if (doc.getElementsByTagName('parsererror').length) return null;
  const cap = Array.from(doc.getElementsByTagName('*')).find((e) => e.localName === 'Capability');
  if (!cap) return null;
  const rootEl = kids(cap, 'Layer')[0];
  if (!rootEl) return null;
  const walk = (el: Element): WmsLayer => ({
    name: kids(el, 'Name')[0]?.textContent?.trim() || null,
    title: kids(el, 'Title')[0]?.textContent?.trim() || '',
    children: kids(el, 'Layer').map(walk),
  });
  return walk(rootEl);
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

/** Velger hvilke lag som skal tegnes: eget valg, ellers «Vertikalnivå 2» (flatene på bakken), ellers rotlaget, ellers alle navngitte lag. */
export function pickLayers(root: WmsLayer, manual?: string): string[] {
  const own = (manual ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (own.length) return own;
  const all: WmsLayer[] = [];
  const flat = (l: WmsLayer) => { all.push(l); l.children.forEach(flat); };
  flat(root);
  const lvl2 = all.find((l) => l.name && /vertikalniva 2/.test(norm(l.title)));
  if (lvl2?.name) return [lvl2.name];
  if (root.name) return [root.name];
  return all.filter((l) => l.name && l.children.length === 0).slice(0, 12).map((l) => l.name!);
}

export interface PlanResolved { url: string; layers: string[]; serviceName: string }

let cache: Promise<{ url: string; serviceName: string; root: WmsLayer } | null> | null = null;

async function discover(fetchFn: typeof fetch): Promise<{ url: string; serviceName: string; root: WmsLayer } | null> {
  for (const s of PLAN_SERVICES) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 12000);
      const r = await fetchFn(`${s.url}${s.url.includes('?') ? '&' : '?'}service=WMS&request=GetCapabilities`, { signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) continue;
      const root = parseWmsLayers(await r.text());
      if (root) return { url: s.url, serviceName: s.name, root };
    } catch { /* prøv neste tjeneste */ }
  }
  return null;
}

/** Finner tjenesten og lagene (hentes én gang per økt; feil huskes ikke). */
export async function resolvePlanService(manual?: string, fetchFn: typeof fetch = fetch): Promise<PlanResolved | null> {
  if (!cache) cache = discover(fetchFn);
  const found = await cache;
  if (!found) {
    cache = null;
    // Får vi ikke lest lagene, men brukeren har skrevet inn lagnavn, prøver vi første tjeneste direkte
    const own = (manual ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    return own.length ? { url: PLAN_SERVICES[0].url, serviceName: PLAN_SERVICES[0].name, layers: own } : null;
  }
  return { url: found.url, serviceName: found.serviceName, layers: pickLayers(found.root, manual) };
}

/** Test: nullstill hurtigbufferet */
export const resetPlanCache = () => { cache = null; };

/** URL-mal for MapLibre (EPSG:3857-rute) */
export function wmsTileTemplate(url: string, layers: string[]): string {
  return `${url}${url.includes('?') ? '&' : '?'}service=WMS&version=1.3.0&request=GetMap&layers=${encodeURIComponent(layers.join(','))}`
    + '&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}';
}

export type PlanState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ok'; res: PlanResolved };

/** Henter tjeneste og lag når laget er slått på. */
export function usePlanService(on: boolean, manual?: string): PlanState {
  const [st, setSt] = useState<PlanState>({ status: 'off' });
  useEffect(() => {
    if (!on) { setSt({ status: 'off' }); return; }
    let alive = true;
    setSt({ status: 'loading' });
    resolvePlanService(manual).then((res) => { if (alive) setSt(res && res.layers.length ? { status: 'ok', res } : { status: 'error' }); });
    return () => { alive = false; };
  }, [on, manual]);
  return st;
}
