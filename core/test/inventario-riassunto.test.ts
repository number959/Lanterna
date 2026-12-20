import { describe, expect, it } from 'vitest';
import { ACTIONS, analyze, renderDocument } from '../src/engine';
import type { Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { testoGpu } from '../src/engine/document';
import { riassuntoPC } from '../src/engine/inventario';

// Riassunto del PC per l'inventario tecnico (spec 6.10): voto, frase,
// problemi e colonne da un'analisi sola, documento uguale a quello di
// polaris-cli report --html, IP pubblici mascherati come nel documento.

const clone = (s: Scan): Scan => JSON.parse(JSON.stringify(s));
const ORA = '17/12/2026 alle 10:15';

describe('riassunto del PC', () => {
  it('voto, frase, problemi, colonne e documento della clinica dimostrativa', () => {
    const a = analyze(clinicScan);
    const { riassunto: r, html } = riassuntoPC(clinicScan, '0.13.1', ORA);
    expect(r.voto).toMatch(/^\d{1,3} su 100, (ottima|buona|discreta|critica)$/);
    expect(r.voto).toBe(`${a.score} su 100, ${a.grade}`);
    expect(r.frase).toBe(a.headline);
    expect(r.problemi.length).toBe(a.findings.filter((f) => f.severity === 'crit' || f.severity === 'warn').length);
    for (const p of r.problemi) expect(['Critico', 'Attenzione']).toContain(p.gravita);
    // Con le azioni: i loro titoli; senza (le stampanti): il verdetto.
    expect(r.problemi).toContainEqual({
      gravita: 'Critico',
      area: 'Computer',
      problema: 'Salute del disco 1: ST1000DM010-2EP102: Critico · 44 °C · 38.120 ore',
      cosaFare: `${ACTIONS['backup-replace-disk'].title}; ${ACTIONS['check-disk-errors'].title}`,
    });
    expect(r.problemi).toContainEqual({
      gravita: 'Attenzione',
      area: 'Computer',
      problema: 'Stampanti: 1 stampante da controllare',
      cosaFare: a.findings.find((f) => f.id === 'pc.printers')!.verdict,
    });
    expect(r.schedaVideo).toBe(testoGpu(clinicScan.pc!.gpus![0]));
    expect(r.saluteDischi).toBe(
      'Salute del disco 1: ST1000DM010-2EP102: Critico · 44 °C · 38.120 ore; Salute del disco di sistema: SAMSUNG MZVL2256HCHQ-00BL7: Buono 91 % · 47 °C · 14.880 ore',
    );
    expect(r.spazio).toBe('C: 61 GB su 255 GB (24 %); D: 403 GB su 1000 GB (40 %)');
    expect(r.bitlocker).toBe('C: cifrato (XTS-AES 128), protezione attiva');
    expect(r.tpm).toBe('TPM 2.0');
    expect(r.secureBoot).toBe('disattivato');
    expect(r.windows11).toBe('1 requisito da verificare');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain(ORA);
    expect(html).toBe(renderDocument(clinicScan, a, { version: '0.13.1', generated: ORA }));
  });

  it('IP pubblici mascherati', () => {
    const s = clone(clinicScan);
    s.gateway!.upnp = { found: true, igd: true, externalIp: '203.0.113.7', devices: [] };
    // Il verdetto di router.upnp, con l'IP, non entra nel riassunto: il risultato ha l'azione
    // disable-upnp. L'IP arriva in un problema dal nome di una stampante (pc.printers non ha azioni).
    s.pc!.printing!.printers![1].name = 'Zebra 203.0.113.7';
    expect(analyze(s).findings.find((f) => f.id === 'router.upnp')!.verdict).toContain('203.0.113.7');
    const { riassunto, html } = riassuntoPC(s, '0.13.1', ORA);
    expect(riassunto.problemi.some((p) => p.cosaFare.indexOf('Zebra [IP pubblico]') >= 0)).toBe(true);
    expect(JSON.stringify(riassunto)).not.toContain('203.0.113.7');
    expect(html).toContain('[IP pubblico]');
    expect(html).not.toContain('203.0.113.7');
  });

  it('Windows Server: Windows 11 a «—»', () => {
    const s = clone(clinicScan);
    s.pc!.os = { ...s.pc!.os!, name: 'Windows Server 2022 Standard', server: true };
    expect(riassuntoPC(s, '0.13.1', ORA).riassunto.windows11).toBe('—');
  });

  it('senza i dati del PC le colonne valgono «—»', () => {
    const s = clone(clinicScan);
    delete s.pc;
    const r = riassuntoPC(s, '0.13.1', ORA).riassunto;
    for (const v of [r.schedaVideo, r.saluteDischi, r.spazio, r.bitlocker, r.tpm, r.secureBoot, r.windows11]) expect(v).toBe('—');
  });

  it('testoGpu è la riga «Video» del documento', () => {
    const g = { name: 'Intel UHD 620', vramMB: 1024, driverDate: '2025-11-05' };
    const s = clone(clinicScan);
    s.pc!.gpus = [g];
    expect(renderDocument(s, analyze(s))).toContain('<tr><th scope="row">Video</th><td>Intel UHD 620, 1,0 GB, driver del 05/11/2025</td>');
    expect(testoGpu(g)).toBe('Intel UHD 620, 1,0 GB, driver del 05/11/2025');
  });
});
