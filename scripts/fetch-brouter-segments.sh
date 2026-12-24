#!/usr/bin/env bash
# Télécharge des données de routage BRouter pour le développement local.
# Usage : scripts/fetch-brouter-segments.sh [TUILE ...]
# Une tuile couvre 5° x 5° et se nomme d'après son coin sud-ouest, par exemple :
#   E0_N50  : longitude 0 à 5° E, latitude 50 à 55° N : ouest et centre de la Belgique  ← par défaut
#   E5_N50  : longitude 5 à 10° E, latitude 50 à 55° N : est de la Belgique (Ardennes du nord), Eifel  ← par défaut
#   E0_N45  : longitude 0 à 5° E, latitude 45 à 50° N : sud-ouest des Ardennes, nord-est de la France  ← par défaut
#   E5_N45  : longitude 5 à 10° E, latitude 45 à 50° N : Luxembourg, Ardennes du sud (Bouillon, Arlon), Alpes du Nord  ← par défaut
#   E0_N40  : Pyrénées centrales et orientales
# Par défaut : Belgique, Ardennes et Luxembourg, soit 4 tuiles (décision de Gregory, 13/12/2026).
# Liste complète : https://brouter.de/brouter/segments4/
set -euo pipefail

BASE_URL="https://brouter.de/brouter/segments4"
DEST="$(cd "$(dirname "$0")/.." && pwd)/dev/brouter/segments4"
TILES=("$@")
[ ${#TILES[@]} -eq 0 ] && TILES=(E0_N50 E5_N50 E0_N45 E5_N45)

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
echo "Terminé. Redémarrer BRouter : docker compose -f docker-compose.dev.yml restart brouter"
