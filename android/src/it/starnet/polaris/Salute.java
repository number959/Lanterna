package it.starnet.polaris;

import android.app.ActivityManager;
import android.app.KeyguardManager;
import android.app.usage.StorageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.storage.StorageManager;

import org.json.JSONObject;

import java.util.concurrent.Callable;

/** Come sta il telefono, con le sole chiamate che Android concede a ogni app senza permessi. Si legge quando lo chiede l'agente. */
final class Salute {
    private final Context c;

    Salute(Context c) {
        this.c = c;
    }

    /** Il messaggio «salute». Una parte che non si legge manca, e le altre arrivano lo stesso. Lo spazio può farsi aspettare: non sul filo dell'interfaccia. */
    JSONObject messaggio(int id) {
        return Dati.oggetto("tipo", "salute", "id", id, "spazio", prova(this::spazio), "batteria", prova(this::batteria), "memoria", prova(this::memoria),
                "sistema", prova(this::sistema));
    }

    private static JSONObject prova(Callable<JSONObject> lettura) {
        try {
            return lettura.call();
        } catch (Exception nonLetta) {
            return null;
        }
    }

    private JSONObject spazio() throws Exception {
        StorageStatsManager s = c.getSystemService(StorageStatsManager.class);
        return Dati.oggetto("totale", s.getTotalBytes(StorageManager.UUID_DEFAULT), "libero", s.getFreeBytes(StorageManager.UUID_DEFAULT));
    }

    private JSONObject batteria() {
        Intent i = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        int livello = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scala = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        if (livello < 0 || scala <= 0 || !i.getBooleanExtra(BatteryManager.EXTRA_PRESENT, true)) return null;
        BatteryManager b = c.getSystemService(BatteryManager.class);
        return Dati.oggetto("percento", Math.round(100f * livello / scala), "stato", i.getIntExtra(BatteryManager.EXTRA_STATUS, 0),
                "presa", i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0), "salute", i.getIntExtra(BatteryManager.EXTRA_HEALTH, 0),
                "decimi", i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0), "millivolt", i.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0),
                "cicli", Dati.positivo(i.getIntExtra(BatteryManager.EXTRA_CYCLE_COUNT, 0)), // da Android 14; prima non c'è
                "microampereora", Dati.positivo(b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER)), "mancaMs", Math.max(0, b.computeChargeTimeRemaining()));
    }

    private JSONObject memoria() {
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
        c.getSystemService(ActivityManager.class).getMemoryInfo(m);
        return Dati.oggetto("totale", m.totalMem, "libera", m.availMem, "poca", m.lowMemory);
    }

    private JSONObject sistema() {
        PowerManager p = c.getSystemService(PowerManager.class);
        return Dati.oggetto("caldo", p.getCurrentThermalStatus(), "risparmio", p.isPowerSaveMode(), "patch", Build.VERSION.SECURITY_PATCH,
                "accesoMs", SystemClock.elapsedRealtime(), "blocco", c.getSystemService(KeyguardManager.class).isDeviceSecure(),
                "core", Runtime.getRuntime().availableProcessors(), "chip", Build.VERSION.SDK_INT >= 31 ? Dal31.chip() : null);
    }
}
