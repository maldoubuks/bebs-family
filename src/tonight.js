// Moteur de « Ce soir » : envies, filtre « jamais déçus », goûts du couple
// appris à partir de leurs avis, et sélection de 3 propositions expliquées.

import { personWeight, tasteWeight, isWanted } from './scores.jsx';

// Seuils de qualité par défaut : note TMDB minimale et nombre d'avis minimal.
const DEFAULT_QUALITY = { movie: [7.0, 400], tv: [7.5, 150] };

export const TONIGHT_MOODS = [
  {
    value: 'comedy_fr', emoji: '🥐', label: 'Comédie française qui fait du bien', desc: 'On rit et on est touchés',
    movie: { genres: '35' }, tv: { genres: '35' }, language: 'fr',
    quality: { movie: [6.4, 150], tv: [7.0, 30] },
    match: /comédie/,
    isComedy: true
  },
  {
    value: 'bande', emoji: '👯', label: 'Bande de potes & secrets de famille', desc: 'Choral, humain, générationnel',
    movie: { genres: '18|35', without: '16,28,53,80,27,10752,878,14,9648' },
    tv: { genres: '18|35', without: '16,10759,80,10765,9648' },
    language: 'fr',
    quality: { movie: [6.5, 150], tv: [7.0, 30] },
    match: /drame|comédie/,
    exclude: /thriller|crime|action|horreur|guerre|science|fantas|mystère|policier|animation/
  },
  {
    value: 'fresque', emoji: '⚔️', label: 'Grande fresque, aventure', desc: 'Du souffle, des destins',
    movie: { genres: '12|36|10752', without: '16,35' }, tv: { genres: '10759|10768', without: '16,35' },
    match: /aventure|histoire|guerre|war/,
    exclude: /comédie|animation/
  },
  {
    value: 'true_story', emoji: '📜', label: 'Histoire vraie', desc: 'Biopic et faits réels',
    movie: { genres: '18|36', keywords: '9672' }, tv: { keywords: '9672' },
    quality: { movie: [6.9, 300], tv: [7.3, 80] },
    // Seul TMDB sait si c'est une histoire vraie : pas de déduction par genre.
    match: null
  },
  {
    value: 'thriller', emoji: '🕵️', label: 'Thriller tendu, enquête', desc: 'Tension et rebondissements',
    movie: { genres: '53|80|9648', without: '35,16,10751,14,878' }, tv: { genres: '80|9648', without: '35,16,10751,10765' },
    match: /thriller|crime|mystère|policier/,
    exclude: /comédie|animation|famil|fantas|science/
  },
  {
    value: 'spectacle', emoji: '💥', label: 'Gros spectacle', desc: 'Action, super-héros, effets',
    movie: { genres: '28|878', without: '16' }, tv: { genres: '10759|10765', without: '16' },
    quality: { movie: [6.8, 1000], tv: [7.5, 150] },
    match: /action|science|fantas/,
    exclude: /animation|comédie française/
  },
  {
    value: 'emotion', emoji: '🥹', label: 'Émotion, larmes', desc: 'Une belle histoire qui touche',
    movie: { genres: '18|10749', without: '28,53,80,27,878,14,9648,10752' },
    tv: { genres: '18', without: '10759,80,10765,9648,10768,10764' },
    match: /drame|romance/,
    exclude: /action|thriller|crime|horreur|science|fantas|mystère|policier|guerre/
  },
  {
    value: 'laugh', emoji: '😂', label: 'Juste rire', desc: 'Comédies de tous horizons',
    movie: { genres: '35' }, tv: { genres: '35' },
    quality: { movie: [6.7, 300], tv: [7.3, 80] },
    match: /comédie/,
    isComedy: true
  }
];

export const TONIGHT_MOOD_MAP = Object.fromEntries(TONIGHT_MOODS.map((mood) => [mood.value, mood]));

// Sans envie précise, on mélange vos valeurs sûres.
export const DEFAULT_MOODS = ['comedy_fr', 'thriller', 'fresque'];

