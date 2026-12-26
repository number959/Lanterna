#!/usr/bin/env bash
# Ferma tutto se nel programma della scheda compare qualcosa che fa trasmettere la radio: cerca attiva, collegamenti, access point,
# trame scritte da noi, altri protocolli. Il permesso è per ascoltare. Uso: waveshare/prove/solo_ascolto.sh [cartella]
set -euo pipefail
cd "${1:-$(dirname "$0")/../main}"
vietate='esp_wifi_(connect|scan_start|80211_tx|internal_tx|set_config|remain_on_channel|action_tx_req|ftm_|sta_|ap_|set_vendor_ie|config_80211_tx)'
vietate+='|esp_now_|esp_mesh_|esp_supp_|esp_wps_|esp_smartconfig|esp_netif_create|WIFI_MODE_(STA|AP|APSTA|NAN)|WIFI_IF_|esp_ieee802154|esp_bt_|nimble_|esp_phy_(tx|wifi_tx)'
if grep -nE "$vietate" ./*.c ./*.h; then echo "Vietato: la scheda ascolta e basta, non trasmette mai" >&2; exit 1; fi
grep -q 'esp_wifi_set_mode(WIFI_MODE_NULL)' ./*.c || { echo "Manca WIFI_MODE_NULL: in ogni altro modo la radio può trasmettere" >&2; exit 1; }
echo "solo ascolto: a posto"
