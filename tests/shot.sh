#!/bin/bash
ROOT=$(CDPATH='' cd "$(dirname "$0")/.." && pwd)
DISPLAY=:99 xwd -root -silent | convert xwd:- -resize ${2:-100%} "$ROOT/tests/$1.png"