export const qualityFor = (moodValues, mediaType) => {
  const thresholds = (moodValues.length ? moodValues : DEFAULT_MOODS)
    .map((value) => TONIGHT_MOOD_MAP[value]?.quality?.[mediaType] || DEFAULT_QUALITY[mediaType]);
  return [Math.min(...thresholds.map((t) => t[0])), Math.min(...thresholds.map((t) => t[1]))];
};

const lower = (value) => String(value || '').toLowerCase();
const genreText = (item) => (item.genres || []).join(' ').toLowerCase();

// Vraie comédie. TMDB classe Les Chatouilles et Intouchables de la même façon
// (Drame + Comédie). Strict (rangée « Comédies ») : Comédie en genre principal,
// ou animation comique. Sinon (envies) : on accepte aussi la comédie
// dramatique, sauf si le résumé annonce un sujet lourd.
const HEAVY_THEMES = /viol|abus|incest|pédophil|agress|suicid|génocid|déport|holocauste|shoah|massacre|torture|cancer|meurtr|douleur|traumat|deuil|déni|orphelin|mort de sa|mort de son/i;
// Les genres ne distinguent pas une comédie triste (Des jours meilleurs :
// alcoolisme, accident) d'une comédie qui fait du bien (Le Grand Bain) : tous
// sont Comédie + Drame dans TMDB. Ses mots-clés, eux, le disent. Un mot-clé
// feel-good l'emporte sur un thème lourd (Intouchables : feelgood + tétraplégie).
const HEAVY_KEYWORDS = /\b(death|dying|grief|mourning|bereavement|funeral|terminal illness|cancer|alcoholism|alcoholic|alcohol problems?|addiction|drug addiction|overdose|suicide|depression|car accident)\b/;
const FEELGOOD_KEYWORDS = /feel-?\s?good|cheerful|comforting|uplifting|heartwarming|inspiring story|lighthearted/;
const keywordText = (item) => (Array.isArray(item?.keywords) ? item.keywords.join(' | ').toLowerCase() : '');
export const isFeelGood = (item) => FEELGOOD_KEYWORDS.test(keywordText(item));
export const isHeavyByKeywords = (item) => {
  // Un film familial n'est pas « triste » pour un mot-clé (L'Âge de glace : dying and death).
  if (/familial|kids/.test(genreText(item))) return false;
  const text = keywordText(item);
  return Boolean(text) && HEAVY_KEYWORDS.test(text) && !FEELGOOD_KEYWORDS.test(text);
};

export const isComedy = (item, { strict = false } = {}) => {
  const genres = (item.genres || []).map(lower);
  const comic = genres.some((g) => g === 'comédie' || g === 'comédie dramatique');
  if (!comic) return false;
  if (isHeavyByKeywords(item)) return false;
  const heavy = HEAVY_THEMES.test(String(item.synopsis || ''));
  if (genres[0] === 'comédie') return true;
  if (genres[0] === 'animation') return !heavy;
  if (strict) return false;
  return !heavy;
};

export const isFrenchTitle = (item) =>
  lower(item.originalLanguage).startsWith('fr') || /française|français/.test(genreText(item));

// Genres TMDB restés en anglais (séries) ramenés à leur équivalent français,
// pour qu'un « War & Politics » compte comme la guerre que vous aimez moins.
const GENRE_ALIASES = {
  'war & politics': 'guerre',
  'action & adventure': 'action',
  'sci-fi & fantasy': 'science-fiction',
  'science-fiction & fantastique': 'science-fiction',
  kids: 'familial',
  news: 'documentaire',
  reality: 'téléréalité',
  soap: 'drame',
  talk: 'talk-show'
};
export const genreKey = (genre) => GENRE_ALIASES[lower(genre)] || lower(genre);
// Trop larges pour expliquer un choix : presque tout votre catalogue en a un.
const BROAD_GENRES = new Set(['drame', 'comédie', 'cinéma français', 'série française', 'comédie française']);

// Documentaires et animation : la « distribution » est un narrateur ou une voix, elle ne dit rien de
// vos goûts. Séries : le « réalisateur » est souvent un producteur.
const peopleOf = (item) =>
  (/documentaire|animation/i.test((item.genres || []).join(' ')) ? [] : [
    item.type === 'Série' || item.tmdbMediaType === 'tv' ? null : item.realisateur,
    ...(item.casting || []).slice(0, 4)
  ])
    .flatMap((name) => String(name || '').split(','))
    .map((name) => name.trim())
    .filter((name) => name && !/inconnu|non renseign/i.test(name));

