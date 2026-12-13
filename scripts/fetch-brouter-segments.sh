#!/usr/bin/env bash
# Télécharge des données de routage BRouter pour le développement local.
# Usage : scripts/fetch-brouter-segments.sh [TUILE ...]
# Une tuile couvre 5° x 5° et se nomme d'après son coin sud-ouest, par exemple :
#   E5_N45  : Alpes du Nord (Chamonix, Suisse romande, Jura)  ← par défaut
#   E5_N50  : Belgique (Ardennes), Luxembourg, Eifel
#   E0_N40  : Pyrénées centrales et orientales
# Liste complète : https://brouter.de/brouter/segments4/
set -euo pipefail

BASE_URL="https://brouter.de/brouter/segments4"
DEST="$(cd "$(dirname "$0")/.." && pwd)/dev/brouter/segments4"
TILES=("$@")
[ ${#TILES[@]} -eq 0 ] && TILES=(E5_N45)

mkdir -p "$DEST"
for tile in "${TILES[@]}"; do
  if [[ ! "$tile" =~ ^[EW][0-9]{1,3}_[NS][0-9]{1,2}$ ]]; then
    echo "Nom de tuile invalide : $tile (attendu par exemple E5_N45)" >&2
    exit 1
  fi
  echo "Téléchargement de $tile.rd5 vers $DEST …"
  curl -fL --progress-bar -o "$DEST/$tile.rd5.part" "$BASE_URL/$tile.rd5"
  mv "$DEST/$tile.rd5.part" "$DEST/$tile.rd5"
done
echo "Terminé. Redémarrer BRouter : docker compose restart brouter"
