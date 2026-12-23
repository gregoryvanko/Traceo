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
  assert.equal(maskUrl('/api/admin/logs?type=error&ip=192.0.2.1&zip=a'), `/api/admin/logs?type=error&ip=${MASK}&zip=a`);
  assert.equal(maskUrl('/api/x'), '/api/x');
});

test('le jeton dans le chemin des liens de vérification et de réinitialisation est masqué', () => {
  assert.equal(maskUrl('/api/auth/verify-email/abc123'), `/api/auth/verify-email/${MASK}`);
  assert.equal(maskUrl('/api/auth/reset-password/abc123?lang=fr'), `/api/auth/reset-password/${MASK}?lang=fr`);
  assert.equal(maskUrl('/api/auth/reset-password/abc123/confirm'), `/api/auth/reset-password/${MASK}/confirm`);
  assert.equal(maskUrl('/api/auth/reset-password'), '/api/auth/reset-password');
  assert.equal(maskUrl('/api/randonnees/123'), '/api/randonnees/123');
});