// Note sur 10 si elle existe (9/10 pèse bien plus que 6,5/10), sinon
// l'ancienne réaction.
// Les envies (« j'aimerais le voir », « pas pour moi ») comptent aussi, en
// plus léger, pour les titres pas encore vus.
const reactionWeight = (item, weightOf = tasteWeight) => {
  const weights = [weightOf(item, 'malo'), weightOf(item, 'momo')].filter((w) => w !== null);
  if (!weights.length) return null;
  return weights.reduce((sum, w) => sum + w, 0) / weights.length;
};

// Chaque genre, personne et la langue française reçoivent une affinité
// moyenne (pas une somme) : 20 comédies notées 7 ne pèsent pas plus qu'une
// poignée notées 10. Un petit « lissage » évite qu'un seul film suffise à
// faire d'un acteur une valeur sûre.
// Tout est mesuré par rapport à votre note moyenne : un genre noté comme
// d'habitude vaut 0, au-dessus il attire, en dessous il repousse.
const average = (sums, counts, smoothing, baseline, minCount = 1) => {
  const out = {};
  Object.keys(sums).forEach((key) => {
    if (counts[key] < minCount) return;
    out[key] = (sums[key] - counts[key] * baseline) / (counts[key] + smoothing);
  });
  return out;
};

// Vos corrections (page « Ce qu'on sait de vous ») priment sur ce que le
// moteur a déduit : 'like' attire nettement, 'dislike' repousse nettement.
const OVERRIDE_VALUE = { genres: { like: 0.9, dislike: -1.2 }, people: { like: 1.5, dislike: -2 } };
const applyOverrides = (values, overrides = {}, kind) => {
  const out = { ...values };
  Object.entries(overrides).forEach(([key, choice]) => {
    if (OVERRIDE_VALUE[kind][choice] !== undefined) out[key] = OVERRIDE_VALUE[kind][choice];
  });
  return out;
};

export const buildTasteProfile = (catalog, overrides = {}) => {
  const genreSum = {};
  const genreCount = {};
  const peopleSum = {};
  const peopleCount = {};
  let frenchSum = 0;
  let frenchCount = 0;
  const rated = [];
  catalog.forEach((item) => {
    const w = reactionWeight(item);
    if (w === null) return;
    (item.genres || []).forEach((genre) => {
      const key = genreKey(genre);
      genreSum[key] = (genreSum[key] || 0) + w;
      genreCount[key] = (genreCount[key] || 0) + 1;
    });
    peopleOf(item).forEach((name) => {
      peopleSum[name] = (peopleSum[name] || 0) + w;
      peopleCount[name] = (peopleCount[name] || 0) + 1;
    });
    if (isFrenchTitle(item)) {
      frenchSum += w;
      frenchCount += 1;
    }
    if (w !== 0) rated.push({ item, w });
  });
  rated.sort((a, b) => b.w - a.w);
  // La moyenne de référence ne vient que des vraies notes.
  const all = catalog.map((item) => reactionWeight(item, personWeight)).filter((w) => w !== null);
  const baseline = all.length ? all.reduce((sum, w) => sum + w, 0) / all.length : 0;
  return {
    // Lissage fort : 3 documentaires adorés ne doivent pas peser plus que
    // 108 drames. Il faut beaucoup de titres pour qu'un genre décolle.
    genres: applyOverrides(average(genreSum, genreCount, 8, baseline), overrides.genres, 'genres'),
    // Une personne ne compte qu'à partir de 2 titres notés : un seul film
    // raté ne doit pas suffire à bannir une actrice.
    people: applyOverrides(average(peopleSum, peopleCount, 2, baseline, 2), overrides.people, 'people'),
    genreCount,
    peopleCount,
    french: (frenchSum - frenchCount * baseline) / (frenchCount + 3),
    baseline,
    rated,
    size: rated.length
  };
};

