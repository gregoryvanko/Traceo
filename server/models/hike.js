// Randonnée (lot 4) : document principal de la phase A.
//
// Le lot 4 pose la structure complète ; les lots suivants la remplissent :
//   - points de passage et segments : lot 5 (construction de la trace) ;
//   - statistiques (distance, D+, D-, altitudes min et max) : lot 6 ;
//   - étapes : lot 7 ; POI : lot 8 ; photos : lot 9.
// Les bivouacs sont dans une collection séparée (server/models/bivouac.js, décision de Gregory,
// 14/12/2026) : la randonnée liste ceux qu'elle utilise (bivouacs) et une étape désigne le sien.
// Ils sont partagés, pas copiés, quand on duplique la randonnée (décision de Gregory, 14/12/2026).
// Un segment relie le point de passage i au point i + 1 : segments.length = waypoints.length - 1.

import mongoose from 'mongoose';

export const TITLE_MAX_LENGTH = 120;
export const DESCRIPTION_MAX_LENGTH = 5000;

// Visibilité (A-53, publication en phase B) : tout est privé en phase A.
export const VISIBILITIES = Object.freeze(['private', 'public']);
// Mode d'un segment (A-12, A-13) et état de son calcul (A-21, T-09).
export const SEGMENT_MODES = Object.freeze(['routed', 'free']);
export const SEGMENT_STATUSES = Object.freeze(['computed', 'not_found', 'pending']);
// Types de POI, liste fermée (A-54).
export const POI_TYPES = Object.freeze(['water', 'viewpoint', 'danger']);
// Fin d'une étape : bivouac ou simple point de fin sans attribut (A-41).
export const STAGE_END_TYPES = Object.freeze(['bivouac', 'point']);

const pointSchema = {
  lat: { type: Number, required: true, min: -90, max: 90 },
  lon: { type: Number, required: true, min: -180, max: 180 },
};

const waypointSchema = new mongoose.Schema(pointSchema);

const segmentSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: SEGMENT_MODES, default: 'routed' },
    status: { type: String, enum: SEGMENT_STATUSES, default: 'pending' },
    // Géométrie calculée : [lon, lat, altitude?] (ordre GeoJSON).
    coordinates: { type: [[Number]], default: [] },
  },
  { _id: false },
);

const stageSchema = new mongoose.Schema({
  name: { type: String, default: '' },
  note: { type: String, default: '' },
  // Position de la coupure sur la trace (index dans la trace complète), précisée au lot 7.
  endIndex: { type: Number, default: null },
  endType: { type: String, enum: STAGE_END_TYPES, default: 'bivouac' },
  // Bivouac de fin d'étape (collection « bivouacs »), si endType = 'bivouac'.
  bivouac: { type: mongoose.Schema.Types.ObjectId, ref: 'Bivouac', default: null },
});

const poiSchema = new mongoose.Schema({
  ...pointSchema,
  type: { type: String, enum: POI_TYPES, required: true },
  remarks: { type: String, default: '' },
});

const hikeSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: TITLE_MAX_LENGTH },
    description: { type: String, default: '', maxlength: DESCRIPTION_MAX_LENGTH },
    visibility: { type: String, enum: VISIBILITIES, default: 'private' },

    waypoints: { type: [waypointSchema], default: [] },
    segments: { type: [segmentSchema], default: [] },
    stages: { type: [stageSchema], default: [] },
    pois: { type: [poiSchema], default: [] },
    // Bivouacs utilisés par la randonnée (collection « bivouacs »), partagés avec ses copies.
    bivouacs: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Bivouac' }], default: [], index: true },

    // Statistiques gardées avec la randonnée pour la liste (A-70), recalculées à chaque enregistrement
    // de la trace (lot 6, public/js/track-stats.js).
    stats: {
      distance: { type: Number, default: 0 }, // mètres
      ascent: { type: Number, default: 0 }, // mètres
      descent: { type: Number, default: 0 }, // mètres
      // Altitudes extrêmes (A-34), null tant que la trace n'a aucune altitude.
      minElevation: { type: Number, default: null },
      maxElevation: { type: Number, default: null },
    },
  },
  { collection: 'hikes', timestamps: true },
);

// Liste « Mes randonnées » : les plus récemment modifiées d'abord.
hikeSchema.index({ owner: 1, updatedAt: -1 });

// Nombre d'étapes affiché : une randonnée sans coupure a une étape (A-45).
function stageCount(hike) {
  return Math.max(1, hike.stages?.length ?? 0);
}

// Forme courte, pour la liste (A-70).
hikeSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return {
    id: this._id.toString(),
    title: this.title,
    visibility: this.visibility,
    distance: this.stats?.distance ?? 0,
    ascent: this.stats?.ascent ?? 0,
    descent: this.stats?.descent ?? 0,
    stageCount: stageCount(this),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

// Forme complète, pour ouvrir une randonnée.
hikeSchema.methods.toFullJSON = function toFullJSON() {
  const plain = (list) => (list ?? []).map((item) => {
    const { _id, ...rest } = item.toObject ? item.toObject() : item;
    return _id ? { id: _id.toString(), ...rest } : rest;
  });
  return {
    ...this.toSummaryJSON(),
    owner: this.owner.toString(),
    minElevation: this.stats?.minElevation ?? null,
    maxElevation: this.stats?.maxElevation ?? null,
    description: this.description,
    waypoints: plain(this.waypoints),
    segments: plain(this.segments),
    stages: plain(this.stages),
    pois: plain(this.pois),
    bivouacs: (this.bivouacs ?? []).map((id) => id.toString()),
  };
};

export const Hike = mongoose.models.Hike ?? mongoose.model('Hike', hikeSchema);
