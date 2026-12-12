// Séances UGC de Malo (réservations relevées dans ses mails).
// Liste temporaire : l'écran « Mes séances UGC » disparaît quand tout est
// noté ou passé ; ce fichier pourra alors être supprimé.
export const UGC_SESSIONS = [
  ['SPIDER-MAN : BRAND NEW DAY', '2026-08-07', 'UGC Ciné Cité Lille', 1],
  ["L'ODYSSÉE", '2026-07-25', 'UGC Ciné Cité Lille', 1],
  ['MICHAEL', '2026-04-23', 'UGC Ciné Cité Lille', 2],
  ['MARTY SUPREME', '2026-02-20', 'UGC Ciné Cité Lille', 1],
  ['GOUROU', '2026-02-06', 'UGC Ciné Cité Lille', 1],
  ["L'AME IDEALE", '2026-01-17', 'UGC Ciné Cité Lille', 1],
  ['LA FEMME DE MÉNAGE', '2026-01-03', 'UGC Ciné Cité Lille', 1],
  ['SIRAT', '2025-09-20', 'UGC Ciné Cité Lille', 1],
  ['MATERIALISTS', '2025-07-26', 'UGC Ciné Cité Lille', 1],
  ["L'AMOUR, C'EST SURCOTÉ", '2025-05-24', 'UGC Ciné Cité Lille', 1],
  ['MA MÈRE, DIEU ET SYLVIE VARTAN', '2025-03-29', 'UGC Ciné Cité Lille', 1],
  ['UN PARFAIT INCONNU', '2025-03-08', 'UGC Ciné Cité Lille', 1],
  ['UN OURS DANS LE JURA', '2025-01-18', 'UGC Ciné Cité Lille', 1],
  ["L'AMOUR AU PRÉSENT", '2025-01-17', 'UGC Ciné Cité Lille', 2],
  ['WICKED', '2024-12-15', 'UGC Ciné Cité Lille', 1],
  ['LE PANACHE', '2024-11-24', 'UGC Ciné Cité Lille', 1],
  ['MONSIEUR AZNAVOUR', '2024-11-10', 'UGC Ciné Cité Lille', 1],
  ["L'AMOUR OUF", '2024-11-03', 'UGC Ciné Cité Lille', 1],
  ['LEE MILLER', '2024-10-16', 'UGC Ciné Cité Lille', 1],
  ['NI CHAÎNES NI MAÎTRES', '2024-09-28', 'Le Majestic', 1],
  ['LE COMTE DE MONTE-CRISTO', '2024-08-30', 'UGC Ciné Cité Lille', 1],
  ['GOLO ET RITCHIE', '2024-08-16', 'UGC Ciné Cité Lille', 1],
  ['POURQUOI TU SOURIS ?', '2024-07-06', 'UGC Ciné Cité Lille', 1],
  ['VICE-VERSA 2', '2024-07-02', 'UGC Ciné Cité Lille', 2],
  ['BAD BOYS : RIDE OR DIE', '2024-06-13', 'UGC Ciné Cité Lille', 1],
  ['BACK TO BLACK', '2024-05-06', 'UGC Ciné Cité Lille', 1],
  ["UN P'TIT TRUC EN PLUS", '2024-05-04', 'UGC Ciné Cité Lille', 1],
  ['CHALLENGERS', '2024-04-27', 'UGC Ciné Cité Lille', 1],
  ['NOUS, LES LEROY', '2024-04-20', 'UGC Ciné Cité Lille', 2],
  ['PAS DE VAGUES', '2024-04-05', 'UGC Ciné Cité Lille', 1],
  ['KUNG FU PANDA 4', '2024-03-29', 'UGC Ciné Cité Lille', 1],
  ['14 JOURS POUR ALLER MIEUX', '2024-02-26', 'UGC Ciné Cité Lille', 2],
  ['UNE VIE', '2024-02-24', 'UGC Ciné Cité Lille', 1],
  ['BOB MARLEY : ONE LOVE', '2024-02-23', 'UGC Ciné Cité Lille', 1],
  ["LA ZONE D'INTÉRÊT", '2024-02-10', 'Le Majestic', 1],
  ['PAUVRES CRÉATURES', '2024-02-02', 'UGC Ciné Cité Lille', 1],
  ['COMME UN PRINCE', '2024-01-27', 'UGC Ciné Cité Lille', 1],
  ['LA TRESSE', '2024-01-07', 'UGC Ciné Cité Lille', 1],
  ['PRISCILLA', '2024-01-05', 'UGC Ciné Cité Lille', 1],
  ['LES TROIS MOUSQUETAIRES : MILADY', '2023-12-15', 'UGC Ciné Cité Lille', 1],
  ['BÂTIMENT 5', '2023-12-10', 'UGC Ciné Cité Lille', 1],
  ["HUNGER GAMES: LA BALLADE DU SERPENT ET DE L'OISEAU CHANTEUR", '2023-11-18', 'UGC Ciné Cité Lille', 1],
  ['3 JOURS MAX', '2023-11-11', 'UGC Ciné Cité Lille', 1],
  ['LE CONSENTEMENT', '2023-11-03', 'UGC Ciné Cité Lille', 1],
  ['UNE ANNÉE DIFFICILE', '2023-10-24', 'UGC Ciné Cité Lille', 1],
  ['LE PROCÈS GOLDMAN', '2023-10-19', 'Le Majestic', 1],
  ['Le Livre des solutions', '2023-10-14', 'UGC Ciné Cité Lille', 1],
  ['OPPENHEIMER', '2023-07-23', 'UGC Ciné Cité Les Halles', 1]
].map(([titre, date, cinema, seances]) => ({ key: `${titre}|${date}`, titre, date, cinema, seances }));

const DONE_KEY = 'bebs_ugc_done';

export function readUgcDone() {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function writeUgcDone(done) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(done));
  } catch {
    // stockage indisponible : l'écran resservira ces films, sans gravité
  }
}

// « SPIDER-MAN : BRAND NEW DAY » → « Spider-Man : Brand New Day »
export function prettyTitle(raw) {
  if (raw !== raw.toUpperCase()) return raw;
  const lower = raw.toLowerCase();
  return lower.replace(/(^|[\s\-'’:(])([a-zà-ÿ])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

export function formatSessionDate(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}