// Courbe douce au lieu d'un plafond : plus ça vous ressemble, plus ça monte,
// sans que tous les bons candidats finissent ex æquo.
const soft = (value, scale, max) => max * Math.tanh(value / scale);

// Proximité avec vos avis : positif si ça ressemble à ce que vous avez aimé,
// négatif si ça ressemble à ce qui vous a déçus. Échelle d'environ -10 à +16.
export const tasteScore = (item, profile) => {
  if (!profile.size) return 0;
  const itemGenres = [...new Set((item.genres || []).map(genreKey))];
  const genreValues = itemGenres.map((genre) => profile.genres[genre] || 0);
  // Un genre que vous n'aimez pas pèse plus qu'un genre voisin que vous
  // aimez : un documentaire de guerre n'est pas « un documentaire ».
  const genreScore = genreValues.length
    ? genreValues.reduce((sum, value) => sum + value, 0) / genreValues.length + 0.7 * Math.min(0, ...genreValues)
    : 0;
  const peopleScore = peopleOf(item).reduce((sum, name) => sum + (profile.people[name] || 0), 0);
  const frenchScore = isFrenchTitle(item) ? profile.french : 0;
  return soft(genreScore, 0.6, 6) + soft(peopleScore, 1.5, 7) + soft(frenchScore, 0.5, 3);
};

// Le titre adoré qui ressemble le plus à celui-ci, pour expliquer le choix.
export const tasteReason = (item, profile) => {
  const itemPeople = peopleOf(item);
  const itemGenres = new Set((item.genres || []).map(genreKey));
  let best = null;
  profile.rated.filter((entry) => entry.w >= 1.5).forEach(({ item: loved }) => {
    if (lower(loved.titre) === lower(item.titre)) return;
    const lovedPeople = peopleOf(loved);
    const isFilm = (entry) => entry.type !== 'Série' && entry.tmdbMediaType !== 'tv';
    const director = isFilm(loved) && isFilm(item) && loved.realisateur && item.realisateur && lower(loved.realisateur) === lower(item.realisateur);
    const sharedCast = itemPeople.filter((name) => lovedPeople.includes(name) && name !== item.realisateur);
    const shared = [...new Set((loved.genres || []).map(genreKey))].filter((genre) => itemGenres.has(genre));
    const sharedGenres = shared.length;
    // « Dans l'esprit de » demande au moins un genre précis en commun.
    const specificShared = shared.filter((genre) => !BROAD_GENRES.has(genre)).length;
    const sameOrigin = isFrenchTitle(loved) === isFrenchTitle(item) ? 1 : 0;
    const score = (director ? 6 : 0) + sharedCast.length * 4 + sharedGenres + sameOrigin;
    if (!best || score > best.score) best = { score, loved, director, sharedCast, sharedGenres, specificShared };
  });
  if (!best || best.score < 2) return null;
  if (best.director) return `Même réalisateur que « ${best.loved.titre} », que vous avez adoré`;
  if (best.sharedCast.length) return `Avec ${best.sharedCast[0]}, comme dans « ${best.loved.titre} »`;
  if (best.sharedGenres < 2 || best.specificShared < 1) return null;
  return `Dans l’esprit de « ${best.loved.titre} », que vous avez adoré`;
};

// Raison affichée sur une carte : le titre adoré le plus proche, sinon le
// genre que vous aimez le plus parmi les siens.
export const whyFor = (item, profile) => {
  if (!profile?.size) return null;
  const fromLoved = tasteReason(item, profile);
  if (fromLoved) return fromLoved;
  const liked = (item.genres || [])
    .map((genre) => [genreKey(genre), profile.genres[genreKey(genre)] || 0])
    .filter(([genre, value]) => value >= 0.15 && !BROAD_GENRES.has(genre))
    .sort((a, b) => b[1] - a[1])[0];
  return liked ? `Vous aimez : ${lower(liked[0])}` : null;
};

