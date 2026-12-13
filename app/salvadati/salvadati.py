#!/usr/bin/env python3
"""SalvaDati - avvio dell'interfaccia grafica."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from sd_util import LOG, VERSION, setup_logging  # noqa: E402


def main():
    setup_logging(None)  # stderr, rediretto in /var/log/salvadati.log dalla sessione
    LOG.info("SalvaDati %s avviato", VERSION)
    os.makedirs("/run/salvadati", exist_ok=True)
    import sd_gui
    sd_gui.main(demo="--demo" in sys.argv)
    return 0


if __name__ == "__main__":
    sys.exit(main())
