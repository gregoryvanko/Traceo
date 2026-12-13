// Page du lot 0 : vérifie que le front est servi, que la langue change
// et que l'API de santé répond.

import { initI18n, setLanguage, getLanguage, onLanguageChange, t } from './i18n.js';

const statusEl = document.getElementById('health-status');
let lastHealth = null; // { ok: boolean, database?: string } ou null pendant la vérification

function renderHealth() {
  statusEl.classList.remove('status--ok', 'status--error');
  if (lastHealth === null) {
    statusEl.textContent = t('health.checking');
  } else if (lastHealth.ok) {
    statusEl.classList.add('status--ok');
    statusEl.textContent = t('health.ok');
  } else if (lastHealth.database === 'disconnected') {
    statusEl.classList.add('status--error');
    statusEl.textContent = t('health.databaseDown');
  } else {
    statusEl.classList.add('status--error');
    statusEl.textContent = t('health.unreachable');
  }
}

async function checkHealth() {
  lastHealth = null;
  renderHealth();
  try {
    const response = await fetch('/api/health', { headers: { Accept: 'application/json' } });
    const body = await response.json();
    lastHealth = { ok: response.ok, database: body.database };
  } catch {
    lastHealth = { ok: false };
  }
  renderHealth();
}

function renderLanguageButtons() {
  for (const button of document.querySelectorAll('.lang-button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === getLanguage()));
  }
}

for (const button of document.querySelectorAll('.lang-button')) {
  button.addEventListener('click', () => setLanguage(button.dataset.lang));
}
document.getElementById('health-refresh').addEventListener('click', checkHealth);

onLanguageChange(() => {
  renderLanguageButtons();
  renderHealth();
});

await initI18n();
checkHealth();