// Note pondérée par le nombre d'avis : 8/10 sur 40 avis compte moins que
// 7,6/10 sur 20 000.
export const reliableRating = (item) => {
  const vote = Number(item.tmdbVote) || 0;
  const count = Number(item.tmdbVoteCount) || 0;
  if (!vote) return 6;
  // Séries françaises : peu d'avis sur TMDB, on leur fait davantage confiance.
  const frenchSeries = (item.type === 'Série' || item.tmdbMediaType === 'tv') && lower(item.originalLanguage).startsWith('fr');
  const prior = frenchSeries ? 25 : 300;
  return (vote * count + 6.6 * prior) / (count + prior);
};

const formatCount = (count) =>
  count >= 1000 ? `${(count / 1000).toFixed(count >= 10000 ? 0 : 1).replace('.', ',')} k` : String(count);

// AlloCiné (via whatson-api, gratuit, sans clé, ~40 requêtes/heure) :
// mis en cache dans le navigateur pour ne pas redemander.
const ALLOCINE_CACHE = 'bebs_family_allocine';
export const fetchAllocine = async (item) => {
  if (!item?.tmdbId || item.allocine !== undefined) return item;
  const type = item.type === 'Série' || item.tmdbMediaType === 'tv' ? 'tvshow' : 'movie';
  const key = `${type}-${item.tmdbId}`;
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(ALLOCINE_CACHE)) || {}; } catch { /* vide */ }
  if (key in cache) return { ...item, allocine: cache[key] };
  try {
    const res = await fetch(`https://whatson-api.onrender.com/?tmdbId=${item.tmdbId}&item_type=${type}`);
    if (!res.ok) return item;
    const hit = (await res.json()).results?.[0];
    const a = hit?.allocine;
    const b = hit?.betaseries;
    const value = a?.users_rating || b?.users_rating ? {
      users: a?.users_rating || null, count: a?.users_rating_count || 0, critics: a?.critics_rating || null, url: a?.url || null,
      bs: b?.users_rating || null, bsCount: b?.users_rating_count || 0
    } : null;
    cache[key] = value;
    try { localStorage.setItem(ALLOCINE_CACHE, JSON.stringify(cache)); } catch { /* plein */ }
    return { ...item, allocine: value };
  } catch {
    return item;
  }
};

// 2e critère, après vos notes : AlloCiné spectateurs (±6 points environ, contre
// ±32 pour vos goûts). Sans AlloCiné, TMDB compte moins (peu fiable en France).
// Note du public sur 100 : AlloCiné pour les films, BetaSeries pour les séries
// (l'autre si la première a trop peu d'avis), TMDB en dernier recours.
// 2/5 → 0, 5/5 → 100.
export const publicNote = (item) => {
  const a = item.allocine || {};
  const series = item.type === 'Série' || item.tmdbMediaType === 'tv';
  const allo = a.users && a.count >= 20 ? a.users : null;
  const beta = a.bs && a.bsCount >= 20 ? a.bs : null;
  const on5 = series ? (beta ?? allo) : (allo ?? beta);
  const value = on5 ?? reliableRating(item) / 2;
  return Math.max(0, Math.min(100, ((value - 2) / 3) * 100));
};

// Vos goûts sur 100 (50 = neutre).
const tasteNote = (taste) => Math.max(0, Math.min(100, 50 + taste * 3));

// Classement : 80 % vos notes, 20 % le public.
export const publicScore = (item) => publicNote(item) * 0.2;
// Un titre que vous avez dit avoir envie de voir passe devant.
const WANTED_BONUS = 10;
export const matchScore = (item, profile) => tasteNote(tasteScore(item, profile)) * 0.8 + publicScore(item)
  + (isWanted(item) ? WANTED_BONUS : 0);

// Navet : AlloCiné spectateurs sous 2,8/5 (assez d'avis), sinon TMDB faible.
export const isFlop = (item) => {
  const a = item.allocine;
  if (a?.users && a.count >= 20) return a.users < 2.8;
  return Number(item.tmdbVote) > 0 && reliableRating(item) < 6.2;
};

