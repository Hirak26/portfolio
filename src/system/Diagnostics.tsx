import { useEffect, useState } from 'react';
import { chooseQuality, readSignals, type Quality, type Signals } from './capabilities';

/**
 * A small panel reporting what this device can carry and which level of
 * detail the realm will give it. Renders nothing on the server or before the
 * probe returns, so it never disturbs hydration.
 */
export function Diagnostics() {
  const [report, setReport] = useState<{ signals: Signals; quality: Quality } | null>(null);

  useEffect(() => {
    let live = true;
    void readSignals().then((signals) => {
      if (live) setReport({ signals, quality: chooseQuality(signals) });
    });
    return () => {
      live = false;
    };
  }, []);

  if (!report) return null;
  const { signals: s, quality: q } = report;

  return (
    <details className="diagnostics">
      <summary>For the maesters: what this device can carry</summary>
      <dl>
        <dt>Level of detail</dt>
        <dd>
          {q.tier} — {q.reason}
        </dd>
        <dt>Graphics</dt>
        <dd>{s.gpu ?? 'not disclosed by the browser'}</dd>
        <dt>WebGPU / WebGL 2</dt>
        <dd>
          {s.webgpu ? 'yes' : 'no'} / {s.webgl2 ? 'yes' : 'no'}
        </dd>
        <dt>Cores / memory</dt>
        <dd>
          {s.cores ?? 'unknown'} / {s.memoryGb === null ? 'unknown' : `${s.memoryGb} GB or more`}
        </dd>
        <dt>Motion</dt>
        <dd>{q.motion === 'cuts' ? 'reduced: cuts instead of flights' : 'full'}</dd>
        <dt>Budget</dt>
        <dd>
          pixel ratio up to {q.pixelRatioCap}, {q.particles.toLocaleString('en-US')} particles, shadows{' '}
          {q.shadows ? 'on' : 'off'}, post-processing {q.postProcessing ? 'on' : 'off'}
        </dd>
      </dl>
    </details>
  );
}
