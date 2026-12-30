// Envoi des e-mails (vérification de l'adresse, réinitialisation du mot de passe) par SMTP.
// En développement, Mailpit (docker-compose) capture tout : http://localhost:8025.

import nodemailer from 'nodemailer';

// smtp : configuration (config.smtp). Renvoie { send({ to, subject, text }) }.
export function createMailer(smtp) {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465, // TLS direct sur 465 ; STARTTLS sinon
    requireTLS: Boolean(smtp.user), // jamais de mot de passe SMTP ni de lien en clair
    auth: smtp.user ? { user: smtp.user, pass: smtp.password ?? '' } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    async send({ to, subject, text }) {
      await transport.sendMail({ from: smtp.from, to, subject, text });
    },
  };
}

// Mailer de test : garde les e-mails en mémoire.
export function createMemoryMailer() {
  const sent = [];
  return {
    sent,
    async send(message) {
      sent.push(message);
    },
  };
}
