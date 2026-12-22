import attesa from './attesa.ogg';
import finale from './finale.ogg';
import inizio from './inizio.ogg';
import piena from './piena.ogg';
import suoni from './suoni.ogg';

// La colonna sonora di Polaris, già suonata: la scrive scripts/musica/genera.py. I file arrivano dal programma stesso, come le
// immagini: durante l'ascolto non esce niente dal computer.
const FILE = { inizio, attesa, piena, finale, suoni };
export type Nastro = keyof typeof FILE;

export const carica = async (ctx: BaseAudioContext, nome: Nastro): Promise<AudioBuffer> => ctx.decodeAudioData(await (await fetch(FILE[nome])).arrayBuffer());