const ratingLine = (item) => {
  const a = item.allocine;
  if (!a?.users && a?.bs) return `BetaSeries ${a.bs.toFixed(1).replace('.', ',')}/5`;
  if (a?.users) return `AlloCiné ${a.users.toFixed(1).replace('.', ',')}/5 spectateurs${a.critics ? ` • ${a.critics.toFixed(1).replace('.', ',')}/5 presse` : ''}`;
  const vote = Number(item.tmdbVote);
  if (!vote) return 'Très bien noté';
  const count = Number(item.tmdbVoteCount) || 0;
  return `${vote.toFixed(1).replace('.', ',')}/10${count ? ` sur ${formatCount(count)} avis` : ''}`;
};

// L'envie choisie est un filtre : un titre qui ne correspond à aucune des
// envies cochées n'est jamais proposé.
export const fitsMoods = (item, moodValues) => {
  if (!moodValues.length) return true;
  // Un documentaire n'est ni une comédie, ni un thriller, ni « émotion » :
  // seule « Histoire vraie » (via TMDB) peut en proposer.
  if (/documentaire/.test(genreText(item)) && !(item.matchedMood === 'true_story' && moodValues.includes('true_story'))) return false;
  if (item.matchedMood && moodValues.includes(item.matchedMood)
    && (!TONIGHT_MOOD_MAP[item.matchedMood]?.isComedy || isComedy(item))) return true;
  const text = genreText(item);
  // « Histoire vraie » : les mots-clés TMDB du catalogue le disent (82 titres),
  // sans appel réseau (l'espace invité n'interroge pas TMDB pour ça).
  if (moodValues.includes('true_story') && /true story|biograph|biopic|real event/.test(keywordText(item))) return true;
  return moodValues.some((value) => {
    const mood = TONIGHT_MOOD_MAP[value];
    if (!mood?.match) return false;
    if (mood.language === 'fr' && !isFrenchTitle(item)) return false;
    if (mood.exclude?.test(text)) return false;
    if (mood.isComedy && !isComedy(item)) return false;
    return mood.match.test(text);
  });
};

// Questions « Affiner » : elles s'appuient sur ce que tous les titres ont
// (genres, durée, titre), pas sur des infos que seuls quelques-uns ont.
export const refineFit = (item, answers = {}) => {
  const text = genreText(item);
  const title = lower(item.titre);
  const minutes = Number(item.dureeMin) || 0;
  const has = (key, value) => (answers[key] || []).includes(value);
  const light = /comédie|famil|animation/.test(text) && !/thriller|horreur|guerre|crime/.test(text);
  let bonus = 0;
  if (has('pace', 'fast')) bonus += /action|thriller|aventure|comédie/.test(text) ? 4 : -3;
  if (has('pace', 'fast') && minutes > 140) bonus -= 3;
  if (has('pace', 'sunny')) bonus += /comédie|aventure|romance/.test(text) ? 3 : 0;
  if (has('pace', 'slow_ok')) bonus += /drame|histoire|romance/.test(text) ? 3 : 0;
  if (has('energy', 'feelgood')) bonus += light ? 5 : -4;
  if (has('energy', 'human_drama')) bonus += /drame|romance/.test(text) ? 5 : -2;
  if (has('energy', 'mindbending')) bonus += /mystère|thriller|science/.test(text) ? 5 : -2;
  if (has('occasion', 'christmas')) bonus += /noël|christmas/.test(title) ? 8 : /famil/.test(text) ? 3 : 0;
  // Soirée famille = un film qu'on regarde tous ensemble, pas un programme
  // pour enfants : comédie, aventure, histoire qui fait du bien ; jamais dur.
  if (has('occasion', 'family_cocoon')) {
    bonus += /horreur|thriller|guerre|crime/.test(text) ? -6
      : /kids/.test(text) ? -4
      : /animation/.test(text) ? 0
      : /comédie|aventure|famil/.test(text) ? 5 : 0;
  }
  if (has('occasion', 'couple')) bonus += /romance|drame/.test(text) ? 4 : 0;
  if (has('occasion', 'action_night')) bonus += /action|thriller|aventure/.test(text) ? 5 : -3;
  if (has('occasion', 'summer_friends')) bonus += /comédie|aventure/.test(text) ? 4 : 0;
  if (has('occasion', 'rainy')) bonus += /drame|romance/.test(text) ? 4 : 0;
  return bonus;
};

