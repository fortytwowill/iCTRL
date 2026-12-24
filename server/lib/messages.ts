/**
 * The words of every email the server sends, per language. No database here, so
 * the alert rules that use it stay testable on their own.
 */
export const LANGUAGES = ["en", "fr", "es"] as const;
export type Language = (typeof LANGUAGES)[number];

/** "fr", "fr-CA" or a whole Accept-Language header; null when it is none of ours. */
export function asLanguage(value: unknown): Language | null {
  if (typeof value !== "string") return null;
  const primary = value.trim().slice(0, 2).toLowerCase();
  return LANGUAGES.find((l) => l === primary) ?? null;
}

const en = {
  invitationSubject: "You have been invited to iCTRL",
  invitationText: (url: string, days: number) =>
    `You have been invited to join an organization on iCTRL.\n\nAccept the invitation: ${url}\n\nThis invitation expires in ${days} days.`,
  resetSubject: "Reset your iCTRL password",
  resetText: (url: string) =>
    `Open this link to choose a new password:\n\n${url}\n\nIf you did not ask for this, ignore this message and your password stays as it is.`,
  verifySubject: "Confirm your iCTRL email address",
  verifyText: (url: string) =>
    `Open this link to confirm your email address:\n\n${url}\n\nIf you did not create this account, ignore this message and do not open the link.`,
  magicLinkSubject: "Your iCTRL sign-in link",
  magicLinkText: (url: string) => `Open this link to sign in:\n\n${url}\n\nThe link can be used once and expires shortly.`,
  itemAdded: (label: string, amount: number) => `Item added: ${label} (${amount} on hand)`,
  itemRemoved: (label: string) => `Item removed: ${label}`,
  checkout: (q: number, label: string, left: number) => `Checkout: ${q} x ${label} (${left} left)`,
  return: (q: number, label: string, amount: number) => `Return: ${q} x ${label} (${amount} on hand)`,
  restock: (q: number, label: string, amount: number) => `Restock: ${q} x ${label} (${amount} on hand)`,
  outOfStock: (label: string) => `Out of stock: ${label}`,
  lowStock: (label: string, amount: number) => `Low stock: ${label} (${amount} on hand)`,
  overstock: (label: string, amount: number, optimal: number) =>
    `Overstock: ${label} (${amount} on hand, optimal ${optimal})`,
  backInStock: (label: string, amount: number) => `Back in stock: ${label} (${amount} on hand)`,
  alertSubject: (line: string) => `iCTRL alert: ${line}`,
  alertSubjectMany: (count: number) => `iCTRL alert: ${count} inventory events`,
  more: (count: number) => `...and ${count} more`,
  alertFooter: "Sent by iCTRL. A master admin can change which alerts are sent under Configurations.",
};

export type Messages = typeof en;

const fr: Messages = {
  invitationSubject: "Vous avez reçu une invitation à iCTRL",
  invitationText: (url, days) =>
    `Vous avez été invité à rejoindre une organisation sur iCTRL.\n\nAccepter l’invitation : ${url}\n\nCette invitation expire dans ${days} jours.`,
  resetSubject: "Réinitialisez votre mot de passe iCTRL",
  resetText: (url) =>
    `Ouvrez ce lien pour choisir un nouveau mot de passe :\n\n${url}\n\nSi vous n’avez pas fait cette demande, ignorez ce message et votre mot de passe restera inchangé.`,
  verifySubject: "Confirmez votre adresse courriel iCTRL",
  verifyText: (url) =>
    `Ouvrez ce lien pour confirmer votre adresse courriel :\n\n${url}\n\nSi vous n’avez pas créé ce compte, ignorez ce message et n’ouvrez pas le lien.`,
  magicLinkSubject: "Votre lien de connexion iCTRL",
  magicLinkText: (url) =>
    `Ouvrez ce lien pour vous connecter :\n\n${url}\n\nCe lien ne peut servir qu’une fois et expire bientôt.`,
  itemAdded: (label, amount) => `Article ajouté : ${label} (${amount} en stock)`,
  itemRemoved: (label) => `Article supprimé : ${label}`,
  checkout: (q, label, left) => `Sortie : ${q} x ${label} (reste : ${left})`,
  return: (q, label, amount) => `Retour : ${q} x ${label} (${amount} en stock)`,
  restock: (q, label, amount) => `Réapprovisionnement : ${q} x ${label} (${amount} en stock)`,
  outOfStock: (label) => `Rupture de stock : ${label}`,
  lowStock: (label, amount) => `Stock faible : ${label} (${amount} en stock)`,
  overstock: (label, amount, optimal) => `Surstock : ${label} (${amount} en stock, niveau optimal : ${optimal})`,
  backInStock: (label, amount) => `De retour en stock : ${label} (${amount} en stock)`,
  alertSubject: (line) => `Alerte iCTRL : ${line}`,
  alertSubjectMany: (count) => `Alerte iCTRL : ${count} événements d’inventaire`,
  more: (count) => `...et ${count} de plus`,
  alertFooter:
    "Envoyé par iCTRL. Un administrateur principal peut choisir les alertes envoyées dans Configurations.",
};

const es: Messages = {
  invitationSubject: "Le invitaron a iCTRL",
  invitationText: (url, days) =>
    `Le invitaron a unirse a una organización en iCTRL.\n\nAcepte la invitación: ${url}\n\nEsta invitación vence en ${days} días.`,
  resetSubject: "Restablezca su contraseña de iCTRL",
  resetText: (url) =>
    `Abra este enlace para elegir una contraseña nueva:\n\n${url}\n\nSi no lo solicitó, ignore este mensaje y su contraseña no cambiará.`,
  verifySubject: "Confirme su correo electrónico de iCTRL",
  verifyText: (url) =>
    `Abra este enlace para confirmar su correo electrónico:\n\n${url}\n\nSi no creó esta cuenta, ignore este mensaje y no abra el enlace.`,
  magicLinkSubject: "Su enlace de acceso a iCTRL",
  magicLinkText: (url) =>
    `Abra este enlace para iniciar sesión:\n\n${url}\n\nEl enlace solo se puede usar una vez y vence en poco tiempo.`,
  itemAdded: (label, amount) => `Artículo agregado: ${label} (${amount} en existencia)`,
  itemRemoved: (label) => `Artículo eliminado: ${label}`,
  checkout: (q, label, left) => `Salida: ${q} x ${label} (restante: ${left})`,
  return: (q, label, amount) => `Devolución: ${q} x ${label} (${amount} en existencia)`,
  restock: (q, label, amount) => `Reabastecimiento: ${q} x ${label} (${amount} en existencia)`,
  outOfStock: (label) => `Agotado: ${label}`,
  lowStock: (label, amount) => `Existencias bajas: ${label} (${amount} en existencia)`,
  overstock: (label, amount, optimal) =>
    `Exceso de existencias: ${label} (${amount} en existencia, óptimo: ${optimal})`,
  backInStock: (label, amount) => `De nuevo en existencia: ${label} (${amount} en existencia)`,
  alertSubject: (line) => `Alerta de iCTRL: ${line}`,
  alertSubjectMany: (count) => `Alerta de iCTRL: ${count} eventos de inventario`,
  more: (count) => `...y ${count} más`,
  alertFooter:
    "Enviado por iCTRL. Un administrador principal puede cambiar qué alertas se envían en Configuraciones.",
};

export const messages: Record<Language, Messages> = { en, fr, es };
