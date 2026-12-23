// Informations juridiques publiques (lot 13) : versions en vigueur des CGU et de la politique de
// confidentialité, délai avant qu'un bivouac ou un POI devienne public (ADM-16, cité par ces textes) et adresse de contact de l'éditeur (CONTACT_EMAIL). Lues par les pages
// public/legal/ et par l'application (avis de changement, CGU-04 et PC-03) ; utilisables par la
// future app iOS. API publique (voir PUBLIC_ROUTES).

import { Router } from 'express';
import { CGU_VERSION, PRIVACY_VERSION } from '../legal.js';
import { loadAppSettings } from '../models/app-settings.js';

export function legalRouter({ contactEmail = null, loadSettings = loadAppSettings } = {}) {
  const router = Router();

  // GET /api/legal → 200 { terms: { version }, privacy: { version }, placeDelayHours, contactEmail }
  router.get('/', async (req, res) => {
    const { placeDelayHours } = await loadSettings();
    res.json({
      terms: { version: CGU_VERSION },
      privacy: { version: PRIVACY_VERSION },
      placeDelayHours,
      contactEmail,
    });
  });

  return router;
}
