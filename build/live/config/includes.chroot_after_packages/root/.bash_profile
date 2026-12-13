# Sul primo terminale avvia automaticamente SalvaDati
if [ -z "$DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ] && [ -z "$SALVADATI_NOSTART" ]; then
    exec /usr/local/sbin/salvadati-session
fi
[ -f ~/.bashrc ] && . ~/.bashrc
