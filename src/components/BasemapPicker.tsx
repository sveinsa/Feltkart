import type { OrthoItem } from '../types';
import type { Project } from '../state';
import { BASEMAPS, customToBasemap } from '../lib/basemaps';
import { PLAN_DEFAULT, usePlanService } from '../lib/planlag';

interface Props {
  project: Project;
  onZoomTo: (id: string) => void;
}

export default function BasemapPicker({ project, onZoomTo }: Props) {
  const current = project.settings?.basemapId === 'nib' ? 'esri' : project.settings?.basemapId;
  const orthos = project.items.filter((i): i is OrthoItem => i.kind === 'ortho');
  const custom = customToBasemap(project.settings?.customBasemap);
  const all = custom ? [...BASEMAPS, custom] : BASEMAPS;
  const groups: Array<'Kart' | 'Ortofoto' | 'Ingen'> = ['Kart', 'Ortofoto', 'Ingen'];
  const plan = project.settings?.planOverlay ?? PLAN_DEFAULT;
  const planSvc = usePlanService(plan.on, plan.layers);
  const setPlan = (patch: Partial<typeof plan>) => project.updateSettings({ planOverlay: { ...plan, ...patch } });

  return (
    <div className="basemap-picker">
      {groups.map((g) => (
        <div key={g} className="bm-group">
          {g !== 'Ingen' && <h4>{g}</h4>}
          <div className="bm-options">
            {all.filter((b) => b.group === g).map((b) => (
              <label key={b.id} className={`bm-option${current === b.id ? ' on' : ''}`}>
                <input type="radio" name="basemap" checked={current === b.id} onChange={() => project.updateSettings({ basemapId: b.id })} />
                <span className={`bm-thumb bm-${b.id}`} />
                <span>{b.name}</span>
              </label>
            ))}
          </div>
        </div>
      ))}

      <div className="bm-group" data-testid="plan-group">
        <h4>Reguleringsplaner</h4>
        <div className="ortho-row">
          <label className="ortho-name">
            <input type="checkbox" className="chk" data-testid="plan-on" checked={plan.on} onChange={(e) => setPlan({ on: e.target.checked })} />
            <span>Vis gjeldende reguleringsplaner</span>
          </label>
          <div className="ortho-ctrl">
            <input type="range" min={0.1} max={1} step={0.05} value={plan.opacity} data-testid="plan-opacity"
              onChange={(e) => setPlan({ opacity: +e.target.value })} aria-label="Gjennomsiktighet reguleringsplaner" />
            <span className="muted small">{Math.round(plan.opacity * 100)} %</span>
          </div>
        </div>
        {plan.on && planSvc.status === 'loading' && <p className="muted small" data-testid="plan-status">Henter reguleringsplaner …</p>}
        {plan.on && planSvc.status === 'ok' && (
          <p className="muted small" data-testid="plan-status">Kilde: {planSvc.res.serviceName}. Lag: {planSvc.res.layers.join(', ')}.</p>
        )}
        {plan.on && planSvc.status === 'error' && (
          <p className="small plan-err" data-testid="plan-status">Fikk ikke kontakt med tjenesten for reguleringsplaner. Sjekk nettforbindelsen, eller skriv inn lagnavn under «Avansert».</p>
        )}
        <p className="muted small">Lagt oppå bakgrunnskartet, også i Terreng 3D. Planene vises fra ca. målestokk 1:10 000 og nærmere, og dekningen avhenger av kommunene.</p>
        <details className="plan-adv">
          <summary className="small">Avansert</summary>
          <label className="small">Lagnavn (valgfritt, kommaseparert)
            <input type="text" data-testid="plan-layers" value={plan.layers ?? ''} placeholder="Finnes automatisk"
              onChange={(e) => setPlan({ layers: e.target.value })} />
          </label>
        </details>
      </div>

      <div className="bm-group">
        <h4>Droneortofoto</h4>
        {orthos.length === 0 && <p className="muted small">Last opp en GeoTIFF fra drone for å bruke den som bakgrunn.</p>}
        {orthos.map((o) => (
          <div key={o.id} className="ortho-row">
            <label className="ortho-name">
              <input type="checkbox" className="chk" checked={!o.hidden} onChange={(e) => project.setVisible([o.id], e.target.checked)} />
              <span title={o.name}>{o.name}</span>
            </label>
            <div className="ortho-ctrl">
              <input type="range" min={0} max={1} step={0.05} value={o.opacity}
                onChange={(e) => project.saveItem({ ...o, opacity: +e.target.value })} aria-label="Gjennomsiktighet" />
              <span className="muted small">{Math.round(o.opacity * 100)} %</span>
              <button className="link-btn" onClick={() => onZoomTo(o.id)}>Zoom</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
