import { useState } from 'react';
import { ipNum, KIND_LABEL } from '../engine';
import type { InventoryHost, MapNode, Scan } from '../engine';
import { copia } from './api';
import { fmtNum, useToast } from './components';
import { TELEFONO } from './telefono';

// Gli apparecchi trovati, come li mostra il telefono: una riga ciascuno, che toccata dice il resto. Android non dà i MAC, quindi
// non ci sono né il MAC né il produttore.

/** Quello che un apparecchio annuncia di saper fare, con le parole di chi lo usa. */
const SERVIZI: [RegExp, string][] = [
  [/^_(ipps?|printer|pdl-datastream)\./i, 'stampa'],
  [/^_(scanner|uscans?)\./i, 'scansione'],
  [/^_(smb|afpovertcp|nfs|webdav)\./i, 'cartelle condivise'],
  [/^_https?\./i, 'pagina web'],
  [/^_(airplay|raop)\./i, 'AirPlay'],
  [/^_googlecast\./i, 'Google Cast'],
  [/^_(spotify-connect|sonos)\./i, 'musica in rete'],
  [/^_(rtsp|onvif|axis-video)\./i, 'video'],
  [/^_(hap|matter|matterc)\./i, 'domotica'],
  [/^_(ssh|sftp-ssh)\./i, 'SSH'],
  [/^_workstation\./i, 'postazione'],
  [/^_(apple-mobdev2|companion-link)\./i, 'dispositivo Apple'],
];
export const servizi = (h: InventoryHost) =>
  (h.services ?? []).map((s) => SERVIZI.find(([re]) => re.test(s))?.[1] ?? s.replace(/^_|\._(tcp|udp).*$/gi, '')).filter((s, i, v) => v.indexOf(s) === i);

/** La pagina di gestione: ce l'ha il router, e chi la annuncia. */
export function paginaWeb(h: InventoryHost, porte: { port: number; open: boolean }[] = []): string | undefined {
  if (ipNum(h.ip) === undefined) return undefined;
  const ha = (nome: string, porta: number) => (h.services ?? []).some((s) => s.toLowerCase().indexOf(nome) === 0) || (!!h.gateway && porte.some((p) => p.port === porta && p.open));
  const http = ha('_http._tcp', 80), https = ha('_https._tcp', 443);
  return http || https || h.gateway ? `${https && !http ? 'https' : 'http'}://${h.ip}/` : undefined;
}

export type Ordine = 'indirizzo' | 'nome' | 'tipo' | 'tempo';
const ORDINI: Ordine[] = ['indirizzo', 'nome', 'tipo', 'tempo'];
type Tipo = (h: InventoryHost) => string | undefined;
const nomeDi = (h: InventoryHost) => h.name || h.netbios;

/** Chi non ha quel dato va in fondo; a pari dato, per indirizzo. */
export function ordina(v: InventoryHost[], per: Ordine, tipo: Tipo): InventoryHost[] {
  const dato = (h: InventoryHost) => (per === 'nome' ? nomeDi(h) : per === 'tipo' ? tipo(h) : per === 'tempo' ? h.rttMs : undefined);
  return [...v].sort((a, b) => {
    const x = dato(a), y = dato(b), d = x === undefined || y === undefined ? +(x === undefined) - +(y === undefined) : typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'it');
    return d || (ipNum(a.ip) ?? 0) - (ipNum(b.ip) ?? 0);
  });
}
export const cerca = (h: InventoryHost, tipo: string | undefined, q: string) => !q || [h.ip, h.name, h.netbios, tipo, ...servizi(h)].some((t) => t && t.toLowerCase().indexOf(q.toLowerCase()) >= 0);

const tempo = (h: InventoryHost) => (h.self ? 'questo telefono' : h.rttMs === undefined ? 'non risponde al ping' : h.rttMs < 1 ? 'meno di 1 ms' : `${fmtNum(h.rttMs, h.rttMs < 10 ? 1 : 0)} ms`);

