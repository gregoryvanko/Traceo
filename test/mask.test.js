import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskObject, maskUrl, maskSecretValues, MASK } from '../server/logging/mask.js';

test('les champs sensibles d\'un corps JSON sont masqués, à toute profondeur', () => {
  const masked = maskObject({
    login: 'alice',
    password: 'motdepasse123',
    nested: { newPassword: 'x', accessToken: 'abc', list: [{ apiKey: 'k' }] },
    Authorization: 'Bearer abc',
  });
  assert.deepEqual(masked, {
    login: 'alice',
    password: MASK,
    nested: { newPassword: MASK, accessToken: MASK, list: [{ apiKey: MASK }] },
    Authorization: MASK,
  });
});

test('« passage » (points de passage) n\'est pas pris pour un mot de passe', () => {
  assert.deepEqual(maskObject({ pointsDePassage: [1, 2] }), { pointsDePassage: [1, 2] });
});

test('les valeurs secrètes de la configuration sont masquées dans les textes', () => {
  const secrets = ['SuperSecretAdmin', 'cle-ors-123456'];
  assert.equal(
    maskSecretValues('clé cle-ors-123456 et mdp SuperSecretAdmin', secrets),
    `clé ${MASK} et mdp ${MASK}`,
  );
  assert.deepEqual(maskObject({ note: 'SuperSecretAdmin' }, secrets), { note: MASK });
});

test('les identifiants intégrés à une URI sont masqués même sans être connus', () => {
  assert.equal(
    maskSecretValues('échec : mongodb://bob:p4ss@hote:27017/traceo'),
    `échec : mongodb://${MASK}:${MASK}@hote:27017/traceo`,
  );
});

test('les paramètres sensibles de l\'URL sont masqués, les autres gardés', () => {
  assert.equal(maskUrl('/api/x?token=abc&page=2&reset_token=z'), `/api/x?token=${MASK}&page=2&reset_token=${MASK}`);
  assert.equal(maskUrl('/api/x'), '/api/x');
});
