package it.starnet.polaris;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.RouteInfo;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.util.LinkedHashMap;
import java.util.Map;

/** Le reti del telefono, tutte insieme: Wi-Fi, cavo, dati mobili e VPN, con quella da cui esce su Internet. */
final class Rete {
    private final ConnectivityManager cm;
    private final Runnable cambiata;
    private final Map<Network, LinkProperties> indirizzi = new LinkedHashMap<>();
    private final Map<Network, NetworkCapabilities> capacita = new LinkedHashMap<>();
    private Network predefinita;

    /** Una per ogni rete che c'è. Le reti si leggono da qui e non chiedendole: subito dopo un cambio le domande danno risposte vecchie. */
    private final ConnectivityManager.NetworkCallback tutte = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onLinkPropertiesChanged(Network n, LinkProperties lp) {
            synchronized (Rete.this) {
                indirizzi.put(n, lp);
            }
            cambiata.run();
        }

        @Override
        public void onCapabilitiesChanged(Network n, NetworkCapabilities nc) {
            synchronized (Rete.this) {
                capacita.put(n, nc);
            }
            cambiata.run();
        }

        @Override
        public void onLost(Network n) {
            synchronized (Rete.this) {
                indirizzi.remove(n);
                capacita.remove(n);
            }
            cambiata.run();
        }
    };

    private final ConnectivityManager.NetworkCallback esce = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onAvailable(Network n) {
            nuova(n);
        }

        @Override
        public void onLost(Network n) {
            nuova(null);
        }

        private void nuova(Network n) {
            synchronized (Rete.this) {
                predefinita = n;
            }
            cambiata.run();
        }
    };

    Rete(Context c, Runnable cambiata) {
        this.cambiata = cambiata;
        cm = c.getSystemService(ConnectivityManager.class);
    }

    void ascolta() {
        cm.registerNetworkCallback(new NetworkRequest.Builder().removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN).build(), tutte);
        cm.registerDefaultNetworkCallback(esce);
    }

    void chiudi() {
        cm.unregisterNetworkCallback(tutte);
        cm.unregisterNetworkCallback(esce);
    }

    /** Il messaggio «rete». La velocità del Wi-Fi la sa chi legge il Wi-Fi. */
    synchronized JSONObject messaggio(int wifiMbps) {
        JSONArray schede = new JSONArray();
        String wifi = "";
        boolean portale = false, vpn = false;
        for (Map.Entry<Network, LinkProperties> e : indirizzi.entrySet()) {
            NetworkCapabilities nc = capacita.get(e.getKey());
            String nome = e.getValue().getInterfaceName();
            String tipo = nc == null || nome == null ? "" : tipo(nc);
            if (tipo.isEmpty()) continue;
            schede.put(scheda(nome, tipo, e.getValue(), tipo.equals("wifi") ? wifiMbps : 0));
            // Alcuni telefoni tengono due Wi-Fi insieme: vale quello da cui si esce.
            if (tipo.equals("wifi") && (wifi.isEmpty() || e.getKey().equals(predefinita))) wifi = nome;
            vpn |= tipo.equals("virtual");
            portale |= nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL);
        }
        LinkProperties esci = indirizzi.get(predefinita);
        String nome = esci == null ? null : esci.getInterfaceName();
        return Dati.oggetto("tipo", "rete", "schede", schede, "wifi", wifi, "predefinita", nome == null ? "" : nome,
                "internet", ha(NetworkCapabilities.NET_CAPABILITY_VALIDATED), "portale", portale, "misurata", misurata(), "vpn", vpn);
    }

    private static JSONObject scheda(String nome, String tipo, LinkProperties lp, int mbps) {
        JSONArray v4 = new JSONArray(), v6 = new JSONArray(), gateway = new JSONArray(), dns = new JSONArray();
        for (LinkAddress a : lp.getLinkAddresses()) {
            (a.getAddress() instanceof Inet4Address ? v4 : v6).put(Dati.indirizzo(a.getAddress()) + "/" + a.getPrefixLength());
        }
        for (RouteInfo r : lp.getRoutes()) {
            if (r.isDefaultRoute() && r.hasGateway()) gateway.put(Dati.indirizzo(r.getGateway()));
        }
        for (InetAddress a : lp.getDnsServers()) dns.put(Dati.indirizzo(a));
        InetAddress dhcp = Build.VERSION.SDK_INT >= 30 ? Dal30.dhcp(lp) : null;
        return Dati.oggetto("name", nome, "description", descrizione(tipo), "kind", tipo, "up", true, "ipv4", v4, "ipv6", v6,
                "gateways", gateway, "dns", dns, "mtu", lp.getMtu() > 0 ? lp.getMtu() : null, "linkMbps", mbps,
                "dnsSuffix", lp.getDomains() == null ? "" : lp.getDomains(), "dhcpServer", dhcp == null ? "" : Dati.indirizzo(dhcp));
    }

    private static String tipo(NetworkCapabilities nc) {
        // Una VPN porta anche i segni della rete su cui passa: va guardata per prima.
        if (nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return "virtual";
        switch (sotto(nc)) {
            case "wifi": return "wifi";
            case "cavo": return "ethernet";
            case "mobile": return "mobile";
            default: return "";
        }
    }

    private static String descrizione(String tipo) {
        switch (tipo) {
            case "wifi": return "Wi-Fi";
            case "ethernet": return "Cavo di rete";
            case "mobile": return "Dati mobili";
            default: return "VPN";
        }
    }

    /** La rete vera, anche sotto una VPN, con le parole della pagina. */
    private static String sotto(NetworkCapabilities nc) {
        if (nc == null) return "nessuna";
        if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return "wifi";
        if (nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "cavo";
        if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "mobile";
        return "nessuna";
    }

    /** La rete che si misura: il Wi-Fi se c'è, poi il cavo, poi i dati mobili. */
    synchronized String misura() {
        String vista = "nessuna";
        for (NetworkCapabilities nc : capacita.values()) {
            String s = sotto(nc);
            if (s.equals("wifi")) return s;
            if (s.equals("cavo") || vista.equals("nessuna")) vista = s;
        }
        return vista;
    }

    synchronized String predefinita() {
        return sotto(capacita.get(predefinita));
    }

    /** La rete da cui si esce si paga a consumo. */
    synchronized boolean misurata() {
        return capacita.containsKey(predefinita) && !ha(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
    }

    private boolean ha(int cosa) {
        NetworkCapabilities nc = capacita.get(predefinita);
        return nc != null && nc.hasCapability(cosa);
    }
}
