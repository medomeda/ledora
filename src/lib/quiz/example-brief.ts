const ACTIVITY: Record<string, string> = { coaching: "coaching", formation: "formation", conseil: "conseil", entrepreneuriat: "accompagnement d'entrepreneurs", services: "prestation de services", autre: "mon activité" };

/** Exemple de description adapté à l'activité de l'utilisateur (et non un exemple figé d'un autre métier, qui induit en erreur). */
export function exampleBrief(b: { activityType: string; industry: string; offers: string[] }): string {
  const activity: string = b.industry.trim() || ACTIVITY[b.activityType] || "mon activité";
  const offer = b.offers[0] ? `, puis leur proposer « ${b.offers[0]} »` : ", puis leur proposer l'accompagnement adapté";
  return `Ex. : Mon activité : ${activity.charAt(0).toLowerCase()}${activity.slice(1)}. Je veux attirer [votre cible : qui, avec quel problème ?]. Le quiz doit révéler [ce que vous voulez savoir : leur niveau, leur profil, leurs blocages…]${offer}.`;
}