export function ElencoApparecchi({ hosts, kinds, scan }: { hosts: InventoryHost[]; kinds: Map<string, MapNode>; scan: Scan }) {
  const toast = useToast();
  const [aperto, setAperto] = useState(''), [testo, setTesto] = useState(''), [per, setPer] = useState<Ordine>('indirizzo'), [solo, setSolo] = useState<'tutti' | 'nome' | 'ping'>('tutti');
  const tipo: Tipo = (h) => {
    const k = kinds.get(h.ip)?.kind;
    return k && k !== 'unknown' ? KIND_LABEL[k] : undefined;
  };
  const senzaNome = (h: InventoryHost) => !h.self && !nomeDi(h), tace = (h: InventoryHost) => !h.self && h.rttMs === undefined;
  const v = ordina(hosts.filter((h) => (solo === 'nome' ? senzaNome(h) : solo === 'ping' ? tace(h) : true) && cerca(h, tipo(h), testo.trim())), per, tipo);
  return (
    <>
      <div className="inv-toolbar">
        <input className="field" type="search" placeholder="Cerca indirizzo, nome, tipo o servizio" aria-label="Cerca tra gli apparecchi" value={testo} onChange={(e) => setTesto(e.target.value)} />
        <label className="appa-ordine">
          Ordina per
          <select className="field" value={per} onChange={(e) => setPer(e.target.value as Ordine)}>
            {ORDINI.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        <div className="chips-row" role="group" aria-label="Mostra">
          {(
            [
              ['tutti', `Tutti (${hosts.length})`],
              ['nome', `Senza nome (${hosts.filter(senzaNome).length})`],
              ['ping', `Non rispondono (${hosts.filter(tace).length})`],
            ] as const
          ).map(([id, nome]) => (
            <button key={id} type="button" className="chip" aria-pressed={solo === id} onClick={() => setSolo(id)}>
              {nome}
            </button>
          ))}
        </div>
      </div>
      <ul className="appa-elenco" aria-label="Apparecchi trovati">
        {v.map((h) => {
          const su = aperto === h.ip, n = kinds.get(h.ip), web = paginaWeb(h, scan.gateway?.ports), s = servizi(h);
          return (
            <li key={h.ip} className="appa">
              <button type="button" className="appa-riga" aria-expanded={su} onClick={() => setAperto(su ? '' : h.ip)}>
                <b className="mono">{h.ip}</b>
                <span className="appa-tempo">{tempo(h)}</span>
                <span className="appa-nome">{nomeDi(h) ?? (h.self ? scan.agent.host : undefined) ?? 'senza nome'}</span>
                <small>{[tipo(h) ?? 'tipo non riconosciuto', ...s].join(', ')}</small>
              </button>
              {su && (
                <div className="appa-dentro">
                  {tace(h) && <p>C’è, ma non risponde al ping: di solito è un firewall, o un apparecchio che dorme. Se l’hai appena spento, ripeti la ricerca fra un minuto.</p>}
                  <dl>
                    {(
                      [
                        ['Nome DNS', h.name],
                        ['Nome NetBIOS', h.netbios],
                        ['Tipo', n && [KIND_LABEL[n.kind], ...n.reasons].join('; ')],
                        ['Servizi annunciati', h.services?.join(', ')],
                        ['UPnP', [...(h.upnp ?? []), h.server].filter(Boolean).join(', ')],
                        ['Ruolo', h.roles?.join(', ')],
                        ['MAC', h.mac],
                        ['Produttore', h.vendor],
                      ] as [string, string | undefined][]
                    )
                      .filter(([, x]) => x)
                      .map(([k, x]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{x}</dd>
                        </div>
                      ))}
                  </dl>
                  <div className="appa-comandi">
                    <button type="button" className="btn small" onClick={() => copia(h.ip).then(() => toast(`Copiato: ${h.ip}`), () => toast('Copia non riuscita: tieni premuto l’indirizzo e scegli Copia', 'error'))}>
                      Copia l’indirizzo
                    </button>
                    {/* Il guscio apre nel browser tutto quello che non è di Polaris. */}
                    {web && TELEFONO && (
                      <a className="btn small" href={web}>
                        Apri nel browser
                      </a>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
        {!v.length && <li className="faint">Nessun apparecchio corrisponde.</li>}
      </ul>
    </>
  );
}

/** Le reti attorno, una per riga dalla più forte: nella tabella, su un telefono, si vedrebbero solo i nomi. */
export function ElencoReti({ scan }: { scan: Scan }) {
  const { networks, connected } = scan.wifi!;
  return (
    <ul className="appa-elenco" aria-label="Reti Wi-Fi visibili">
      {[...networks]
        .sort((a, b) => b.rssiDbm - a.rssiDbm)
        .map((b) => (
          <li key={b.bssid} className="appa">
            <div className="appa-riga">
              <b>{b.ssid || 'rete nascosta'}</b>
              <span className="appa-tempo">{b.rssiDbm} dBm</span>
              <small>
                {[
                  b.connected ? 'il telefono è collegato qui' : b.ssid && b.ssid === connected?.ssid && 'la tua rete',
                  `canale ${b.channel}`,
                  `${b.band.replace('.', ',')} GHz`,
                  b.widthMhz && `${b.widthMhz} MHz`,
                  b.security && `${b.security.protocol === 'open' ? 'senza password' : b.security.protocol.toUpperCase()}${b.security.pairwise.indexOf('TKIP') >= 0 ? ' (TKIP)' : ''}${b.security.wps ? ', WPS' : ''}`,
                  b.bssLoad && `${b.bssLoad.stations} dispositivi, canale occupato al ${b.bssLoad.utilizationPct} %`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </small>
              <small className="mono">{b.bssid}</small>
            </div>
          </li>
        ))}
    </ul>
  );
}
