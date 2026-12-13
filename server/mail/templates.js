// Textes des e-mails, en français ou en anglais selon la langue choisie dans le navigateur
// au moment de la demande (la langue n'est pas stockée côté serveur, T-04).

const TEMPLATES = {
  fr: {
    verifyEmail: ({ login, link, hours }) => ({
      subject: 'Traceo : confirmez votre adresse e-mail',
      text: `Bonjour ${login},

Pour activer votre compte Traceo, confirmez votre adresse e-mail en ouvrant ce lien :
${link}

Ce lien est valable ${hours} heures et ne sert qu'une fois.
Si vous n'avez pas créé de compte sur Traceo, ignorez ce message.
`,
    }),
    resetPassword: ({ login, link, hours }) => ({
      subject: 'Traceo : réinitialisation du mot de passe',
      text: `Bonjour ${login},

Une réinitialisation du mot de passe de votre compte Traceo a été demandée.
Pour choisir un nouveau mot de passe, ouvrez ce lien :
${link}

Ce lien est valable ${hours} heure et ne sert qu'une fois.
Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe ne change pas.
`,
    }),
  },
  en: {
    verifyEmail: ({ login, link, hours }) => ({
      subject: 'Traceo: confirm your email address',
      text: `Hello ${login},

To activate your Traceo account, confirm your email address by opening this link:
${link}

This link is valid for ${hours} hours and can be used only once.
If you did not create a Traceo account, please ignore this message.
`,
    }),
    resetPassword: ({ login, link, hours }) => ({
      subject: 'Traceo: password reset',
      text: `Hello ${login},

A password reset was requested for your Traceo account.
To choose a new password, open this link:
${link}

This link is valid for ${hours} hour and can be used only once.
If you did not request this, please ignore this message: your password stays the same.
`,
    }),
  },
};

export function renderEmail(name, lang, params) {
  const templates = TEMPLATES[lang] ?? TEMPLATES.fr;
  return templates[name](params);
}