// Classement : vos goûts ET vos réponses du soir, à poids comparables.
// Avant, les goûts pesaient jusqu'à 80 points et les réponses « Affiner »
// 3 à 8 : on avait beau répondre, les mêmes titres revenaient.
// - chaque envie cochée que le titre remplit compte (rire + comédie française
//   > seulement l'une des deux), surtout si c'est son genre principal ;
// - les réponses Affiner pèsent ×2,5 ;
// - un titre déjà proposé ces derniers jours recule, et un peu de hasard
//   fait varier les idées d'une fois sur l'autre.
const MOOD_WEIGHT = 6;
const REFINE_WEIGHT = 2.5;
const SHOWN_KEY = 'bebs_tonight_shown';
const SHOWN_DAYS = 14;

const readShown = () => {
  try {
    const all = JSON.parse(localStorage.getItem(SHOWN_KEY) || '{}');
    const limit = Date.now() - SHOWN_DAYS * 86400000;
    return Object.fromEntries(Object.entries(all).map(([id, times]) => [id, (times || []).filter((t) => t > limit)]).filter(([, times]) => times.length));
  } catch {
    return {};
  }
};

// À appeler quand des idées sont montrées : elles reculeront la prochaine fois.
export const rememberShown = (items) => {
  try {
    const shown = readShown();
    items.forEach((item) => { shown[item.id] = [...(shown[item.id] || []), Date.now()].slice(-5); });
    localStorage.setItem(SHOWN_KEY, JSON.stringify(shown));
  } catch {}
};

export const moodFit = (item, moodValues) => {
  if (!moodValues.length) return 0;
  const matched = moodValues.filter((value) => fitsMoods(item, [value]));
  const main = lower((item.genres || [])[0]);
  const primary = matched.some((value) => TONIGHT_MOOD_MAP[value]?.match?.test(main));
  return matched.length + (primary ? 0.7 : 0);
};

export const scoreTonight = (item, profile, moodValues, answers = {}, { shown = readShown(), jitter = Math.random } = {}) => {
  const quality = reliableRating(item);
  const taste = tasteScore(item, profile);
  const refine = refineFit(item, answers);
  const fit = moodFit(item, moodValues) * MOOD_WEIGHT + refine * REFINE_WEIGHT;
  const prior = !moodValues.length && isFrenchTitle(item) && /comédie/.test(genreText(item)) ? 2 : 0;
  const repeat = (shown[item.id]?.length || 0) * 12;
  // Programme jeunesse (Code Lyoko…) : jamais en tête, même en soirée famille.
  const kids = /kids/.test(genreText(item)) ? 15 : 0;
  const total = tasteNote(taste) * 0.8 + publicScore(item) + fit + prior
    + (isWanted(item) ? WANTED_BONUS : 0) - repeat - kids + jitter() * 6;
  return { quality, taste, refine, fit, total };
};

