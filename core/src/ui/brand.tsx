import { useId } from 'react';
import { CYAN_FRAME, CYAN_STAR, FRAME, LETTERS, LOGO_VIEWBOX, STAR_LEFT, STAR_RIGHT } from './brand-paths';

// Marchio STARNET, con i tracciati originali e solo nelle due versioni previste
// dalla guida: a colori (blu profondo e ciano) sui fondi chiari, bianca sui
// fondi scuri. Le classi .logo-main/.logo-accent prendono i colori dal tema
// (vedi styles.css). Nessuna ombra né effetto, nessuna animazione.

/** Logo completo: simbolo sopra la scritta STARNET, nelle proporzioni originali. */
export function BrandLogo({ width = 132, title = 'STARNET' }: { width?: number; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="brand-mark" width={width} height={(width * 1014) / 1228} viewBox={LOGO_VIEWBOX} role="img" aria-label={title}>
      <defs>
        <clipPath id={`${id}-cornice`}>
          <path d={FRAME} clipRule="evenodd" />
        </clipPath>
        <clipPath id={`${id}-stella`}>
          <path d={STAR_RIGHT} clipRule="evenodd" />
        </clipPath>
      </defs>
      <path className="logo-main" d={FRAME} fillRule="evenodd" />
      <polygon className="logo-accent" points={CYAN_FRAME} clipPath={`url(#${id}-cornice)`} />
      <path className="logo-main" d={STAR_LEFT} fillRule="evenodd" />
      <path className="logo-main" d={STAR_RIGHT} fillRule="evenodd" />
      <polygon className="logo-accent" points={CYAN_STAR} clipPath={`url(#${id}-stella)`} />
      {LETTERS.map((d) => (
        <path key={d} className="logo-main" d={d} fillRule="evenodd" />
      ))}
    </svg>
  );
}
