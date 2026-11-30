import "server-only";
import { formatLong } from "@/lib/booking/time";
import { siteUrl } from "@/lib/site";
import { sendMail } from "@/server/mailer";
import { LOCATION_LABELS, type BookingResult } from "@/services/booking.service";

/**
 * Messages liés aux rendez-vous. L'envoi réel dépend du fournisseur d'e-mails (voir mailer.ts) : tant qu'il n'est pas branché,
 * ils sont consignés dans la console du serveur. Une panne d'envoi ne doit JAMAIS faire échouer une réservation déjà enregistrée.
 */
const safe = async (p: Promise<void>) => { try { await p; } catch (err) { console.error("[mail rendez-vous] envoi impossible", err); } };

export const guestLink = (token: string) => `${siteUrl()}/rendez-vous/${token}`;

export async function mailBookingConfirmed({ appointment: a, type, business }: BookingResult) {
  const when = formatLong(a.startsAt, a.guestTimezone);
  const where = a.status === "confirmed" && type.locationDetail ? `\nLieu / lien : ${type.locationDetail}` : "";
  await safe(sendMail({
    to: a.guestEmail,
    subject: `Rendez-vous confirmé — ${type.name} avec ${business.name}`,
    text: `Bonjour ${a.guestName},\n\nVotre rendez-vous est confirmé.\n\n${type.name} (${type.durationMin} min, ${LOCATION_LABELS[type.location].toLowerCase()})\n${when}${where}\n\nPour consulter, ajouter à votre agenda ou annuler : ${guestLink(a.cancelToken)}\n\n${business.name}`,
    link: guestLink(a.cancelToken),
  }));
  if (business.contactEmail) {
    await safe(sendMail({
      to: business.contactEmail,
      subject: `Nouveau rendez-vous — ${a.guestName}`,
      text: `${a.guestName} (${a.guestEmail}${a.guestPhone ? `, ${a.guestPhone}` : ""}) a réservé « ${type.name} ».\n${formatLong(a.startsAt, a.guestTimezone)} (heure du visiteur)${a.guestNote ? `\n\nMessage : ${a.guestNote}` : ""}\n\nRetrouvez-le dans Leadora, rubrique Rendez-vous.`,
    }));
  }
}

export async function mailBookingCancelled({ appointment: a, type, business }: BookingResult, by: "guest" | "owner") {
  const when = formatLong(a.startsAt, a.guestTimezone);
  if (by === "owner") {
    await safe(sendMail({ to: a.guestEmail, subject: `Rendez-vous annulé — ${type.name}`, text: `Bonjour ${a.guestName},\n\n${business.name} a dû annuler votre rendez-vous « ${type.name} » prévu le ${when}.\nVous pouvez en choisir un autre sur ${siteUrl()}/rdv/${business.slug}\n\n${business.name}` }));
  } else if (business.contactEmail) {
    await safe(sendMail({ to: business.contactEmail, subject: `Rendez-vous annulé — ${a.guestName}`, text: `${a.guestName} a annulé « ${type.name} » prévu le ${when} (heure du visiteur). Le créneau est de nouveau disponible.` }));
  }
}
