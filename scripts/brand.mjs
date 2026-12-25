// Genera core/src/ui/brand-paths.ts dai master vettoriali ufficiali in brand/
// (uso: node scripts/brand.mjs, dalla radice del progetto). I tracciati sono
// copiati così come sono: l'interfaccia li ricompone senza modificarne forme
// o proporzioni, come chiede la guida del marchio.
// Scrive anche android/res/drawable/simbolo.xml, il simbolo bianco dell'app Android.
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const svg = fs.readFileSync(new URL('brand/STARNET_22_Logo_Colore.svg', root), 'utf8');
const symbol = fs.readFileSync(new URL('brand/STARNET_22_Simbolo_Colore.svg', root), 'utf8');

const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1];
const paths = new Map([...svg.matchAll(/<path id="([^"]+)" d="([^"]+)"/g)].map((m) => [m[1], m[2]]));
const clips = new Map([...svg.matchAll(/<clipPath id="([^"]+)"><path d="([^"]+)"/g)].map((m) => [m[1], m[2]]));
const accents = [...svg.matchAll(/<polygon [^>]*\/>/g)].map((m) => ({
  points: attr(m[0], 'points'),
  fill: attr(m[0], 'fill'),
  clip: /url\(#([^)]+)\)/.exec(attr(m[0], 'clip-path') ?? '')?.[1],
}));

// I ritagli delle parti ciano coincidono con la cornice e con la metà destra della stella.
if (clips.get('clip-frame') !== paths.get('frame')) throw new Error('clip-frame diverso dalla cornice');
if (clips.get('clip-star-right') !== paths.get('star-right')) throw new Error('clip-star-right diverso dalla stella');
if (accents.length !== 2 || accents.some((a) => a.fill !== '#00B9FE')) throw new Error('parti ciano inattese');
const letters = [...paths.keys()].filter((k) => k.startsWith('letter-')).sort();
if (letters.length !== 7) throw new Error('scritta STARNET incompleta');
const symbolViewBox = attr(/<svg [^>]*>/.exec(symbol)[0], 'viewBox');
const logoViewBox = attr(/<svg [^>]*>/.exec(svg)[0], 'viewBox');
const navy = [...new Set([...svg.matchAll(/fill="(#022D62)"/g)].map((m) => m[1]))];
if (navy.length !== 1) throw new Error('blu profondo non trovato');

const q = JSON.stringify;
const out = `// Tracciati del marchio STARNET (master vettoriale, versione 22).
// Generato da scripts/brand.mjs a partire da brand/*.svg: non modificare a mano.

export const BRAND_NAVY = '#022D62';
export const BRAND_CYAN = '#00B9FE';

/** Riquadri originali: solo simbolo e logo completo (simbolo sopra la scritta). */
export const SYMBOL_VIEWBOX = ${q(symbolViewBox)};
export const LOGO_VIEWBOX = ${q(logoViewBox)};

/** Cornice esagonale (anello, regola evenodd). */
export const FRAME = ${q(paths.get('frame'))};
/** Metà sinistra e destra della stella: tra le due corre il canale a S. */
export const STAR_LEFT = ${q(paths.get('star-left'))};
export const STAR_RIGHT = ${q(paths.get('star-right'))};
/** Zone ciano della versione a colori: ritagliate dalla cornice e dalla metà destra della stella. */
export const CYAN_FRAME = ${q(accents.find((a) => a.clip === 'clip-frame').points)};
export const CYAN_STAR = ${q(accents.find((a) => a.clip === 'clip-star-right').points)};
/** Lettere della scritta, nell'ordine S T A R N E T. */
export const LETTERS: readonly string[] = ${q(letters.map((k) => paths.get(k)))};
`;
fs.writeFileSync(new URL('core/src/ui/brand-paths.ts', root), out);
console.log(`Scritto core/src/ui/brand-paths.ts (${out.length} caratteri, ${letters.length} lettere)`);

// App Android: il simbolo bianco, per l'icona (sul blu profondo) e per la schermata d'avvio. Il riquadro è quello delle icone adattive,
// 108dp: resta sempre visibile solo un cerchio di 66dp al centro, e a questa scala il simbolo ci sta dentro (54dp di altezza).
const bianco = fs.readFileSync(new URL('brand/STARNET_22_Simbolo_Bianco.svg', root), 'utf8');
const [bx, by, bl, bh] = attr(/<svg [^>]*>/.exec(bianco)[0], 'viewBox').split(' ').map(Number);
const parti = [...bianco.matchAll(/<path id="[^"]+" d="([^"]+)" fill="#FFFFFF" fill-rule="evenodd"\/>/g)].map((m) => m[1]);
if (parti.length !== 3) throw new Error('simbolo bianco inatteso');
const SCALA = 0.0765;
const vettore = `<?xml version="1.0" encoding="utf-8"?>
<!-- Il simbolo STARNET bianco. Generato da scripts/brand.mjs a partire da brand/STARNET_22_Simbolo_Bianco.svg: non modificare a mano. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <group android:scaleX="${SCALA}" android:scaleY="${SCALA}"
        android:translateX="${+(54 - (bx + bl / 2) * SCALA).toFixed(4)}" android:translateY="${+(54 - (by + bh / 2) * SCALA).toFixed(4)}">
${parti.map((d) => `        <path android:fillColor="#FFFFFF" android:fillType="evenOdd" android:pathData="${d}" />`).join('\n')}
    </group>
</vector>
`;
fs.mkdirSync(new URL('android/res/drawable/', root), { recursive: true });
fs.writeFileSync(new URL('android/res/drawable/simbolo.xml', root), vettore);
console.log('Scritto android/res/drawable/simbolo.xml');
