// Randonnée (lot 4) : document principal de la phase A.
//
// Le lot 4 pose la structure complète ; les lots suivants la remplissent :
//   - points de passage et segments : lot 5 (construction de la trace) ;
//   - statistiques (distance, D+, D-, altitudes min et max) : lot 6 ;
//   - étapes : lot 7.
// Les POI ne sont pas liés à une randonnée (collection « pois », server/models/poi.js, décision de
// Gregory, 15/12/2026) et une randonnée n'a pas de photos (A-74 retirée).
// Les bivouacs sont dans une collection séparée (server/models/bivouac.js, décision de Gregory,
// 14/12/2026) : la randonnée liste ceux qu'elle utilise (bivouacs) et une étape désigne le sien.
// Ils sont partagés, pas copiés, quand on duplique la randonnée (décision de Gregory, 14/12/2026).
// Un segment relie le point de passage i au point i + 1 : segments.length = waypoints.length - 1.

import mongoose from 'mongoose';
import { hikeOutline } from '../services/hike-outline.js';

export const TITLE_MAX_LENGTH = 120;
export const DESCRIPTION_MAX_LENGTH = 5000;

// Visibilité (B-01, lot B1) : privée par défaut, publique une fois publiée par son auteur.
export const VISIBILITIES = Object.freeze(['private', 'public']);
// Mode d'un segment (A-12, A-13) et état de son calcul (A-21, T-09).
// 'jump' : saut (transport…), ligne droite qui ne compte ni dans la distance ni dans le D+ / D-
// (décision de Gregory, 18/12/2026).
export const SEGMENT_MODES = Object.freeze(['routed', 'free', 'jump']);
export const SEGMENT_STATUSES = Object.freeze(['computed', 'not_found', 'pending']);
// Arrêt porté par un point de passage (lot 7, A-41) : une coupure d'étape EST un point de passage
// (décision de Gregory, 15/12/2026). 'bivouac' : le point est un bivouac (collection « bivouacs ») ;
// 'end' : simple fin d'étape sans attribut (refuge, gîte, retour au véhicule) ; null : point simple.
export const STOP_TYPES = Object.freeze(['bivouac', 'end']);
export const STAGE_NAME_MAX_LENGTH = 120;
export const STAGE_NOTE_MAX_LENGTH = 5000;

const pointSchema = {
  lat: { type: Number, required: true, min: -90, max: 90 },
  lon: { type: Number, required: true, min: -180, max: 180 },
};

// Un point de passage peut porter un arrêt. Le nom et la note d'une étape (A-43) sont portés par le
// point qui la termine ; ceux de la dernière étape, si le dernier point est un point simple, par
// finalStage de la randonnée.
const waypointSchema = new mongoose.Schema(
  {
    ...pointSchema,
    stop: { type: String, enum: [...STOP_TYPES, null], default: null },
    bivouac: { type: mongoose.Schema.Types.ObjectId, ref: 'Bivouac', default: null },
    stageName: { type: String, default: '', maxlength: STAGE_NAME_MAX_LENGTH },
    stageNote: { type: String, default: '', maxlength: STAGE_NOTE_MAX_LENGTH },
  },
  { _id: false },
);

const segmentSchema = new mongoose.Schema(
  {
    mode: { type: String, enum: SEGMENT_MODES, default: 'routed' },
    status: { type: String, enum: SEGMENT_STATUSES, default: 'pending' },
    // Géométrie calculée : [lon, lat, altitude?] (ordre GeoJSON).
    coordinates: { type: [[Number]], default: [] },
  },
  { _id: false },
);

const hikeSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: TITLE_MAX_LENGTH },
    description: { type: String, default: '', maxlength: DESCRIPTION_MAX_LENGTH },
    visibility: { type: String, enum: VISIBILITIES, default: 'private' },
    // Date de la dernière publication (B-06), null tant que la randonnée est privée.
    publishedAt: { type: Date, default: null },

    // Randonnée publique d'un autre dont celle-ci est la reprise (lot B3, B-20, B-21) : mention « inspirée
    // de… ». Le titre est celui du jour de la reprise : l'original peut changer, redevenir privé ou être
    // supprimé sans rien révéler de nouveau. null : pas une reprise.
    inspiredBy: {
      type: new mongoose.Schema(
        {
          hike: { type: mongoose.Schema.Types.ObjectId, ref: 'Hike', required: true },
          owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          title: { type: String, required: true, maxlength: TITLE_MAX_LENGTH },
        },
        { _id: false },
      ),
      default: null,
    },

    waypoints: { type: [waypointSchema], default: [] },
    segments: { type: [segmentSchema], default: [] },
    // Nom et note de la dernière étape quand le dernier point n'est pas un arrêt (lot 7).
    finalStage: {
      name: { type: String, default: '', maxlength: STAGE_NAME_MAX_LENGTH },
      note: { type: String, default: '', maxlength: STAGE_NOTE_MAX_LENGTH },
    },
    // Bivouacs utilisés par la randonnée (collection « bivouacs »), partagés avec ses copies :
    // exactement ceux que désignent ses points de passage, tenu à jour à chaque enregistrement.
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
      // Nombre d'étapes (A-45 : au moins une), recalculé à chaque enregistrement (lot 7).
      stageCount: { type: Number, default: 1 },
    },

    // Contour (emprise + trace simplifiée), recalculé dès que les segments changent : traces des
    // randonnées de la zone visible sur la carte (demande de Gregory, 15/12/2026). null sans trace.
    // Jamais renvoyé par toFullJSON ; GET /api/hikes?bbox= en donne la trace simplifiée.
    outline: {
      type: new mongoose.Schema(
        {
          west: Number,
          south: Number,
          east: Number,
          north: Number,
          line: { type: [[Number]], default: undefined },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { collection: 'hikes', timestamps: true },
);

// Liste « Mes randonnées » : les plus récemment modifiées d'abord.
hikeSchema.index({ owner: 1, updatedAt: -1 });
// Traces de la zone visible : recherche par emprise.
hikeSchema.index({ 'outline.south': 1, 'outline.north': 1 });

hikeSchema.pre('save', function updateOutline() {
  if (this.isNew || this.isModified('segments')) this.outline = hikeOutline(this.segments);
});

// Nombre d'étapes affiché : une randonnée sans coupure a une étape (A-45) ; une randonnée
// encore sans trace (distance nulle) n'en a aucune : 0, rien n'est affiché (A-70, décision de
// Gregory, 18/12/2026).
function stageCount(hike) {
  if (!(hike.stats?.distance > 0)) return 0;
  return Math.max(1, hike.stats?.stageCount ?? 1);
}

// Forme courte, pour la liste (A-70).
hikeSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return {
    id: this._id.toString(),
    title: this.title,
    visibility: this.visibility,
    publishedAt: this.publishedAt ?? null,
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
    // L'API y ajoute l'auteur ; l'identifiant de l'original n'est pas donné (B-21 : texte simple).
    inspiredBy: this.inspiredBy ? { title: this.inspiredBy.title } : null,
    waypoints: (this.waypoints ?? []).map((w) => ({
      lat: w.lat,
      lon: w.lon,
      stop: w.stop ?? null,
      bivouac: w.bivouac ? w.bivouac.toString() : null,
      stageName: w.stageName ?? '',
      stageNote: w.stageNote ?? '',
    })),
    segments: plain(this.segments),
    finalStage: { name: this.finalStage?.name ?? '', note: this.finalStage?.note ?? '' },
    bivouacs: (this.bivouacs ?? []).map((id) => id.toString()),
  };
};

// Randonnées enregistrées avant le contour : calculé au démarrage, sans toucher à updatedAt.
hikeSchema.statics.backfillOutlines = async function backfillOutlines() {
  let count = 0;
  for await (const hike of this.find({ outline: { $exists: false } }).select('segments').cursor()) {
    await this.updateOne({ _id: hike._id }, { $set: { outline: hikeOutline(hike.segments) } }, { timestamps: false });
    count += 1;
  }
  return count;
};

export const Hike = mongoose.models.Hike ?? mongoose.model('Hike', hikeSchema);
