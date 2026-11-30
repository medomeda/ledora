/** Messages de contact pré-remplis (modifiables avant l'envoi) et liens WhatsApp / e-mail. */

export type MessageKind = "first" | "followup" | "appointment";

export const MESSAGE_KIND_LABELS: Record<MessageKind, string> = { first: "Premier contact", followup: "Relance", appointment: "Proposer un rendez-vous" };

export interface MessageContext {
  firstName: string;
  quizTitle: string | null;
  profileName: string | null;
  businessName: string;
  /** Lien public de prise de rendez-vous, s'il existe. */
  bookingUrl: string | null;
}

export function buildMessage(kind: MessageKind, c: MessageContext): { subject: string; body: string } {
  const hello = `Bonjour ${c.firstName},`;
  const diag = c.quizTitle ? `le diagnostic « ${c.quizTitle} »` : "notre diagnostic";
  const profile = c.profileName ? ` Votre profil : ${c.profileName}.` : "";
  const sign = `\n\n${c.businessName}`;
  switch (kind) {
    case "first":
      return { subject: `Votre résultat — ${c.quizTitle ?? c.businessName}`, body: `${hello}\n\nMerci d'avoir réalisé ${diag}.${profile} Je me permets de vous écrire pour voir comment je peux vous aider concrètement sur la suite. Seriez-vous disponible pour en parler ?${sign}` };
    case "followup":
      return { subject: `Pour faire suite à votre diagnostic`, body: `${hello}\n\nJe reviens vers vous suite à ${diag}.${profile} Avez-vous eu le temps d'y réfléchir ? Je reste disponible pour répondre à vos questions.${sign}` };
    case "appointment":
      return { subject: `Réservons un moment pour échanger`, body: `${hello}\n\nSuite à ${diag},${profile ? profile.replace(/^ /, " ") : ""} je vous propose un échange pour faire le point sur votre situation.${c.bookingUrl ? ` Vous pouvez choisir le créneau qui vous convient ici : ${c.bookingUrl}` : " Dites-moi quand vous êtes disponible."}${sign}` };
  }
}

/** Numéro pour wa.me : chiffres uniquement, préfixe international « 00 » retiré. Sans indicatif pays, le numéro est utilisé tel quel. */
export function whatsappNumber(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.replace(/^\+/, "").replace(/^00/, "");
}

export const whatsappLink = (phone: string, text: string) => `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;
export const mailtoLink = (email: string, subject: string, body: string) => `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
