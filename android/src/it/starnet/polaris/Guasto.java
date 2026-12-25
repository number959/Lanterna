package it.starnet.polaris;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.graphics.Typeface;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** La schermata di quando Polaris non si apre: dice che cosa è successo e dà i dettagli da copiare. Tutta nativa, perché può mancare la pagina. */
final class Guasto extends ScrollView {
    /** Un pulsante in più, per esempio per aggiornare la WebView. */
    interface Rimedio {
        String nome();

        void fai();
    }

    Guasto(Activity a, String titolo, String spiegazione, String dettagli, Runnable riprova, Rimedio rimedio) {
        super(a);
        setBackgroundColor(a.getColor(R.color.notte));
        setFillViewport(true);
        int bordo = (int) (24 * getResources().getDisplayMetrics().density);
        LinearLayout colonna = new LinearLayout(a);
        colonna.setOrientation(LinearLayout.VERTICAL);
        colonna.setPadding(bordo, bordo, bordo, bordo);
        addView(colonna, new LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView t = testo(a, titolo, 24, bordo / 2);
        t.setAccessibilityHeading(true);
        colonna.addView(t);
        colonna.addView(testo(a, spiegazione, 16, bordo));
        if (rimedio != null) colonna.addView(pulsante(a, rimedio.nome(), v -> rimedio.fai()));
        colonna.addView(pulsante(a, "Riprova", v -> riprova.run()));
        colonna.addView(pulsante(a, "Copia i dettagli", v -> {
            a.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Dettagli di Polaris", dettagli));
            Toast.makeText(a, "Dettagli copiati: incollali in un messaggio.", Toast.LENGTH_LONG).show();
        }));
        TextView d = testo(a, dettagli, 13, 0);
        d.setTypeface(Typeface.MONOSPACE);
        d.setTextIsSelectable(true);
        d.setPadding(0, bordo, 0, 0);
        colonna.addView(d);
    }

    private static TextView testo(Activity a, String s, int sp, int sotto) {
        TextView t = new TextView(a);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(a.getColor(R.color.giorno));
        t.setPadding(0, 0, 0, sotto);
        return t;
    }

    private static Button pulsante(Activity a, String s, View.OnClickListener fai) {
        Button b = new Button(a);
        b.setText(s);
        b.setAllCaps(false);
        b.setOnClickListener(fai);
        return b;
    }
}
