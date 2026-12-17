// Informations juridiques publiques (lot 13) : versions en vigueur des CGU et de la politique de
// confidentialité, et adresse de contact de l'éditeur (CONTACT_EMAIL). Lues par les pages
// public/legal/ et par l'application (avis de changement, CGU-04 et PC-03) ; utilisables par la
// future app iOS. API publique (voir PUBLIC_ROUTES).

import { Router } from 'express';
import { CGU_VERSION, PRIVACY_VERSION } from '../legal.js';

export function legalRouter({ contactEmail = null } = {}) {
  const router = Router();

  // GET /api/legal → 200 { terms: { version }, privacy: { version }, contactEmail }
  router.get('/', (req, res) => {
    res.json({
      terms: { version: CGU_VERSION },
      privacy: { version: PRIVACY_VERSION },
      contactEmail,
    });
  });

  return router;
}
