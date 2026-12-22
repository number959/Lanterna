// Il gas: un granello con la grandezza negativa è una macchia morbida, senza bordo. È l'unica aggiunta al motore di luce di Polaris.
import { readFileSync } from 'node:fs';
export const conGas = { name: 'gas', setup(b) { b.onLoad({ filter: /cielo\/luce\.ts$/ }, ({ path }) => {
  let s = readFileSync(path, 'utf8');
  for (const [a, z] of [['out vec3 c;flat out float g;', 'out vec3 c;flat out float g;flat out float w;'], ['c=vec3(0.);g=0.;return;}', 'c=vec3(0.);g=0.;w=0.;return;}'], ['float b=lente.z*d.x*clamp', 'w=d.x<0.?1.:0.;float b=lente.z*abs(d.x)*clamp'], ['g=smoothstep(8.,18.,m);', 'g=d.x<0.?0.:smoothstep(8.,18.,m);'], ['min(m,110.)', 'min(m,d.x<0.?260.:110.)'], ['in vec3 c;flat in float g;out vec4 o;', 'in vec3 c;flat in float g;flat in float w;out vec4 o;'], ['o=vec4(c*mix(', 'if(w>.5){float q=1.-r;o=vec4(c*q*q*q,1.);return;}o=vec4(c*mix('], ['espo: 1, alone: 0.55', 'espo: (this as unknown as { espo?: number }).espo ?? 1, alone: (this as unknown as { alone?: number }).alone ?? 0.55'], ['Math.min(2, globalThis.devicePixelRatio || 1)', 'Math.min((globalThis as { tetto?: number }).tetto ?? 2, globalThis.devicePixelRatio || 1)']]) {
    if (s.split(a).length !== 2) throw new Error('luce.ts è cambiato: ' + a);
    s = s.replace(a, z);
  }
  return { contents: s, loader: 'ts' };
}); } };