// 3 propositions : la valeur sûre, pile vos goûts, le pari. Le reste suit,
// trié par score, pour « 3 autres idées ». Toutes respectent vos réponses.
export const pickTonight = (candidates, profile) => {
  const pool = [...candidates].sort((a, b) => b.tonight.total - a.tonight.total);
  const used = new Set();
  const take = (item, label, reason) => {
    used.add(item.id);
    return { ...item, pickLabel: label, pickReason: reason };
  };
  const picks = [];
  // On choisit parmi les mieux classés pour vos réponses, pas dans toute la liste.
  const head = pool.slice(0, Math.max(8, Math.ceil(pool.length / 3)));

  // Valeur sûre : votre meilleur classement parmi les titres que le public
  // aime aussi (aucun navet n'arrive jusqu'ici).
  const sure = head.find((item) => item.tonight.quality >= 7.2) || head[0];
  if (sure) picks.push(take(sure, 'La valeur sûre', ratingLine(sure)));

  const mine = head.filter((item) => !used.has(item.id)).sort((a, b) => b.tonight.taste - a.tonight.taste)[0];
  if (mine) {
    const reason = mine.tonight.taste > 0.5 ? tasteReason(mine, profile) : null;
    picks.push(take(mine, 'Pile vos goûts', reason || `Ce qui colle le mieux à vos avis • ${ratingLine(mine)}`));
  }

  // Un titre que vous aviez envie de voir et qui colle aux réponses du soir
  // prend la 3e place : c'est votre envie, elle passe avant le pari.
  const wanted = pool.find((item) => !used.has(item.id) && isWanted(item));
  if (wanted) picks.push(take(wanted, 'Vous en aviez envie', `Vous l’aviez mis de côté • ${ratingLine(wanted)}`));

  // Le pari : très bien noté, ni proche ni éloigné de vos habitudes.
  const bet = wanted ? null : pool
    .filter((item) => !used.has(item.id) && item.tonight.quality >= 7.2 && Math.abs(item.tonight.taste) <= 3)
    .sort((a, b) => b.tonight.quality + b.tonight.refine / 2 - (a.tonight.quality + a.tonight.refine / 2))[0]
    || pool.find((item) => !used.has(item.id));
  if (bet) picks.push(take(bet, 'Le pari', `Un peu différent de vos habitudes, mais ${ratingLine(bet)}`));

  const rest = pool
    .filter((item) => !used.has(item.id))
    .map((item) => ({
      ...item,
      pickLabel: null,
      pickReason: (item.tonight.taste > 0.5 && tasteReason(item, profile)) || ratingLine(item)
    }));
  return [...picks, ...rest];
};

// --- « Alors, ce film ? » : le titre choisi pour la soirée -------------------
const PICK_KEY = 'bebs_tonight_pick';

export const saveTonightPick = (item) => {
  try {
    localStorage.setItem(PICK_KEY, JSON.stringify({ id: item.id, titre: item.titre, at: Date.now() }));
  } catch {}
};

export const readTonightPick = () => {
  try {
    return JSON.parse(localStorage.getItem(PICK_KEY) || 'null');
  } catch {
    return null;
  }
};

export const clearTonightPick = () => {
  try {
    localStorage.removeItem(PICK_KEY);
  } catch {}
};

// Films repères de Malo : à cocher dans le Profil seulement s'ils ont été vus
// et adorés, pour que le moteur apprenne de vrais avis.
export const REFERENCE_FILMS = [
  { titre: 'Les Petits Mouchoirs', year: 2010, by: 'Guillaume Canet' },
  { titre: 'Nous finirons ensemble', year: 2019, by: 'Guillaume Canet' },
  { titre: 'Juste une illusion', year: 2025, by: 'Éric Toledano & Olivier Nakache' },
  { titre: 'Je verrai toujours vos visages', year: 2023, by: 'Jeanne Herry' },
  { titre: 'Le Sens de la fête', year: 2017, by: 'Éric Toledano & Olivier Nakache' },
  { titre: 'Hors normes', year: 2019, by: 'Éric Toledano & Olivier Nakache' },
  { titre: 'Intouchables', year: 2011, by: 'Éric Toledano & Olivier Nakache' },
  { titre: "L'Auberge espagnole", year: 2002, by: 'Cédric Klapisch' },
  { titre: 'Les Poupées russes', year: 2005, by: 'Cédric Klapisch' },
  { titre: 'Casse-tête chinois', year: 2013, by: 'Cédric Klapisch' },
  { titre: 'En corps', year: 2022, by: 'Cédric Klapisch' },
  { titre: 'Le Grand Bain', year: 2018, by: 'Gilles Lellouche' },
  { titre: 'Pupille', year: 2018, by: 'Jeanne Herry' },
  { titre: 'Le Cœur des hommes', year: 2003, by: 'Marc Esposito' },
  { titre: 'Hippocrate', year: 2014, by: 'Thomas Lilti' },
  { titre: 'Un métier sérieux', year: 2023, by: 'Thomas Lilti' },
  { titre: 'Mon roi', year: 2015, by: 'Maïwenn' },
  { titre: 'Le Prénom', year: 2012, by: 'Alexandre de La Patellière & Matthieu Delaporte' },
  { titre: 'Tout ce qui brille', year: 2010, by: 'Géraldine Nakache & Hervé Mimran' },
  { titre: 'Samba', year: 2014, by: 'Éric Toledano & Olivier Nakache' }
];
