#!/bin/bash
DISPLAY=:99 xwd -root -silent | convert xwd:- -resize ${2:-100%} /home/claude/tests/$1.png
