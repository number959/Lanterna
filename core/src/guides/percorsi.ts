// Le quattro strade di lettura della Guida. Le usano l'articolo «Da dove comincio» e la pagina della Guida.
// Ogni strada elenca solo articoli che esistono, dal primo da leggere all'ultimo: si allunga quando ne arrivano di nuovi.

export interface Percorso {
  id: string;
  nome: string;
  /** Per chi è e che cosa sa fare chi arriva in fondo. */
  perChi: string;
  guide: string[];
}

export const PERCORSI: Percorso[] = [
  {
    id: 'zero',
    nome: 'Parto da zero',
    perChi: 'Per chi ha cominciato da poco, o ha sempre imparato da solo. Alla fine ti muovi in Windows, ritrovi i tuoi file e sai che cosa stai per aprire.',
    guide: ['che-cos-e-un-computer', 'muoversi-in-windows', 'file-cartelle-estensioni', 'cercare-e-ordinare', 'programmi-e-licenze', 'bit-byte-unita', 'immagini-audio-video', 'parole-che-confondono'],
  },
  {
    id: 'casa',
    nome: 'La mia rete di casa',
    perChi: 'Per chi vuole un Wi-Fi che arriva in tutte le stanze. Alla fine sai perché in un punto va piano e che cosa provare prima di spendere.',
    guide: ['wifi-come-funziona', 'wifi-segnale-snr', 'wifi-stanza-per-stanza', 'wifi-interferenze', 'wifi-bande-canali', 'wifi-sicurezza', 'connettivita-internet', 'velocita-internet', 'problemi-tipici'],
  },
  {
    id: 'tecnico',
    nome: 'Tecnico alle prime armi',
    perChi: 'Per chi comincia a riparare PC e reti. Alla fine hai un metodo: prima si misura, poi si tocca, e una cosa alla volta.',
    guide: ['metodo-diagnosi', 'pc-come-funziona', 'dischi-hdd-ssd', 'salute-dischi-smart', 'dispositivi-driver', 'registro-eventi', 'pc-lento-metodo', 'come-funziona-una-rete', 'strumenti-windows'],
  },
  {
    id: 'struttura',
    nome: 'Studio o clinica',
    perChi: 'Per chi segue la rete di uno studio, di un ufficio o di una clinica. Alla fine sai leggere lo schema della rete e spiegare perché è divisa in zone.',
    guide: ['come-funziona-una-rete', 'indirizzi-ip-subnet', 'switch-vlan', 'architettura-lan', 'segmentazione', 'firewall', 'servizi-directory', 'rete-clinica-architettura', 'dispositivi-medicali-in-rete', 'scoprire-vlan'],
  },
];
