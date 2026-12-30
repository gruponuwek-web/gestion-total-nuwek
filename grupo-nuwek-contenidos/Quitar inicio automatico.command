#!/bin/bash
LABEL="com.gruponuwek.panel"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
echo "Listo. Ya no se encenderá solo al entrar a tu Mac."
read -r -p "Enter para cerrar…"
