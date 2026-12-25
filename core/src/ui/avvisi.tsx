import { X } from 'lucide-react';
import { Segno } from './cielo/segno';
import { Modale } from './modale';
import { avvisi, dilloAlTelefono, type Avviso, type StatoTelefono } from './telefono';

const NOME: Record<NonNullable<Avviso['rimedio']>, string> = {
  chiedi: 'Consenti la posizione',
  app: 'Apri i permessi dell’app',
  posizione: 'Accendi la posizione',
  wifi: 'Apri le impostazioni del Wi-Fi',
};

/** Che cosa manca al telefono per misurare, con il pulsante che lo rimedia. `rifai`: adesso c'è tutto, ma l'analisi mostrata è di prima. */
export function AvvisiTelefono({ stato, rifai }: { stato: StatoTelefono | null | undefined; rifai?: () => void }) {
  return (
    <div role="status">
      {avvisi(stato).map(({ id, testo, rimedio }) => (
        <div key={id} className="avviso">
          <Segno tono="attenzione" />
          <p>{testo}</p>
          {rimedio && (
            <button type="button" className="tasto" onClick={() => dilloAlTelefono((p) => (rimedio === 'chiedi' ? p.chiediPosizione() : p.impostazioni(rimedio)))}>
              {NOME[rimedio]}
            </button>
          )}
        </div>
      ))}
      {rifai && (
        <div className="avviso">
          <Segno tono="ok" />
          <p>Adesso il telefono è a posto. L’analisi che vedi è di prima: rifalla per leggere quello che mancava.</p>
          <button type="button" className="tasto" onClick={rifai}>
            Rifai l’analisi
          </button>
        </div>
      )}
    </div>
  );
}

export function RifaiSenzaNome({ onSi, onNo }: { onSi: () => void; onNo: () => void }) {
  return (
    <Modale titolo="Rifare l’analisi?" onChiudi={onNo}>
      <p>
        Android non dice come si chiama questa rete, quindi Polaris non sa se è la stessa di prima. Con l’analisi nuova gli apparecchi trovati, le stanze misurate e le altre prove si tolgono: se ti
        servono, salva prima il rapporto.
      </p>
      <div className="speed-dialog-actions">
        <button type="button" className="btn primary" onClick={onSi}>
          Rifai l’analisi
        </button>
        <button type="button" className="btn" onClick={onNo}>
          Annulla
        </button>
      </div>
    </Modale>
  );
}

export function Licenze({ testo, onChiudi }: { testo: string; onChiudi: () => void }) {
  return (
    <Modale titolo="Licenze" onChiudi={onChiudi} className="licenze">
      <button type="button" className="btn icon nm-chiudi" onClick={onChiudi} aria-label="Chiudi">
        <X size={20} aria-hidden />
      </button>
      <pre tabIndex={0}>{testo}</pre>
    </Modale>
  );
}
