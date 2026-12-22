import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged
} from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  onSnapshot
} from 'firebase/firestore';
import {
  Film,
  Tv,
  Sparkles,
  Heart,
  CheckCircle2,
  Search,
  Sun,
  Zap,
  X,
  Play,
  Plus,
  ThumbsUp,
  ChevronDown,
  Loader2,
  Download,
  Upload,
  MessageSquare,
  Youtube,
  Key,
  Star,
  Flame,
  Compass,
  Users,
  User,
  ArrowRight,
  Shuffle,
  SlidersHorizontal,
  Plus as PlusIcon,
  Settings,
  Menu,
  Home,
  Moon,
  Bookmark
} from 'lucide-react';
import {
  TONIGHT_MOODS,
  TONIGHT_MOOD_MAP,
  DEFAULT_MOODS,
  qualityFor,
  isFrenchTitle,
  isComedy,
  fetchAllocine,
  matchScore,
  isFlop,
  buildTasteProfile,
  whyFor,
  tasteScore,
  publicNote,
  reliableRating,
  fitsMoods,
  scoreTonight,
  pickTonight,
  saveTonightPick,
  readTonightPick,
  clearTonightPick,
  REFERENCE_FILMS,
  isFeelGood,
  isHeavyByKeywords,
  rememberShown
} from './tonight';
import { ScoreButtons, ScoreBadge, personScore, personWeight, scoreFields, scoreLabel, formatScore, tasteWeight, interestOf, isNotForUs, isWanted } from './scores.jsx';

// ============================================================================
// 1. CONFIGURATION FIREBASE & CLÉ API TMDB OFFICIELLE BEBS FAMILY
// ============================================================================
const DEFAULT_TMDB_API_KEY = '6774bdb74b5ab7f8c7106566902e9dcf';
const ALLOCINE_PARTNER = 'QUNXZWItQWxsb0Npbuk';
const allocineLookupCache = new Map();

// api.allocine.fr ne répond plus (domaine introuvable) : chaque appel échouait
// et ralentissait l'enrichissement des fiches. Les notes TMDB prennent le relais.
const ALLOCINE_API_ENABLED = false;

async function fetchAllocineRating(title, year, mediaType) {
  if (!ALLOCINE_API_ENABLED) return null;
  const cacheKey = `${mediaType}:${title}:${year}`;
  if (allocineLookupCache.has(cacheKey)) return allocineLookupCache.get(cacheKey);

  const pending = (async () => {
    try {
      const filter = mediaType === 'tv' ? 'tvseries' : 'movie';
      const searchUrl = `https://api.allocine.fr/rest/v3/search?partner=${encodeURIComponent(ALLOCINE_PARTNER)}&q=${encodeURIComponent(title)}&filter=${filter}&count=5&page=1&format=json&striptags=synopsis,synopsisshort`;
      const searchResponse = await fetch(searchUrl);
      if (!searchResponse.ok) return null;
      const searchData = await searchResponse.json();
      const feed = searchData?.feed || {};
      const results = feed[filter] || feed.movie || feed.tvseries || [];
      if (!Array.isArray(results) || results.length === 0) return null;

      const matching = results.find((result) => {
        const resultYear = Number(result.productionYear || result.year || result.release?.releaseDate?.slice(0, 4) || 0);
        return !year || !resultYear || resultYear === year;
      }) || results[0];

      const code = matching.code;
      if (!code) return null;

      const endpoint = mediaType === 'tv' ? 'tvseries' : 'movie';
      const detailUrl = `https://api.allocine.fr/rest/v3/${endpoint}?partner=${encodeURIComponent(ALLOCINE_PARTNER)}&code=${encodeURIComponent(code)}&profile=medium&format=json&striptags=synopsis,synopsisshort`;
      const detailResponse = await fetch(detailUrl);
      if (!detailResponse.ok) return null;
      const detailData = await detailResponse.json();
      const detail = detailData?.[endpoint] || detailData?.movie || detailData?.tvseries || null;
      if (!detail) return null;

      const statistics = detail.statistics || detail.movie?.statistics || detail.tvseries?.statistics || {};
      const pressValue = Number(statistics.pressRating);
      const userValue = Number(statistics.userRating);
      const userCount = Number(statistics.userRatingCount || statistics.userReviewCount || statistics.ratingCount || 0);

      return {
        allocineCode: code,
        allocinePressRating: Number.isFinite(pressValue) && pressValue > 0 ? Number(pressValue.toFixed(1)) : null,
        allocineRating: Number.isFinite(userValue) && userValue > 0 ? Number(userValue.toFixed(1)) : null,
        allocineVoteCount: userCount > 0 ? userCount : null,
        allocineSource: 'allocine',
      };
    } catch {
      return null;
    }
  })();

  allocineLookupCache.set(cacheKey, pending);
  return pending;
}

import { auth, db, appId } from './firebase.js';
import { OwnerSpaces, useOwnerDevice } from './OwnerSpaces.jsx';
import { SwipeCard } from './swipe.jsx';

// ============================================================================
// 2. CONSTANTES, BARÈME & RÉFÉRENTIELS STYLE CINÉFAMILLE
// ============================================================================
const REACTIONS = [
  { id: 'trop_bien', emoji: '🤩', label: 'Trop bien', weight: 3, badgeClass: 'bg-amber-100 text-amber-900 border-amber-300', btnClass: 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950' },
  { id: 'bien', emoji: '👍', label: 'Bien', weight: 1.5, badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300', btnClass: 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-950' },
  { id: 'neutre', emoji: '😐', label: 'Neutre', weight: 0, badgeClass: 'bg-stone-100 text-stone-700 border-stone-300', btnClass: 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-800' },
  { id: 'pas_ouf', emoji: '😕', label: 'Pas ouf', weight: -1.5, badgeClass: 'bg-orange-100 text-orange-900 border-orange-300', btnClass: 'bg-orange-50 hover:bg-orange-100 border-orange-300 text-orange-950' },
  { id: 'nul', emoji: '💩', label: 'Nul', weight: -3, badgeClass: 'bg-rose-100 text-rose-900 border-rose-300', btnClass: 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-950' }
];

const REACTION_MAP = REACTIONS.reduce((acc, r) => {
  acc[r.id] = r;
  return acc;
}, {});

// Plateformes françaises, avec l'identifiant et le logo officiel TMDB.
const STREAMING_PLATFORMS = [
  { id: 'Netflix', short: 'N', bg: 'bg-[#E50914]', text: 'text-white', tmdbId: 8, logo: '/rK1KljqmbvO9HQa1PBFLILWah72.png' },
  { id: 'Prime Video', short: 'prime', bg: 'bg-[#00A8E1]', text: 'text-white', tmdbId: 119, logo: '/gMZdpavHmxFNnLpMHwVxfqeux2g.png' },
  { id: 'Disney+', short: 'D+', bg: 'bg-[#0063E5]', text: 'text-white', tmdbId: 337, logo: '/5eZ872CghnHFLB1j8grszbrx0dx.png' },
  { id: 'Canal+', short: 'C+', bg: 'bg-[#111111]', text: 'text-white', tmdbId: 381, logo: '/gliWKhLJVdm7QwL1braBCRko5dx.png' },
  { id: 'Ciné+ OCS', short: 'OCS', bg: 'bg-[#FF6600]', text: 'text-white', tmdbId: 685, logo: '/5sfivEdalxJRF96pcTQ8bffu05s.png' },
  { id: 'Apple TV+', short: 'tv+', bg: 'bg-[#2C2C2E]', text: 'text-white', tmdbId: 350, logo: '/v9SnyvYt0U3KGgBH3Sbh3z4yODe.png' },
  { id: 'Max', label: 'HBO Max', short: 'max', bg: 'bg-[#002BE7]', text: 'text-white', tmdbId: 1899, logo: '/skypuy7SXuugIQeYg0IglmzoKaS.png' },
  { id: 'Paramount+', short: 'P+', bg: 'bg-[#0064FF]', text: 'text-white', tmdbId: 531, logo: '/pkx3klJlwW5JdtaulvDx6hDNtch.png' },
  { id: 'TF1+', short: 'TF1+', bg: 'bg-[#0033A0]', text: 'text-white', tmdbId: 1754, logo: '/j5w5U61YwOM6Adiaa5zuEVqrpP8.png' },
  { id: 'M6+', short: 'M6+', bg: 'bg-[#1B1B1B]', text: 'text-white', tmdbId: 147, logo: '/9o7nQnmlVE94XqPcMhVPGycatxU.png' },
  { id: 'France.tv', short: 'ftv', bg: 'bg-[#1D1D9B]', text: 'text-white', tmdbId: 2535, logo: '/dZtmGfUhFagm7YNk1Idol1T2t7e.png' },
  { id: 'Arte', short: 'arte', bg: 'bg-[#FA481C]', text: 'text-white', tmdbId: 234, logo: '/ieo2l4zOaljYqJNGxWY8jWryld5.png' },
  { id: 'Crunchyroll', short: 'CR', bg: 'bg-[#F47521]', text: 'text-white', tmdbId: 283, logo: '/uFL3c4Cq8M6WoLymlC5Y8bmGytV.png' },
  { id: 'ADN', short: 'ADN', bg: 'bg-[#0096FF]', text: 'text-white', tmdbId: 415, logo: '/lqW5wpRdZQrAPiHv1nZo3j8t4BW.png' },
  { id: 'MUBI', short: 'MUBI', bg: 'bg-[#001489]', text: 'text-white', tmdbId: 11, logo: '/k7iSlvgWzZuO4zU5PcBjhABMuia.png' },
  { id: 'Universal+', short: 'U+', bg: 'bg-[#1B1B1B]', text: 'text-white', tmdbId: 1889, logo: '/j3Q750FwRyIejO5MrNu25Kia57.png' },
  { id: 'Shadowz', short: 'SHZ', bg: 'bg-[#1B1B1B]', text: 'text-white', tmdbId: 513, logo: '/4Hmt479nSu8j4JIFDu6WPqsc6AT.png' },
  { id: 'Hayu', short: 'hayu', bg: 'bg-[#1B1B1B]', text: 'text-white', tmdbId: 223, logo: '/rQt1hWSiUthS3vDuIEO9NiJa3nN.png' },
  { id: 'LaCinetek', short: 'LCT', bg: 'bg-[#1B1B1B]', text: 'text-white', tmdbId: 310, logo: '/gONX9BWf5xEK9UgXDtVWouq7eSu.png' },
  { id: 'Sooner', short: 'SNR', bg: 'bg-[#6D28D9]', text: 'text-white', tmdbId: 389, logo: '/a9ZXOebUSXGUFxTi3N36sA8wSSh.png' },
  { id: 'Molotov', short: 'MLT', bg: 'bg-[#1B1B1B]', text: 'text-white', tmdbId: 1967, logo: '/g8P4BJ2Wrya0VkbGUxBoUqpXtSs.png' },
  { id: 'Pluto TV', short: 'PLT', bg: 'bg-[#1B1B1B]', text: 'text-white', tmdbId: 300, logo: '/fN4czqaMQNLeF6sSSIjGbAWzvwK.png' },
  { id: 'Rakuten TV', short: 'RKT', bg: 'bg-[#BF0000]', text: 'text-white', tmdbId: 35, logo: '/872dfVu1biZISJ8rO143CZZutPR.png' },
  { id: 'YouTube', short: 'YT', bg: 'bg-[#FF0000]', text: 'text-white', tmdbId: 192, logo: '/5Maob4o5w8oZnNeYpCDyVFD3M7X.png' }
];

const getPlatformLabel = (id) => STREAMING_PLATFORMS.find((entry) => entry.id === id)?.label || id;

// Les plateformes gratuites françaises sont toujours accessibles : incluses d'office.
const DEFAULT_MY_PLATFORMS = ['Disney+', 'Prime Video', 'Canal+', 'Netflix', 'Apple TV+', 'Ciné+ OCS', 'France.tv', 'Arte', 'TF1+', 'M6+'];
const MY_PLATFORMS_PREF_VERSION = 3;

function getInitialMyPlatforms() {
  try {
    const saved = localStorage.getItem('bebs_family_platforms');
    const version = Number(localStorage.getItem('bebs_family_platforms_version')) || 0;
    if (version < MY_PLATFORMS_PREF_VERSION) {
      localStorage.setItem('bebs_family_platforms', JSON.stringify(DEFAULT_MY_PLATFORMS));
      localStorage.setItem('bebs_family_platforms_version', String(MY_PLATFORMS_PREF_VERSION));
      return DEFAULT_MY_PLATFORMS;
    }
    const parsed = saved ? JSON.parse(saved) : DEFAULT_MY_PLATFORMS;
    return Array.isArray(parsed) ? parsed.filter((platform) => DEFAULT_MY_PLATFORMS.includes(platform)) : DEFAULT_MY_PLATFORMS;
  } catch {
    return DEFAULT_MY_PLATFORMS;
  }
}

const TMDB_GENRE_NAMES = {
  12: 'Aventure',
  14: 'Fantastique',
  16: 'Animation',
  18: 'Drame',
  27: 'Horreur',
  28: 'Action',
  35: 'Comédie',
  53: 'Thriller',
  80: 'Crime',
  99: 'Documentaire',
  10749: 'Romance',
  10751: 'Familial',
  878: 'Science-Fiction',
  10759: 'Action & Aventure',
  10765: 'Science-Fiction & Fantastique'
};

function normalizePlatformName(providerName) {
  const name = String(providerName || '').toLowerCase().trim();
  // Les marques d'abord : « Cine+ OCS Amazon Channel » est Ciné+ OCS, pas
  // Prime Video, et « HBO Max Amazon Channel » est HBO Max.
  if (name.includes('netflix')) return 'Netflix';
  if (name.includes('cine+') || name.includes('ciné+') || /\bocs\b/.test(name)) return 'Ciné+ OCS';
  if (name.includes('hbo max') || name === 'max') return 'Max';
  if (name.includes('paramount')) return 'Paramount+';
  if (name.includes('disney')) return 'Disney+';
  if (name.includes('canal')) return 'Canal+';
  if (name.includes('apple tv')) return 'Apple TV+';
  if (name.includes('tf1')) return 'TF1+';
  if (name.includes('m6')) return 'M6+';
  if (name.includes('france tv') || name.includes('france.tv') || name.includes('francetv')) return 'France.tv';
  if (name.includes('arte')) return 'Arte';
  if (name.includes('crunchyroll')) return 'Crunchyroll';
  if (name.includes('animation digital network') || name.includes('anime digital network')) return 'ADN';
  if (name.includes('mubi')) return 'MUBI';
  if (name.includes('universal+')) return 'Universal+';
  if (name.includes('shadowz')) return 'Shadowz';
  if (name.includes('hayu')) return 'Hayu';
  if (name.includes('lacinetek')) return 'LaCinetek';
  if (name.includes('sooner')) return 'Sooner';
  if (name.includes('molotov')) return 'Molotov';
  if (name.includes('pluto')) return 'Pluto TV';
  if (name.includes('rakuten')) return 'Rakuten TV';
  if (name.includes('youtube')) return 'YouTube';
  // Autres chaînes Amazon (MGM, Action Max…) : abonnement à part.
  if (name.includes('channel')) return String(providerName).replace(/\s*amazon channel\s*$/i, '').trim();
  if (name.includes('amazon') || name.includes('prime')) return 'Prime Video';
  return String(providerName).trim();
}

// Rien d'avant 1995 dans les propositions (pour nous comme pour les invités).
// Les titres déjà vus et notés restent visibles à partir de 1990.
const MINIMUM_RELEASE_YEAR = 1995;
const MINIMUM_SEEN_YEAR = 1990;
const MINIMUM_TMDB_RATING = 6;

function hasModernRelease(item) {
  const date = item?.release_date || item?.first_air_date || '';
  const year = Number(item?.annee ?? date.slice(0, 4));
  return Number.isInteger(year) && year >= (item?.statut === 'vu' ? MINIMUM_SEEN_YEAR : MINIMUM_RELEASE_YEAR);
}

function hasCommunityQuality(item) {
  const isTmdbTitle = Boolean(item?.tmdbId || item?.tmdbMediaType || item?.media_type || String(item?.id || '').startsWith('tmdb-'));
  if (!isTmdbTitle) return true;
  const rating = Number(item?.tmdbVote ?? item?.vote_average);
  return Number.isFinite(rating) && rating >= MINIMUM_TMDB_RATING;
}

function isEligibleTmdbCandidate(item) {
  // Téléréalité (10764), talk-show (10767), infos (10763) : jamais importés.
  if ((item?.genre_ids || []).some((id) => [10763, 10764, 10767].includes(id))) return false;
  const rating = Number(item?.tmdbVote ?? item?.vote_average);
  const voteCount = Number(item?.tmdbVoteCount ?? item?.vote_count);
  const isSeries = item?.type === 'Série' || item?.media_type === 'tv' || item?.tmdbMediaType === 'tv';
  // Les séries françaises ont peu d'avis sur TMDB, même excellentes
  // (Désenchantées) : peu d'avis suffisent, mais la note doit être plus haute.
  const frenchSeries = isSeries && String(item?.original_language || item?.originalLanguage || '').startsWith('fr');
  if (frenchSeries) return hasModernRelease(item) && ((rating >= 7 && voteCount >= 12) || (rating >= 7.5 && voteCount >= 8));
  // Films français : aussi peu notés sur TMDB, 30 avis suffisent.
  const frenchMovie = !isSeries && String(item?.original_language || item?.originalLanguage || '').startsWith('fr');
  if (frenchMovie) return hasModernRelease(item) && rating >= 6.3 && voteCount >= 30;
  return hasModernRelease(item) && rating >= MINIMUM_TMDB_RATING && voteCount >= (isSeries ? 40 : 80);
}

// Téléréalité, talk-shows, jeux, infos, catch : pas des films ni des séries
// à regarder ensemble. Jamais proposés, et masqués s'ils ont été importés.
function isShowTv(item) {
  return /reality|téléréalité|talk|news|jeu télévisé/i.test((item?.genres || []).join(' '));
}

function isEligibleCatalogItem(item) {
  return !(item.statut !== 'vu' && isShowTv(item)) && hasModernRelease(item) && hasCommunityQuality(item);
}

// Les titres importés de TMDB n'ont pas d'étiquettes : on les déduit des genres,
// de façon prudente, pour que « Exclure ce qui nous saoule » serve vraiment.
function getContentWarnings(item) {
  // Thème lourd dans les mots-clés TMDB (alcoolisme, deuil…) sans mot-clé
  // feel-good : « triste », même pour une comédie.
  const heavy = isHeavyByKeywords(item);
  if (item.warnings?.length) {
    return heavy && !item.warnings.includes('triste') ? [...item.warnings, 'triste'] : item.warnings;
  }
  const genres = (item.genres || []).map((genre) => genre.toLowerCase());
  const has = (...names) => names.some((name) => genres.includes(name));
  const light = has('comédie', 'comédie française', 'comédie dramatique', 'animation', 'familial', 'kids');
  const warnings = [];
  if (has('horreur', 'guerre', 'war & politics') || (has('crime') && has('thriller'))) warnings.push('violent');
  if ((has('drame', 'guerre') && !light) || heavy) warnings.push('triste');
  if (has('mystère') && has('science-fiction', 'science-fiction & fantastique')) warnings.push('complexe');
  return warnings;
}

const EXCLUSION_TAGS = [
  { id: 'lent', emoji: '🐌', label: 'Rythme lent / contemplatif' },
  { id: 'triste', emoji: '😭', label: 'Fin triste / trop lourd' },
  { id: 'violent', emoji: '🔪', label: 'Ultra-violent / gore' },
  { id: 'complexe', emoji: '🤯', label: 'Prise de tête / complexe' },
  { id: 'drame_conjugal', emoji: '💔', label: 'Drame conjugal plombant' }
];

// ============================================================================
// 3. CATALOGUE CALIBRÉ MALO & MOMO (HYDRATÉ AUTOMATIQUEMENT VIA API TMDB)
// ============================================================================
const INITIAL_CATALOG = [
  // --- DÉJÀ VUS & CALIBRÉS PAR MALO & MOMO ---
  {
    id: 'les-petits-mouchoirs',
    titre: 'Les Petits Mouchoirs',
    type: 'Film',
    annee: 2010,
    duree: '2h34',
    dureeMin: 154,
    realisateur: 'Guillaume Canet',
    casting: ['François Cluzet', 'Marion Cotillard', 'Gilles Lellouche', 'Laurent Lafitte', 'Valérie Bonneton'],
    genres: ['Comédie dramatique', 'Émotion', 'Comédie française'],
    plateformes: ['Netflix', 'Prime Video', 'Canal+'],
    ambiance: 'Soleil & Bande de potes',
    warnings: [],
    synopsis: "Chaque été, Max invite sa bande d'amis parisiens dans sa maison au Cap Ferret. Cette année, un événement bouleverse leurs vacances et fait éclater les non-dits.",
    da: { rythme: 4, emotion: 5, humour: 4, doudou: 5 },
    palette: 'from-amber-200 via-orange-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'trop_bien',
    commentaire: 'Validé à 100 % par tous les deux : solaire, bande soudée et vraie émotion.'
  },
  {
    id: 'nous-finirons-ensemble',
    titre: 'Nous finirons ensemble',
    type: 'Film',
    annee: 2019,
    duree: '2h15',
    dureeMin: 135,
    realisateur: 'Guillaume Canet',
    casting: ['François Cluzet', 'Marion Cotillard', 'Gilles Lellouche', 'Benoît Magimel', 'Laurent Lafitte'],
    genres: ['Comédie dramatique', 'Émotion', 'Comédie française'],
    plateformes: ['Netflix', 'Prime Video', 'Canal+'],
    ambiance: 'Soleil & Bande de potes',
    warnings: [],
    synopsis: "Sept ans après, la bande débarque par surprise au Cap Ferret pour fêter l'anniversaire de Max. Retrouvailles intenses, rires et émotions à fleur de peau.",
    da: { rythme: 4, emotion: 5, humour: 4, doudou: 5 },
    palette: 'from-orange-200 via-amber-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'trop_bien',
    commentaire: 'Le modèle absolu du film solaire et réconfortant à deux.'
  },
  {
    id: 'en-fanfare',
    titre: 'En fanfare',
    type: 'Film',
    annee: 2024,
    duree: '1h43',
    dureeMin: 103,
    realisateur: 'Emmanuel Courcol',
    casting: ['Benjamin Lavernhe', 'Pierre Lottin', 'Sarah Suco'],
    genres: ['Comédie dramatique', 'Émotion', 'Comédie française'],
    plateformes: ['Canal+'],
    ambiance: 'Émotion & Famille',
    warnings: [],
    synopsis: "Thibaut, chef d'orchestre célèbre, découvre qu'il a été adopté et retrouve son frère biologique Jimmy, ouvrier et tromboniste dans une fanfare du Nord.",
    da: { rythme: 4, emotion: 5, humour: 4, doudou: 5 },
    palette: 'from-yellow-200 via-amber-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'trop_bien',
    commentaire: 'Masterclass : drôle, humain, rythmé et ultra-émouvant.'
  },
  {
    id: 'juste-une-illusion',
    titre: 'Juste une illusion',
    type: 'Film',
    annee: 2026,
    duree: '1h55',
    dureeMin: 115,
    realisateur: 'Éric Toledano & Olivier Nakache',
    casting: ['Camille Cottin', 'Louis Garrel', 'Pierre Lottin'],
    genres: ['Comédie dramatique', 'Émotion', 'Comédie française'],
    plateformes: ['Canal+'],
    ambiance: 'Émotion & Famille',
    warnings: ['lent'],
    synopsis: "En 1985 en banlieue parisienne, le jeune Vincent grandit entre ses parents qui se disputent et un grand frère distant, découvrant les premiers émois.",
    da: { rythme: 3, emotion: 5, humour: 3, doudou: 4 },
    palette: 'from-rose-200 via-amber-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'bien',
    noteMomo: 'trop_bien',
    commentaire: 'Momo a adoré le côté familial et intime ; Malo a trouvé ça un peu lent.'
  },
  {
    id: 'dix-pour-cent',
    titre: 'Dix pour cent',
    type: 'Série',
    annee: 2015,
    duree: '4 saisons',
    dureeMin: 52,
    realisateur: 'Fanny Herrero',
    casting: ['Camille Cottin', 'Thibault de Montalembert', 'Grégory Montel', 'Liliane Rovère'],
    genres: ['Comédie', 'Comédie dramatique', 'Série française'],
    plateformes: ['Netflix'],
    ambiance: 'Comédie rythmée',
    warnings: [],
    synopsis: "Dans une grande agence artistique parisienne, quatre agents se démènent chaque jour pour sauver les carrières et gérer les caprices de vraies stars.",
    da: { rythme: 5, emotion: 4, humour: 5, doudou: 4 },
    palette: 'from-amber-200 via-stone-200 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'trop_bien',
    commentaire: 'Incroyable : rythme effréné, écriture ciselée et attachement immédiat.'
  },
  {
    id: 'family-business',
    titre: 'Family Business',
    type: 'Série',
    annee: 2019,
    duree: '3 saisons',
    dureeMin: 30,
    realisateur: 'Igor Gotesman',
    casting: ['Jonathan Cohen', 'Gérard Darmon', 'Julia Piaton', 'Liliane Rovère'],
    genres: ['Comédie', 'Série française'],
    plateformes: ['Netflix'],
    ambiance: 'Comédie rythmée',
    warnings: [],
    synopsis: "Apprenant que le cannabis va être légalisé, Joseph convainc sa famille de transformer leur boucherie casher parisienne en premier coffee-shop de France.",
    da: { rythme: 5, emotion: 3, humour: 5, doudou: 4 },
    palette: 'from-emerald-200 via-amber-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'bien',
    commentaire: 'Référence absolue côté comédie déjantée qui avance non-stop.'
  },
  {
    id: 'un-ptit-truc-en-plus',
    titre: "Un p'tit truc en plus",
    type: 'Film',
    annee: 2024,
    duree: '1h39',
    dureeMin: 99,
    realisateur: 'Artus',
    casting: ['Artus', 'Clovis Cornillac', 'Alice Belaïdi'],
    genres: ['Comédie', 'Émotion', 'Comédie française'],
    plateformes: ['Canal+'],
    ambiance: 'Doudou facile à suivre',
    warnings: [],
    synopsis: "Pour échapper à la police après un casse raté, un père et son fils en cavale se réfugient dans une colonie de vacances pour jeunes en situation de handicap.",
    da: { rythme: 4, emotion: 5, humour: 5, doudou: 5 },
    palette: 'from-yellow-200 via-orange-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'trop_bien',
    commentaire: 'Champion de la bonne humeur et ultra-attachant.'
  },
  {
    id: 'tellement-proches',
    titre: 'Tellement proches',
    type: 'Film',
    annee: 2009,
    duree: '1h42',
    dureeMin: 102,
    realisateur: 'Éric Toledano & Olivier Nakache',
    casting: ['Vincent Elbaz', 'Isabelle Carré', 'François-Xavier Demaison', 'Omar Sy'],
    genres: ['Comédie', 'Émotion', 'Comédie française'],
    plateformes: ['Prime Video'],
    ambiance: 'Émotion & Famille',
    warnings: [],
    synopsis: "Alain pensait avoir épousé Nathalie, mais il a aussi épousé toute sa belle-famille envahissante, névrosée mais terriblement attachante.",
    da: { rythme: 4, emotion: 4, humour: 4, doudou: 4 },
    palette: 'from-orange-200 via-stone-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'bien',
    commentaire: 'La patte Toledano & Nakache sur la famille.'
  },
  {
    id: 'le-sens-de-la-fete',
    titre: 'Le Sens de la fête',
    type: 'Film',
    annee: 2017,
    duree: '1h57',
    dureeMin: 117,
    realisateur: 'Éric Toledano & Olivier Nakache',
    casting: ['Jean-Pierre Bacri', 'Gilles Lellouche', 'Jean-Paul Rouve', 'Eye Haïdara'],
    genres: ['Comédie', 'Comédie française'],
    plateformes: ['Netflix', 'Prime Video'],
    ambiance: 'Comédie rythmée',
    warnings: [],
    synopsis: "Max, traiteur expérimenté, organise un mariage somptueux dans un château du XVIIe siècle alors que son équipe accumule les bourdes.",
    da: { rythme: 5, emotion: 2, humour: 5, doudou: 4 },
    palette: 'from-amber-200 via-yellow-100 to-stone-100',
    statut: 'vu',
    noteMalo: 'trop_bien',
    noteMomo: 'neutre',
    commentaire: 'Malo a adoré, Momo un peu moins (trop axé sur la mécanique de gags).'
  },
  {
    id: 'mascarade',
    titre: 'Mascarade',
    type: 'Film',
    annee: 2022,
    duree: '2h22',
    dureeMin: 142,
    realisateur: 'Nicolas Bedos',
    casting: ['Pierre Niney', 'Isabelle Adjani', 'François Cluzet', 'Marine Vacth'],
    genres: ['Drame', 'Thriller'],
    plateformes: ['Netflix', 'Canal+'],
    ambiance: 'Suspense & Évasion',
    warnings: ['lent', 'drame_conjugal'],
    synopsis: "Sur la Côte d'Azur, un jeune gigolo et une arnaqueuse montent un plan machiavélique autour d'une ancienne gloire du cinéma.",
    da: { rythme: 1, emotion: 1, humour: 1, doudou: 1 },
    palette: 'from-rose-200 via-stone-200 to-stone-100',
    statut: 'vu',
    noteMalo: 'nul',
    noteMomo: 'nul',
    commentaire: 'Flop total : trop lent, pas assez d’action, sensation de vidéo YouTube.'
  },

  // --- PÉPITES "À VOIR" CALIBRÉES MALO & MOMO ---
  {
    id: 'les-crevettes-pailletees',
    titre: 'Les Crevettes pailletées',
    type: 'Film',
    annee: 2019,
    duree: '1h40',
    dureeMin: 100,
    realisateur: 'Cédric Le Gallo & Maxime Govare',
    casting: ['Nicolas Gob', 'Alban Lenoir', 'Michaël Abiteboul', 'David Baiot'],
    genres: ['Comédie', 'Émotion', 'Comédie française'],
    plateformes: ['Prime Video', 'Disney+', 'Sooner'],
    ambiance: 'Soleil & Bande de potes',
    warnings: [],
    synopsis: "Matthias, vice-champion du monde de natation, doit entraîner une équipe amateur de water-polo gay jusqu'aux Gay Games en Croatie. Road-trip solaire, fous rires et reconstruction père-fille.",
    da: { rythme: 4, emotion: 5, humour: 5, doudou: 5 },
    palette: 'from-amber-200 via-sky-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'ce-qui-nous-lie',
    titre: 'Ce qui nous lie',
    type: 'Film',
    annee: 2017,
    duree: '1h53',
    dureeMin: 113,
    realisateur: 'Cédric Klapisch',
    casting: ['Pio Marmaï', 'Ana Girardot', 'François Civil'],
    genres: ['Comédie dramatique', 'Émotion', 'Comédie française'],
    plateformes: ['Netflix', 'Prime Video'],
    ambiance: 'Émotion & Famille',
    warnings: [],
    synopsis: "Jean revient en Bourgogne au chevet de son père et retrouve sa sœur Juliette et son frère Jérémie. Au fil des vendanges et des saisons, ils réapprennent à s'aimer.",
    da: { rythme: 4, emotion: 5, humour: 4, doudou: 5 },
    palette: 'from-amber-200 via-rose-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'mon-inconnue',
    titre: 'Mon inconnue',
    type: 'Film',
    annee: 2019,
    duree: '1h57',
    dureeMin: 117,
    realisateur: 'Hugo Gélin',
    casting: ['François Civil', 'Joséphine Japy', 'Benjamin Lavernhe'],
    genres: ['Comédie', 'Romance', 'Émotion', 'Comédie française'],
    plateformes: ['Netflix', 'Prime Video'],
    ambiance: 'Émotion & Famille',
    warnings: [],
    synopsis: "Raphaël se réveille dans un monde parallèle où il n'a jamais rencontré Olivia, la femme de sa vie, devenue une pianiste célèbre. Il va devoir la reconquérir.",
    da: { rythme: 4, emotion: 5, humour: 4, doudou: 5 },
    palette: 'from-orange-200 via-amber-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'tout-va-bien',
    titre: 'Tout va bien',
    type: 'Série',
    annee: 2023,
    duree: '1 saison',
    dureeMin: 48,
    realisateur: 'Camille de Castelnau',
    casting: ['Virginie Efira', 'Sara Giraudeau', 'Nicole Garcia', 'Bernard Le Coq'],
    genres: ['Comédie dramatique', 'Émotion', 'Série française'],
    plateformes: ['Disney+'],
    ambiance: 'Émotion & Famille',
    warnings: [],
    synopsis: "Écrite par une scénariste de Dix pour cent : une famille parisienne attachante et névrosée fait front face à la maladie grave d'un enfant et à ses propres crises.",
    da: { rythme: 4, emotion: 5, humour: 4, doudou: 4 },
    palette: 'from-orange-200 via-stone-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'drole',
    titre: 'Drôle',
    type: 'Série',
    annee: 2022,
    duree: '1 saison',
    dureeMin: 45,
    realisateur: 'Fanny Herrero',
    casting: ['Younès Boucif', 'Elsa Guedj', 'Mariama Gueye', 'Jean Siuen'],
    genres: ['Comédie dramatique', 'Comédie', 'Série française'],
    plateformes: ['Netflix'],
    ambiance: 'Soleil & Bande de potes',
    warnings: [],
    synopsis: "Par la créatrice de Dix pour cent : le quotidien bouillonnant de quatre jeunes humoristes liés par une amitié indéfectible qui galèrent pour percer à Paris.",
    da: { rythme: 5, emotion: 4, humour: 4, doudou: 5 },
    palette: 'from-amber-200 via-orange-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'en-place',
    titre: 'En Place',
    type: 'Série',
    annee: 2023,
    duree: '2 saisons',
    dureeMin: 32,
    realisateur: 'Jean-Pascal Zadi & François Uzan',
    casting: ['Jean-Pascal Zadi', 'Éric Judor', 'Fadily Camara', 'Marina Foïs'],
    genres: ['Comédie', 'Série française'],
    plateformes: ['Netflix'],
    ambiance: 'Comédie rythmée',
    warnings: [],
    synopsis: "Stéphane Blé, éducateur de banlieue idéaliste, se retrouve propulsé par accident au second tour de l'élection présidentielle avec une équipe de campagne improvisée.",
    da: { rythme: 5, emotion: 3, humour: 5, doudou: 4 },
    palette: 'from-sky-200 via-amber-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'la-fine-fleur',
    titre: 'La Fine Fleur',
    type: 'Film',
    annee: 2020,
    duree: '1h35',
    dureeMin: 95,
    realisateur: 'Pierre Pinaud',
    casting: ['Catherine Frot', 'Melan Omerta', 'Fatsah Bouyahmed', 'Olivia Côte'],
    genres: ['Comédie', 'Émotion', 'Comédie française'],
    plateformes: ['Netflix'],
    ambiance: 'Doudou facile à suivre',
    warnings: [],
    synopsis: "Ève, célèbre créatrice de roses au bord de la faillite, engage trois employés en insertion qui n'y connaissent rien pour sauver son entreprise.",
    da: { rythme: 4, emotion: 4, humour: 4, doudou: 5 },
    palette: 'from-rose-200 via-emerald-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'intouchables',
    titre: 'Intouchables',
    type: 'Film',
    annee: 2011,
    duree: '1h52',
    dureeMin: 112,
    realisateur: 'Éric Toledano & Olivier Nakache',
    casting: ['François Cluzet', 'Omar Sy', 'Audrey Fleurot'],
    genres: ['Comédie dramatique', 'Émotion', 'Comédie française'],
    plateformes: ['Netflix', 'Prime Video'],
    ambiance: 'Doudou facile à suivre',
    warnings: [],
    synopsis: "À la suite d'un accident de parapente, Philippe, riche aristocrate tétraplégique, engage Driss, un jeune de banlieue qui sort de prison, comme aide à domicile.",
    da: { rythme: 5, emotion: 5, humour: 5, doudou: 5 },
    palette: 'from-amber-200 via-orange-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'ted-lasso',
    titre: 'Ted Lasso',
    type: 'Série',
    annee: 2020,
    duree: '3 saisons',
    dureeMin: 35,
    realisateur: 'Jason Sudeikis & Bill Lawrence',
    casting: ['Jason Sudeikis', 'Hannah Waddingham', 'Brett Goldstein'],
    genres: ['Comédie', 'Émotion', 'Série US/UK'],
    plateformes: ['Apple TV+', 'Canal+'],
    ambiance: 'Doudou facile à suivre',
    warnings: [],
    synopsis: "Un coach de football américain d'un optimisme contagieux est recruté pour entraîner un club de Premier League anglaise sans rien connaître au foot.",
    da: { rythme: 4, emotion: 5, humour: 5, doudou: 5 },
    palette: 'from-sky-200 via-emerald-100 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'severance',
    titre: 'Severance',
    type: 'Série',
    annee: 2022,
    duree: '2 saisons',
    dureeMin: 50,
    realisateur: 'Dan Erickson & Ben Stiller',
    casting: ['Adam Scott', 'Britt Lower', 'Zach Cherry', 'John Turturro'],
    genres: ['Science-Fiction', 'Thriller'],
    plateformes: ['Apple TV+', 'Canal+'],
    ambiance: 'Suspense & Évasion',
    warnings: ['complexe'],
    synopsis: "Les employés d'une mystérieuse entreprise subissent une opération séparant chirurgicalement leurs souvenirs professionnels de leur vie personnelle.",
    da: { rythme: 4, emotion: 4, humour: 3, doudou: 2 },
    palette: 'from-sky-200 via-stone-200 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  },
  {
    id: 'the-bear',
    titre: 'The Bear',
    type: 'Série',
    annee: 2022,
    duree: '3 saisons',
    dureeMin: 32,
    realisateur: 'Christopher Storer',
    casting: ['Jeremy Allen White', 'Ayo Edebiri', 'Ebon Moss-Bachrach'],
    genres: ['Comédie dramatique', 'Émotion'],
    plateformes: ['Disney+'],
    ambiance: 'Émotion & Famille',
    warnings: [],
    synopsis: "Un jeune chef étoilé revient à Chicago reprendre la sandwicherie familiale après le décès de son frère. Rythme électrique et liens humains bouleversants.",
    da: { rythme: 5, emotion: 5, humour: 3, doudou: 3 },
    palette: 'from-amber-200 via-stone-200 to-stone-100',
    statut: 'pas_vu',
    noteMalo: null,
    noteMomo: null,
    commentaire: ''
  }
];

// Anciennes fiches : tout titre en français recevait l'étiquette « Comédie
// française », même un drame (Mommy) ou un polar (Léon). On la remplace par
// « Cinéma français » quand le film n'est pas une comédie.
function fixFrenchGenre(item) {
  const genres = item?.genres;
  if (!Array.isArray(genres) || !genres.includes('Comédie française')) return item;
  // Comédie + Drame sans mot-clé feel-good (Des jours meilleurs) : pas une
  // « Comédie française qui fait du bien ».
  const sadComedy = Array.isArray(item.keywords) && genres.includes('Drame') && !isFeelGood(item);
  if (!sadComedy && genres.some((genre) => genre !== 'Comédie française' && /comédie/i.test(genre))) return item;
  return { ...item, genres: genres.map((genre) => (genre === 'Comédie française' ? 'Cinéma français' : genre)) };
}

function mergeWithInitialCatalog(items) {
  const savedItems = (Array.isArray(items) ? items : []).map(fixFrenchGenre);
  const savedIds = new Set(savedItems.map((item) => item.id));
  return [
    ...savedItems,
    ...INITIAL_CATALOG.filter((item) => !savedIds.has(item.id))
  ];
}

const SUPERHERO_TITLE = /marvel|avengers|spider-?man|iron man|captain america|captain marvel|thor|x-men|hulk|ant-man|doctor strange|black panther|gardiens de la galaxie|guardians|deadpool|wolverine|batman|superman|justice league|wonder woman|aquaman|shazam|venom|eternals|black widow|shang-chi|les 4 fantastiques|fantastic four|thunderbolts/i;

function mergeCatalogReviewState(existingItem, incomingItem) {
  return {
    ...incomingItem,
    statut: existingItem?.statut ?? incomingItem?.statut ?? 'pas_vu',
    noteMalo: existingItem?.noteMalo ?? incomingItem?.noteMalo ?? null,
    noteMomo: existingItem?.noteMomo ?? incomingItem?.noteMomo ?? null,
    scoreMalo: existingItem?.scoreMalo ?? incomingItem?.scoreMalo ?? null,
    scoreMomo: existingItem?.scoreMomo ?? incomingItem?.scoreMomo ?? null,
    ...(existingItem?.allocine !== undefined ? { allocine: existingItem.allocine } : {}),
    commentaire: existingItem?.commentaire ?? incomingItem?.commentaire ?? '',
    notSeenMaloAt: existingItem?.notSeenMaloAt ?? incomingItem?.notSeenMaloAt ?? null,
    notSeenMomoAt: existingItem?.notSeenMomoAt ?? incomingItem?.notSeenMomoAt ?? null,
    envieMalo: existingItem?.envieMalo ?? incomingItem?.envieMalo ?? null,
    envieMomo: existingItem?.envieMomo ?? incomingItem?.envieMomo ?? null
  };
}

function saveCatalogBackup(items) {
  try {
    localStorage.setItem('bebs_family_catalog_backup', JSON.stringify(items));
  } catch {}
}

// ============================================================================
// 4. MOTEUR D'ANALYSE ADN EN TEMPS RÉEL (CALIBRÉ MALO & MOMO)
// ============================================================================
export async function fetchTmdbItem(key, tmdbId, mediaType, { skipQuality = false } = {}) {
    if (!key) return null;
    try {
      const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${encodeURIComponent(
        key
      )}&language=fr-FR&append_to_response=credits,videos,watch/providers,keywords`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const d = await res.json();

      const titre = mediaType === 'movie' ? d.title : d.name;
      const dateStr = mediaType === 'movie' ? d.release_date : d.first_air_date;
      const annee = dateStr ? parseInt(dateStr.slice(0, 4), 10) : null;
      const tmdbVote = d.vote_average ? Number(d.vote_average.toFixed(1)) : 0;
      const tmdbVoteCount = Number(d.vote_count) || 0;
      const frenchSeries = mediaType === 'tv' && String(d.original_language || '').startsWith('fr');
      const minimumVotes = frenchSeries ? (tmdbVote >= 7.5 ? 8 : 12) : mediaType === 'tv' ? 40 : 80;
      if (
        !skipQuality && (
        !Number.isInteger(annee) ||
        annee < MINIMUM_RELEASE_YEAR ||
        tmdbVote < (frenchSeries ? 7 : MINIMUM_TMDB_RATING) ||
        tmdbVoteCount < minimumVotes
      )) return null;

      let duree = '1h45';
      let dureeMin = 105;
      if (mediaType === 'movie' && d.runtime) {
        dureeMin = d.runtime;
        const h = Math.floor(d.runtime / 60);
        const m = d.runtime % 60;
        duree = `${h}h${m < 10 ? '0' : ''}${m}`;
      } else if (mediaType === 'tv') {
        const seasons = d.number_of_seasons || 1;
        duree = `${seasons} saison${seasons > 1 ? 's' : ''}`;
        dureeMin = 45;
      }

      const genres = (d.genres || []).map((g) => g.name).slice(0, 3);
      // Mots-clés TMDB (films : keywords.keywords, séries : keywords.results).
      const keywords = (d.keywords?.keywords || d.keywords?.results || []).map((k) => k.name);
      if (d.original_language === 'fr') {
        // Comédie + Drame : « Comédie française » seulement si TMDB la dit
        // feel-good (Le Grand Bain oui, Des jours meilleurs non).
        const comedy = (d.genres || []).some((g) => g.id === 35);
        const drama = (d.genres || []).some((g) => g.id === 18);
        const feelGoodComedy = comedy && (!drama || isFeelGood({ keywords }));
        const tag = feelGoodComedy ? 'Comédie française' : 'Cinéma français';
        if (!genres.includes(tag)) genres.push(tag);
      }

      const directorObj = (d.credits?.crew || []).find((c) => c.job === 'Director');
      const realisateur =
        directorObj?.name || (d.created_by && d.created_by[0]?.name) || 'Réalisation internationale';

      const casting = (d.credits?.cast || []).slice(0, 5).map((c) => c.name);

      const videos = d.videos?.results || [];
      const trailer =
        videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer') ||
        videos.find((v) => v.site === 'YouTube');
      const trailerYoutubeKey = trailer ? trailer.key : null;

      let providersByRegion = d['watch/providers']?.results;
      if (!providersByRegion?.FR) {
        const providersResponse = await fetch(
          `https://api.themoviedb.org/3/${mediaType}/${tmdbId}/watch/providers?api_key=${encodeURIComponent(key)}`
        );
        if (providersResponse.ok) {
          const providersData = await providersResponse.json();
          providersByRegion = providersData.results;
        } else {
          console.error(`TMDB provider lookup failed (${providersResponse.status}) for ${mediaType}/${tmdbId}`);
        }
      }
      const franceAvailability = providersByRegion?.FR;
      const toProviders = (providers = []) =>
        providers.map((provider) => ({
          id: provider.provider_id,
          name: provider.provider_name,
          logo: provider.logo_path || null
        }));
      const availability = {
        verified: Boolean(franceAvailability),
        checkedAt: franceAvailability ? new Date().toISOString() : null,
        included: toProviders(franceAvailability?.flatrate),
        free: toProviders(franceAvailability?.free),
        ads: toProviders(franceAvailability?.ads),
        rent: toProviders(franceAvailability?.rent),
        buy: toProviders(franceAvailability?.buy),
        link: franceAvailability?.link || null
      };
      const allProviders = [
        ...availability.included,
        ...availability.free,
        ...availability.ads,
        ...availability.rent,
        ...availability.buy
      ];
      const mappedPlatforms = [...new Set(allProviders.map((provider) => normalizePlatformName(provider.name)))];

      const gJoined = genres.join(' ').toLowerCase();
      let ambiance = 'Comédie rythmée';
      let da = { rythme: 4, emotion: 3, humour: 3, doudou: 3 };
      const warnings = [];

      if (gJoined.includes('comédie') && gJoined.includes('drame')) {
        ambiance = 'Émotion & Famille';
        da = { rythme: 4, emotion: 5, humour: 4, doudou: 4 };
      } else if (gJoined.includes('comédie')) {
        ambiance = 'Soleil & Bande de potes';
        da = { rythme: 4, emotion: 3, humour: 5, doudou: 4 };
      } else if (gJoined.includes('thriller') || gJoined.includes('crime') || gJoined.includes('horreur')) {
        ambiance = 'Suspense & Évasion';
        da = { rythme: 5, emotion: 2, humour: 1, doudou: 1 };
        if (gJoined.includes('horreur')) warnings.push('violent');
      } else if (gJoined.includes('science-fiction') || gJoined.includes('aventure')) {
        ambiance = 'Suspense & Évasion';
        da = { rythme: 4, emotion: 4, humour: 2, doudou: 2 };
      } else if (gJoined.includes('drame') || gJoined.includes('romance')) {
        ambiance = 'Émotion & Famille';
        da = { rythme: 3, emotion: 5, humour: 2, doudou: 4 };
      } else if (gJoined.includes('animation') || gJoined.includes('familial')) {
        ambiance = 'Doudou facile à suivre';
        da = { rythme: 4, emotion: 4, humour: 4, doudou: 5 };
      }

      const allocine = await fetchAllocineRating(titre, annee, mediaType);

      return {
        tmdbId: d.id,
        tmdbMediaType: mediaType,
        titre,
        type: mediaType === 'movie' ? 'Film' : 'Série',
        annee,
        duree,
        dureeMin,
        realisateur,
        casting,
        genres: genres.length > 0 ? genres : ['Cinéma'],
        plateformes: mappedPlatforms,
        disponibilite: availability,
        ambiance,
        warnings,
        synopsis: d.overview || 'Synopsis français disponible sur TMDB.',
        posterUrl: d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : null,
        backdropUrl: d.backdrop_path ? `https://image.tmdb.org/t/p/w1280${d.backdrop_path}` : null,
        tmdbVote,
        tmdbVoteCount,
        originalLanguage: d.original_language || null,
        keywords,
        tmdbSeasons: (d.seasons || []).filter((season) => season.season_number > 0),
        ...(allocine || {}),
        trailerYoutubeKey,
        da
      };
    } catch (err) {
      console.error('TMDB detail error:', err);
      return null;
    }
  }

function computeDynamicEngine(catalog) {
  // Vus et notés, mais aussi les envies sur les titres pas vus (plus léger).
  const watched = catalog.filter((item) => tasteWeight(item, 'malo') !== null || tasteWeight(item, 'momo') !== null);

  const genreStats = {};
  const ambianceStats = {};
  let maloRythmePref = 0;
  let momoEmotionPref = 0;
  let momoDoudouPref = 0;
  let countWeight = 0;

  watched.forEach((item) => {
    const wMalo = tasteWeight(item, 'malo');
    const wMomo = tasteWeight(item, 'momo');

    const validWeights = [wMalo, wMomo].filter((v) => v !== null);
    if (validWeights.length === 0) return;

    const avgWeight = validWeights.reduce((a, b) => a + b, 0) / validWeights.length;

    if (item.da) {
      if (wMalo !== null) maloRythmePref += (item.da.rythme - 2.5) * wMalo;
      if (wMomo !== null) {
        momoEmotionPref += (item.da.emotion - 2.5) * wMomo;
        momoDoudouPref += (item.da.doudou - 2.5) * wMomo;
      }
      countWeight += 1;
    }

    (item.genres || []).forEach((g) => {
      if (!genreStats[g]) {
        genreStats[g] = { genre: g, maloSum: 0, momoSum: 0, totalSum: 0, count: 0 };
      }
      genreStats[g].maloSum += wMalo !== null ? wMalo : avgWeight;
      genreStats[g].momoSum += wMomo !== null ? wMomo : avgWeight;
      genreStats[g].totalSum += avgWeight;
      genreStats[g].count += 1;
    });

    if (item.ambiance) {
      if (!ambianceStats[item.ambiance]) {
        ambianceStats[item.ambiance] = { sum: 0, count: 0 };
      }
      ambianceStats[item.ambiance].sum += avgWeight;
      ambianceStats[item.ambiance].count += 1;
    }
  });

  const rankedGenres = Object.values(genreStats)
    .map((g) => ({
      ...g,
      avgScore: g.totalSum / g.count,
      maloAvg: g.maloSum / g.count,
      momoAvg: g.momoSum / g.count
    }))
    .sort((a, b) => b.avgScore - a.avgScore);

  const topGenres = rankedGenres.filter((g) => g.avgScore > 0.4).slice(0, 5);
  const avoidGenres = rankedGenres.filter((g) => g.avgScore < -0.3).sort((a, b) => a.avgScore - b.avgScore).slice(0, 3);

  const computeItemMatch = (item) => {
    const genres = item.genres || [];
    if (genres.length === 0 || watched.length === 0) {
      return { matchTotal: 84, matchMalo: 84, matchMomo: 84 };
    }

    let maloSignal = 0;
    let momoSignal = 0;
    let matchedCount = 0;

    genres.forEach((g) => {
      if (genreStats[g]) {
        maloSignal += genreStats[g].maloSum / genreStats[g].count;
        momoSignal += genreStats[g].momoSum / genreStats[g].count;
        matchedCount += 1;
      }
    });

    if (item.ambiance && ambianceStats[item.ambiance]) {
      const ambAvg = ambianceStats[item.ambiance].sum / ambianceStats[item.ambiance].count;
      maloSignal += ambAvg * 0.45;
      momoSignal += ambAvg * 0.45;
    }

    if (item.da && countWeight > 0) {
      if (maloRythmePref > 0) maloSignal += (item.da.rythme - 3) * 0.4;
      if (momoEmotionPref > 0) momoSignal += (item.da.emotion - 3) * 0.5;
      if (momoDoudouPref > 0) momoSignal += (item.da.doudou - 3) * 0.3;

      if (item.da.humour >= 4 && item.da.emotion <= 2) {
        momoSignal -= 0.45;
      }
      if (item.da.rythme <= 2) {
        maloSignal -= 0.8;
        momoSignal -= 0.5;
      }
    }

    const normMalo = matchedCount > 0 ? maloSignal / (matchedCount + 0.5) : 0.65;
    const normMomo = matchedCount > 0 ? momoSignal / (matchedCount + 0.5) : 0.65;
    const toPct = (val) => Math.round(Math.min(99, Math.max(25, 69 + val * 10.5)));

    const matchMalo = toPct(normMalo);
    const matchMomo = toPct(normMomo);
    const matchTotal = Math.round((matchMalo + matchMomo) / 2);

    return { matchTotal, matchMalo, matchMomo };
  };

  return {
    watchedCount: watched.length,
    topGenres,
    avoidGenres,
    rankedGenres,
    computeItemMatch
  };
}

// ============================================================================
// 5. COMPOSANTS UI STYLE CINÉFAMILLE (CRÈME #FAF6F0 + TERRACOTTA #C85A32)
// ============================================================================
function PlatformPill({ name }) {
  const found = STREAMING_PLATFORMS.find((p) => p.id.toLowerCase() === name.toLowerCase());
  if (found) {
    return (
      <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold tracking-tight shadow-2xs ${found.bg} ${found.text}`}>
        {found.id}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-[#E8DFD3] bg-[#F5EFE6] px-2 py-0.5 text-[10px] font-bold text-[#5C544B]">
      {name}
    </span>
  );
}

// Où voir un résultat de recherche, en une étiquette.
function searchWhereLabel(item, myPlatforms) {
  const a = item?.disponibilite || {};
  const names = (list) => [...new Set((list || []).map((p) => normalizePlatformName(p.name)))];
  const noCost = names([...(a.included || []), ...(a.free || []), ...(a.ads || [])]);
  const mine = noCost.filter((name) => myPlatforms.includes(name));
  if (mine.length) return { tone: 'ok', text: `Sur ${mine.slice(0, 2).join(', ')}` };
  if (noCost.length) return { tone: 'warn', text: `Sur ${noCost.slice(0, 2).join(', ')} (pas chez vous)` };
  if ((a.rent || []).length || (a.buy || []).length) return { tone: 'muted', text: 'Location ou achat uniquement' };
  return { tone: 'muted', text: 'Pas dispo en streaming en France' };
}

// Plateformes où le titre se regarde sans payer en plus (abonnement, gratuit,
// pub). Les filtres et compteurs n'utilisent que celles-ci : un film seulement
// en location sur Apple TV ne compte pas comme « dispo sur Apple TV+ ».
function getStreamingProviders(item) {
  const availability = item?.disponibilite;
  return ['included', 'free', 'ads'].flatMap((category) => availability?.[category] || []);
}

function getAvailabilityProviders(item) {
  const availability = item?.disponibilite;
  return ['included', 'free', 'ads', 'rent', 'buy'].flatMap((category) => availability?.[category] || []);
}

function ProviderMark({ provider, compact = false, offerLabel, showOffer = true, showName = true }) {
  const platformName = normalizePlatformName(provider.name);
  const platform = STREAMING_PLATFORMS.find((entry) => entry.id.toLowerCase() === platformName.toLowerCase());
  const displayName = platform?.label || platformName;
  const logoUrl = platform?.logo
    ? `https://image.tmdb.org/t/p/w92${platform.logo}`
    : provider.logo
    ? provider.logo.startsWith('http')
      ? provider.logo
      : `https://image.tmdb.org/t/p/w92${provider.logo}`
    : null;

  return (
    <span
      className={`cinema-provider ${compact ? 'cinema-provider--compact' : ''}`}
      title={showOffer && offerLabel ? `${displayName} · ${offerLabel}` : displayName}
      aria-label={showOffer && offerLabel ? `${displayName}, ${offerLabel}` : displayName}
      role={showName ? undefined : 'img'}
    >
      {logoUrl ? (
        <img src={logoUrl} alt="" loading="lazy" className="cinema-provider__logo" />
      ) : (
        <span className={`cinema-provider__fallback ${platform?.bg || 'bg-zinc-700'} ${platform?.text || 'text-white'}`}>
          {platform?.short || platformName.slice(0, 3)}
        </span>
      )}
      {showName && <span className="cinema-provider__name">{displayName}</span>}
      {showOffer && offerLabel && <span className="cinema-provider__offer">{offerLabel}</span>}
    </span>
  );
}

function AvailabilitySummary({ item, compact = false, logoOnly = false }) {
  const availability = item?.disponibilite;
  if (!availability?.verified) {
    return <span className="text-[10px] font-semibold text-white/45">Offres à vérifier</span>;
  }

  const offerGroups = [
    { key: 'included', label: 'Inclus', providers: availability.included || [] },
    { key: 'free', label: 'Gratuit', providers: availability.free || [] },
    { key: 'ads', label: 'Avec pub', providers: availability.ads || [] }
  ];
  const uniqueProviders = new Map();
  offerGroups.forEach((group) => {
    group.providers.forEach((provider) => {
      const key = normalizePlatformName(provider.name).toLowerCase();
      const existing = uniqueProviders.get(key);
      const priority = { included: 0, free: 1, ads: 2 };
      if (!existing || priority[group.key] < priority[existing.offerType]) {
        uniqueProviders.set(key, { provider, offerLabel: group.label, offerType: group.key });
      }
    });
  });

  if (uniqueProviders.size === 0) {
    return <span className="text-[10px] font-semibold text-white/45">Aucune offre sans achat à l’unité</span>;
  }

  return (
    <div className={`cinema-provider-list ${compact ? 'cinema-provider-list--compact' : ''} ${logoOnly ? 'cinema-provider-list--logos' : ''}`}>
      {[...uniqueProviders.entries()].map(([key, offer]) => (
        <ProviderMark
          key={key}
          provider={offer.provider}
          compact={compact}
          offerLabel={offer.offerLabel}
          showName={!logoOnly}
          showOffer={!logoOnly}
        />
      ))}
    </div>
  );
}

// Lien direct vers le titre sur la plateforme (sa recherche), sinon la page
// « où regarder » de TMDB qui renvoie vers chaque service.
function getWatchUrl(platformName, item) {
  const q = encodeURIComponent(item?.titre || '');
  const searchUrls = {
    netflix: `https://www.netflix.com/search?q=${q}`,
    'prime video': `https://www.primevideo.com/search?phrase=${q}`,
    'disney+': `https://www.disneyplus.com/search?q=${q}`,
    'apple tv+': `https://tv.apple.com/fr/search?term=${q}`,
    'france.tv': `https://www.france.tv/recherche/?q=${q}`,
    arte: `https://www.arte.tv/fr/search/?q=${q}`,
    'tf1+': `https://www.tf1.fr/recherche?q=${q}`,
    'm6+': `https://www.m6.fr/recherche?q=${q}`
  };
  const direct = searchUrls[platformName.toLowerCase()];
  if (direct) return direct;
  const mediaType = item?.tmdbMediaType || (item?.type === 'Série' ? 'tv' : 'movie');
  if (item?.tmdbId) return `https://www.themoviedb.org/${mediaType}/${item.tmdbId}/watch?locale=FR`;
  return `https://www.google.com/search?q=${q}+regarder+${encodeURIComponent(platformName)}`;
}

function WatchOfferList({ item }) {
  const availability = item?.disponibilite;
  if (!availability?.verified) {
    return <p className="cinema-watch-empty">Offre de visionnage à vérifier</p>;
  }

  const groups = [
    { key: 'included', label: 'Abonnement', detail: 'Inclus avec votre abonnement', providers: availability.included || [] },
    { key: 'free', label: 'Gratuit', detail: 'Disponible gratuitement', providers: availability.free || [] },
    { key: 'ads', label: 'Avec publicité', detail: 'Disponible gratuitement avec pub', providers: availability.ads || [] },
    { key: 'rent', label: 'Location', detail: 'Disponible à la location', providers: availability.rent || [] },
    { key: 'buy', label: 'Achat', detail: 'Disponible à l’achat', providers: availability.buy || [] }
  ].filter((group) => group.providers.length > 0);

  if (groups.length === 0) {
    return <p className="cinema-watch-empty">Aucune offre vérifiée en France</p>;
  }

  const rows = new Map();
  groups.forEach((group) => {
    group.providers.forEach((provider) => {
      const name = normalizePlatformName(provider.name);
      const key = name.toLowerCase();
      if (!rows.has(key)) rows.set(key, { provider, name, label: group.label, detail: group.detail });
    });
  });

  return (
    <div className="cinema-watch-list">
      {[...rows.values()].map((row) => (
        <a
          key={row.name}
          href={getWatchUrl(row.name, item)}
          target="_blank"
          rel="noopener noreferrer"
          className="cinema-watch-row cinema-watch-row--link"
          aria-label={`Regarder ${item.titre} sur ${row.name}`}
        >
          <ProviderMark provider={row.provider} />
          <div className="cinema-watch-row__text">
            <span>{row.detail}</span>
            <small>{row.label}</small>
          </div>
          <span className="cinema-watch-row__status">Regarder ›</span>
        </a>
      ))}
    </div>
  );
}

function hasNoCostOffer(item) {
  const availability = item.disponibilite;
  return Boolean(
    availability?.verified &&
      ((availability.included || []).length > 0 ||
        (availability.free || []).length > 0 ||
        (availability.ads || []).length > 0)
  );
}

function ReactionBadge({ reactionId, prefix }) {
  if (!reactionId || !REACTION_MAP[reactionId]) return null;
  const r = REACTION_MAP[reactionId];
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${r.badgeClass}`}>
      {prefix && <span className="opacity-75">{prefix} :</span>}
      <span>{r.emoji}</span>
      <span>{r.label}</span>
    </span>
  );
}

function DaGauge({ label, value, barColor = 'bg-[#C85A32]' }) {
  const safeVal = Math.min(5, Math.max(1, value || 3));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[#2B2620]">{label}</span>
        <span className="font-extrabold text-[#C85A32]">{safeVal}/5</span>
      </div>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((step) => (
          <div
            key={step}
            className={`h-2 flex-1 rounded-full transition-all ${
              step <= safeVal ? barColor : 'bg-[#EFE8DD]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

function CardPosterVisual({ item, heightClass = 'h-48' }) {
  if (item.backdropUrl || item.posterUrl) {
    return (
      <div className={`relative aspect-video w-full overflow-hidden bg-[#181818] ${heightClass}`}>
        <img
          src={item.backdropUrl || item.posterUrl}
          alt={item.titre}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/10" />
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#2B2620] shadow-2xs">
            {item.type === 'Film' ? <Film className="h-3 w-3 text-[#C85A32]" /> : <Tv className="h-3 w-3 text-[#3D6B52]" />}
            {item.type}
          </span>
        </div>
        <div className="absolute right-3 top-3">
          <span className="rounded-full bg-[#2B2620]/85 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-xs">
            {item.annee}
          </span>
        </div>
      </div>
    );
  }

  const pal = item.palette || 'from-amber-200 via-orange-100 to-stone-100';
  return (
    <div className={`relative flex w-full flex-col justify-between overflow-hidden bg-gradient-to-br ${pal} p-4 ${heightClass}`}>
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#2B2620] shadow-2xs">
          {item.type === 'Film' ? <Film className="h-3 w-3 text-[#C85A32]" /> : <Tv className="h-3 w-3 text-[#3D6B52]" />}
          {item.type}
        </span>
        <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-[#2B2620] shadow-2xs">
          {item.annee}
        </span>
      </div>
      <div className="my-auto text-center">
        <span className="font-serif text-lg font-black tracking-tight text-[#2B2620]/80">
          {item.titre}
        </span>
      </div>
      <div className="flex items-center justify-between text-[10px] font-bold text-[#5C544B]">
        <span>{item.duree}</span>
        <span>{genreLine(item, 1)}</span>
      </div>
    </div>
  );
}

// Les vrais genres du titre, à la place de l'« ambiance » devinée à l'import
// (« Comédie rythmée » par défaut, même pour un documentaire).
function genreLine(item, max = 3) {
  const genres = (item?.genres || []).filter((genre) => !/^(cinéma|comédie) français/i.test(genre) || (item.genres || []).length === 1);
  return genres.slice(0, max).join(' • ');
}

function CinemaRail({ title, items, onSelect, dark = false }) {
  const railRef = useRef(null);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return undefined;

    const cards = rail.querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window)) {
      cards.forEach((card) => card.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          currentObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px 40px 0px' });

    cards.forEach((card, index) => {
      card.style.setProperty('--reveal-delay', `${(index % 5) * 70}ms`);
      observer.observe(card);
    });

    return () => observer.disconnect();
  }, [items]);

  if (items.length === 0) return null;

  return (
    <section className="cinema-rail space-y-3">
      <h2 className={`cinema-rail__title text-lg font-black sm:text-xl ${dark ? 'text-white' : 'text-[#2B2620]'}`}>
        {title}
      </h2>
      <div
        ref={railRef}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 pb-3 sm:mx-0 sm:gap-4 sm:px-0"
        style={{ scrollbarWidth: 'none' }}
      >
        {items.map((item) => (
          <article key={item.id} data-reveal className="cinema-card cinema-reveal w-[78vw] max-w-[330px] shrink-0 snap-start sm:w-[290px] lg:w-[320px]">
            <button
              type="button"
              onClick={() => onSelect(item)}
                className="cinema-card__poster group block w-full overflow-hidden rounded-md text-left shadow-lg transition duration-300 focus:outline-none focus:ring-2 focus:ring-[#E50914]"
              aria-label={`Ouvrir la fiche de ${item.titre}`}
            >
              <CardPosterVisual item={item} />
                <span className="cinema-card__hover-panel" aria-hidden="true">
                  <span className="cinema-card__hover-actions">
                    <span className="cinema-card__action cinema-card__action--play"><Play className="h-4 w-4 fill-current" /></span>
                    <span className="cinema-card__action"><Plus className="h-4 w-4" /></span>
                    <span className="cinema-card__action"><ThumbsUp className="h-4 w-4" /></span>
                    <span className="cinema-card__action cinema-card__action--more" aria-label="Épisodes et infos"><ChevronDown className="h-4 w-4" /></span>
                  </span>
                  <span className="cinema-card__hover-title">{item.titre}</span>
                  <span className="cinema-card__hover-meta">{item.type} · {item.annee} · {item.duree}</span>
                  {item.tmdbVote && (
                    <span className="cinema-card__hover-rating"><Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {(item.tmdbVote / 2).toFixed(1)}/5</span>
                  )}
                  <span className="cinema-card__hover-info">Épisodes et infos</span>
                </span>
            </button>
            <button
              type="button"
              onClick={() => onSelect(item)}
              className={`mt-2 line-clamp-1 block w-full text-left text-sm font-bold hover:text-[#E06A48] ${
                dark ? 'text-white' : 'text-[#2B2620]'
              }`}
            >
              {item.titre}
            </button>
            <p className={`mt-0.5 text-[11px] ${dark ? 'text-white/55' : 'text-[#7A7167]'}`}>
              {item.type} {item.annee ? `• ${item.annee}` : ''}
              {item.statut === 'vu' ? ' • Déjà vu' : ''}
            </p>
            {item.why && (
              <p className="mt-1 line-clamp-1 text-[11px] font-semibold text-[#E06A48]" title={item.why}>
                {item.why}
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

// ============================================================================
// 6. APPLICATION PRINCIPALE : BEBS FAMILY (bebs-cine-family.vercel.app)
// ============================================================================
export default function App() {
  // Firebase Auth & State
  const [user, setUser] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const heroRef = useRef(null);
  const autoHydratedRef = useRef(false);
  const catalogSeedAttemptedRef = useRef(false);

  // Clé API TMDB officielle pré-configurée
  const [tmdbApiKey, setTmdbApiKey] = useState(() => {
    try {
      return localStorage.getItem('bebs_family_tmdb_key') || DEFAULT_TMDB_API_KEY;
    } catch {
      return DEFAULT_TMDB_API_KEY;
    }
  });
  const [tmdbKeyInput, setTmdbKeyInput] = useState('');
  const [showTmdbModal, setShowTmdbModal] = useState(false);
  const [isMassImportingTmdb, setIsMassImportingTmdb] = useState(false);

  // Barre "MES PLATEFORMES"
  const [myPlatforms, setMyPlatforms] = useState(getInitialMyPlatforms);
  // Corrections de goûts (page « Ce qu'on sait de vous »), partagées.
  const [tasteOverrides, setTasteOverrides] = useState(() => {
    try { return JSON.parse(localStorage.getItem('bebs_family_taste_overrides')) || {}; } catch { return {}; }
  });
  const buildProfile = (list) => buildTasteProfile(list, tasteOverrides);
  const [onlyMyPlatforms, setOnlyMyPlatforms] = useState(true);

  // Barre "EXCLURE CE QUI NOUS SAOULE CE SOIR"
  const [excludedTags, setExcludedTags] = useState(() => {
    try {
      const saved = localStorage.getItem('bebs_family_exclusions');
      return saved ? JSON.parse(saved) : ['lent'];
    } catch {
      return ['lent'];
    }
  });
  const [showFiltersDrawer, setShowFiltersDrawer] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showImportMenu, setShowImportMenu] = useState(false);
  const [importQuantity, setImportQuantity] = useState(200);
  const [showCustomImport, setShowCustomImport] = useState(false);
  const [customImport, setCustomImport] = useState({
    quantity: 50,
    formats: ['movie', 'tv'],
    moods: [],
    language: 'ALL',
    order: 'top',
    onlyMine: true,
    strict: true
  });

  // Navigation 4 onglets principaux
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'quiz' | 'catalogue' | 'calibrate' | 'dna_deploy'
  const [navSection, setNavSection] = useState('home');

  // Onglet 1 : Quiz du Soir (3 choix -> Top 5 API TMDB)
  const [quizStep, setQuizStep] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState({
    format: [],
    style: [],
    language: [],
    mood: [],
    pace: [],
    energy: [],
    duration: [],
    availability: ['my_platforms'],
    occasion: []
  });
  const [quizResults, setQuizResults] = useState([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizPage, setQuizPage] = useState(1);
  const [quizCompleted, setQuizCompleted] = useState(false);
  const [quizVisible, setQuizVisible] = useState(3);
  const [tonightPick, setTonightPick] = useState(() => readTonightPick());
  const [marvelMovies, setMarvelMovies] = useState([]);

  // Onglet 2 : Explorer & Catalogue
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'pas_vu' | 'vu' | 'coups_de_coeur'
  const [catalogTypeFilter, setCatalogTypeFilter] = useState('ALL'); // 'ALL' | 'Film' | 'Série'
  const [availabilityFilter, setAvailabilityFilter] = useState('available');
  const [platformFilters, setPlatformFilters] = useState([]);
  const [sortBy, setSortBy] = useState('unseen'); // 'match' | 'unseen' | 'popularity'
  const [tmdbSearchResults, setTmdbSearchResults] = useState([]);
  const [isSearchingTmdb, setIsSearchingTmdb] = useState(false);
  const [importingId, setImportingId] = useState(null);
  const [catalogImportPage, setCatalogImportPage] = useState(() => {
    try {
      const savedPage = Number(localStorage.getItem('bebs_family_catalog_page'));
      return Number.isInteger(savedPage) && savedPage >= 1 && savedPage <= 500 ? savedPage : 1;
    } catch {
      return 1;
    }
  });
  const [importProgress, setImportProgress] = useState(null);

  // Onglet 3 : Calibration 1-Clic
  const [voterMode, setVoterMode] = useState(() => {
    try {
      const saved = localStorage.getItem('bebs_family_voter_mode');
      return ['both', 'malo', 'momo'].includes(saved) ? saved : 'both';
    } catch {
      return 'both';
    }
  });
  const [swipeStep, setSwipeStep] = useState('ask');
  const [swipeSynopsisOpen, setSwipeSynopsisOpen] = useState(false);
  const [swipeCardHeight, setSwipeCardHeight] = useState(null);
  const swipeCardRef = useRef(null);
  const [skippedIds, setSkippedIds] = useState([]);
  const [lastReview, setLastReview] = useState(null);

  // Modale Fiche Détaillée façon CinéFamille
  const [selectedItem, setSelectedItem] = useState(null);
  const [detailMaloScore, setDetailMaloScore] = useState(null);
  const [detailMomoScore, setDetailMomoScore] = useState(null);
  const [detailComment, setDetailComment] = useState('');
  const [showTrailer, setShowTrailer] = useState(false);
  const [isEnrichingModal, setIsEnrichingModal] = useState(false);
  const [episodeRows, setEpisodeRows] = useState([]);
  const [similarItems, setSimilarItems] = useState([]);
  const [episodeLoading, setEpisodeLoading] = useState(false);

  // Export ZIP / JSON
  const [jsonImportText, setJsonImportText] = useState('');
  const [showJsonImportBox, setShowJsonImportBox] = useState(false);

  // Toast
  const [toast, setToast] = useState(null);
  const [isOwnerDevice, setIsOwnerDevice] = useOwnerDevice(user, offlineMode);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3800);
  };

  // Sauvegarde locale automatique en miroir
  useEffect(() => {
    if (catalog.length > 0) {
      try {
        localStorage.setItem('bebs_family_catalog_backup', JSON.stringify(catalog));
      } catch {}
    }
  }, [catalog]);

  // --------------------------------------------------------------------------
  // A. AUTHENTIFICATION FIREBASE
  // --------------------------------------------------------------------------
  useEffect(() => {
    // En dev uniquement, ?local=1 lance l'app sans Firebase : tout est lu et
    // écrit dans ce navigateur, la base partagée n'est jamais touchée.
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('local')) {
      setOfflineMode(true);
      try {
        const cached = localStorage.getItem('bebs_family_catalog_backup');
        setCatalog(mergeWithInitialCatalog(cached ? JSON.parse(cached) : INITIAL_CATALOG));
      } catch {
        setCatalog(mergeWithInitialCatalog(INITIAL_CATALOG));
      }
      setLoading(false);
      return undefined;
    }
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Auth fallback localStorage:', err);
        setOfflineMode(true);
        try {
          const cached = localStorage.getItem('bebs_family_catalog_backup');
          setCatalog(mergeWithInitialCatalog(cached ? JSON.parse(cached) : INITIAL_CATALOG));
        } catch {
          setCatalog(mergeWithInitialCatalog(INITIAL_CATALOG));
        }
        setLoading(false);
      }
    };
    initAuth();
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  // --------------------------------------------------------------------------
  // B. SYNCHRONISATION TEMPS RÉEL FIRESTORE (COLLECTION bebs-family)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!user) return;
    catalogSeedAttemptedRef.current = false;
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'bebs-family');
    const prefsDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family-prefs', 'shared');

    const unsubPrefs = onSnapshot(
      prefsDocRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.tmdbApiKey) {
            setTmdbApiKey(data.tmdbApiKey);
            try {
              localStorage.setItem('bebs_family_tmdb_key', data.tmdbApiKey);
            } catch {}
          }
          if (Array.isArray(data.myPlatforms)) {
            const isMigrated = Number(data.myPlatformsVersion) >= MY_PLATFORMS_PREF_VERSION;
            const platforms = isMigrated
              ? data.myPlatforms.filter((platform) => DEFAULT_MY_PLATFORMS.includes(platform))
              : DEFAULT_MY_PLATFORMS;
            setMyPlatforms(platforms);
            try {
              localStorage.setItem('bebs_family_platforms', JSON.stringify(platforms));
              localStorage.setItem('bebs_family_platforms_version', String(MY_PLATFORMS_PREF_VERSION));
            } catch {}
            if (!isMigrated) {
              setDoc(prefsDocRef, {
                myPlatforms: DEFAULT_MY_PLATFORMS,
                myPlatformsVersion: MY_PLATFORMS_PREF_VERSION
              }, { merge: true }).catch(() => {});
            }
          }
          // Stocké en texte : un « merge » Firestore ne supprimerait pas une
          // correction retirée.
          if (typeof data.tasteOverridesJson === 'string') {
            try {
              const parsed = JSON.parse(data.tasteOverridesJson) || {};
              setTasteOverrides(parsed);
              localStorage.setItem('bebs_family_taste_overrides', data.tasteOverridesJson);
            } catch {}
          }
          if (Array.isArray(data.excludedTags)) {
            setExcludedTags(data.excludedTags);
            try {
              localStorage.setItem('bebs_family_exclusions', JSON.stringify(data.excludedTags));
            } catch {}
          }
        }
      },
      () => {}
    );

    const unsubCatalog = onSnapshot(
      colRef,
      async (snapshot) => {
        if (snapshot.empty) {
          try {
            await Promise.all(
              INITIAL_CATALOG.map((item) =>
                setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), item)
              )
            );
          } catch (e) {
            console.error('Seed error:', e);
            setOfflineMode(true);
            setCatalog(INITIAL_CATALOG);
            setLoading(false);
          }
        } else {
          const rows = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
          const storedIds = new Set(rows.map((item) => item.id));
          const missingSeedItems = INITIAL_CATALOG.filter((item) => !storedIds.has(item.id));
          setCatalog(mergeWithInitialCatalog(rows));
          setLoading(false);

          if (missingSeedItems.length > 0 && !catalogSeedAttemptedRef.current) {
            catalogSeedAttemptedRef.current = true;
            Promise.all(
              missingSeedItems.map((item) =>
                setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), item)
              )
            ).catch((err) => {
              console.error('Unable to complete the shared starter catalogue:', err);
              notify('Quelques titres de départ n’ont pas pu être ajoutés au catalogue partagé.');
            });
          }
        }
      },
      (err) => {
        console.error('Snapshot error:', err);
        setOfflineMode(true);
        try {
          const cached = localStorage.getItem('bebs_family_catalog_backup');
          setCatalog(mergeWithInitialCatalog(cached ? JSON.parse(cached) : INITIAL_CATALOG));
        } catch {
          setCatalog(mergeWithInitialCatalog(INITIAL_CATALOG));
        }
        setLoading(false);
      }
    );

    return () => {
      unsubPrefs();
      unsubCatalog();
    };
  }, [user]);

  const syncPrefs = async (updates) => {
    if (user && !offlineMode) {
      try {
        const versionedUpdates = Array.isArray(updates.myPlatforms)
          ? { ...updates, myPlatformsVersion: MY_PLATFORMS_PREF_VERSION }
          : updates;
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family-prefs', 'shared'),
          versionedUpdates,
          { merge: true }
        );
      } catch {}
    }
  };

  // kind : 'genres' | 'people' ; choice : 'like' | 'dislike' | null (laisser le moteur décider).
  const setTasteOverride = (kind, key, choice) => {
    setTasteOverrides((prev) => {
      const group = { ...(prev[kind] || {}) };
      if (choice) group[key] = choice; else delete group[key];
      const next = { ...prev, [kind]: group };
      try { localStorage.setItem('bebs_family_taste_overrides', JSON.stringify(next)); } catch {}
      syncPrefs({ tasteOverridesJson: JSON.stringify(next) });
      return next;
    });
  };

  const togglePlatform = (platId) => {
    const next = myPlatforms.includes(platId)
      ? myPlatforms.filter((p) => p !== platId)
      : [...myPlatforms, platId];
    setMyPlatforms(next);
    try {
      localStorage.setItem('bebs_family_platforms', JSON.stringify(next));
    } catch {}
    syncPrefs({ myPlatforms: next });
  };

  const toggleExclusion = (tagId) => {
    const next = excludedTags.includes(tagId)
      ? excludedTags.filter((t) => t !== tagId)
      : [...excludedTags, tagId];
    setExcludedTags(next);
    try {
      localStorage.setItem('bebs_family_exclusions', JSON.stringify(next));
    } catch {}
    syncPrefs({ excludedTags: next });
  };

  // --------------------------------------------------------------------------
  // C. MOTEUR ADN & ENRICHISSEMENT DES SCORES
  // --------------------------------------------------------------------------
  const eligibleCatalog = useMemo(
    () => catalog.filter(isEligibleCatalogItem),
    [catalog]
  );
  const profileEngine = useMemo(() => computeDynamicEngine(eligibleCatalog), [eligibleCatalog]);

  // Un seul moteur dans toute l'app : vos goûts (par rapport à votre moyenne)
  // + une note TMDB fiable, exactement comme « Ce soir ». Il trie l'accueil,
  // le catalogue (« Pertinence ») et départage les propositions.
  const tasteProfile = useMemo(() => buildTasteProfile(catalog, tasteOverrides), [catalog, tasteOverrides]);
  // Passe AlloCiné sur tout le catalogue pas vu, en tâche de fond : l'API
  // gratuite accepte ~40 requêtes/heure, on en fait 35 au plus, puis on reprend
  // à la visite suivante. La note est enregistrée sur le titre (partagée).
  useEffect(() => {
    if (!user || offlineMode || !catalog.length) return undefined;
    let cancelled = false;
    (async () => {
      const LOG = 'bebs_family_allocine_calls';
      const todo = catalog.filter((item) => item.statut !== 'vu' && item.tmdbId && item.allocine === undefined);
      for (const item of todo) {
        let calls = [];
        try { calls = (JSON.parse(localStorage.getItem(LOG)) || []).filter((t) => Date.now() - t < 3600000); } catch { /* vide */ }
        if (cancelled || calls.length >= 35) return;
        localStorage.setItem(LOG, JSON.stringify([...calls, Date.now()]));
        const withRating = await fetchAllocine(item);
        if (cancelled || withRating.allocine === undefined) continue;
        try {
          await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), { allocine: withRating.allocine });
        } catch (err) {
          console.error('AlloCiné save failed:', err);
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, offlineMode, catalog.length]);

  // Rattrapage des mots-clés TMDB pour les titres ajoutés avant qu'on les
  // enregistre : ils disent si une comédie est triste (alcoolisme, deuil…).
  // Une requête toutes les 300 ms (TMDB tolère ~40 par 10 s), puis on
  // enregistre le titre (partagé). Une seule passe par visite.
  const keywordsBackfillRef = useRef(false);
  useEffect(() => {
    if (loading || !tmdbApiKey || !catalog.length || keywordsBackfillRef.current) return undefined;
    if (user && !offlineMode && isOwnerDevice === false) return undefined;
    // Les titres pas vus d'abord : ce sont eux qu'on recommande.
    const todo = catalog.filter((item) => item.tmdbId && !Array.isArray(item.keywords))
      .sort((a, b) => (a.statut === 'vu') - (b.statut === 'vu'));
    if (!todo.length) return undefined;
    keywordsBackfillRef.current = true;
    let cancelled = false;
    (async () => {
      for (const item of todo) {
        if (cancelled) return;
        const mediaType = item.tmdbMediaType || (item.type === 'Série' ? 'tv' : 'movie');
        try {
          const res = await fetch(`https://api.themoviedb.org/3/${mediaType}/${item.tmdbId}/keywords?api_key=${encodeURIComponent(tmdbApiKey)}`);
          if (res.status === 429) { await new Promise((r) => setTimeout(r, 10000)); continue; }
          if (!res.ok) continue;
          const data = await res.json();
          const keywords = (data.keywords || data.results || []).map((k) => k.name);
          if (cancelled) return;
          if (user && !offlineMode) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), { keywords });
          } else {
            setCatalog((prev) => prev.map((x) => (x.id === item.id ? { ...x, keywords } : x)));
          }
        } catch (err) {
          console.error('TMDB keywords backfill failed:', err);
        }
        await new Promise((r) => setTimeout(r, 300));
      }
    })();
    return () => { cancelled = true; keywordsBackfillRef.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, tmdbApiKey, catalog.length, user, offlineMode, isOwnerDevice]);

  const enrichedCatalog = useMemo(() => {
    // « Pas pour nous » disparaît partout (il reste dans le profil pour le remettre).
    return eligibleCatalog.filter((item) => !isNotForUs(item)).map((item) => ({
      ...item,
      scores: { matchTotal: matchScore(item, tasteProfile) }
    }));
  }, [eligibleCatalog, tasteProfile]);

  const applyGlobalFilters = (list, { ignorePlatforms = false } = {}) => {
    return list.filter((item) => {
      if (!ignorePlatforms && onlyMyPlatforms && myPlatforms.length > 0) {
        const hasMatch = getStreamingProviders(item).some((provider) =>
          myPlatforms.some((platform) => normalizePlatformName(provider.name).toLowerCase() === platform.toLowerCase())
        );
        if (!hasMatch) return false;
      }

      if (excludedTags.length > 0) {
        const itemWarnings = getContentWarnings(item);
        if (excludedTags.some((ex) => itemWarnings.includes(ex))) return false;
        if (excludedTags.includes('lent') && item.da && item.da.rythme <= 2) return false;
      }

      return true;
    });
  };

  // --------------------------------------------------------------------------
  // D. INTÉGRATION OFFICIELLE API TMDB + HYDRATATION AUTO DES AFFICHES HD
  // --------------------------------------------------------------------------
  const fetchFullTmdbItem = (tmdbId, mediaType, apiKeyToUse, options) =>
    fetchTmdbItem(apiKeyToUse || tmdbApiKey, tmdbId, mediaType, options);

  // Hydratation automatique silencieuse des affiches HD dès l'ouverture
  useEffect(() => {
    if (loading || !tmdbApiKey || catalog.length === 0 || autoHydratedRef.current) return;
    const missing = catalog.filter((c) => !c.posterUrl);
    if (missing.length === 0) return;

    autoHydratedRef.current = true;
    (async () => {
      for (const item of missing) {
        try {
          const sType = item.type === 'Série' ? 'tv' : 'movie';
          const res = await fetch(
            `https://api.themoviedb.org/3/search/${sType}?api_key=${encodeURIComponent(
              tmdbApiKey
            )}&language=fr-FR&query=${encodeURIComponent(item.titre)}`
          );
          const data = await res.json();
          const hit = (data.results || [])[0];
          if (hit) {
            const full = await fetchFullTmdbItem(hit.id, sType, tmdbApiKey);
            if (full && full.posterUrl) {
              const updates = {
                tmdbId: full.tmdbId,
                tmdbMediaType: full.tmdbMediaType,
                posterUrl: full.posterUrl,
                backdropUrl: full.backdropUrl,
                trailerYoutubeKey: full.trailerYoutubeKey,
                tmdbVote: full.tmdbVote,
                casting: full.casting?.length ? full.casting : item.casting,
                plateformes: full.plateformes,
                disponibilite: full.disponibilite
              };
              if (user && !offlineMode) {
                await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), updates);
              } else {
                setCatalog((prev) => prev.map((x) => (x.id === item.id ? { ...x, ...updates } : x)));
              }
            }
          }
        } catch {}
      }
    })();
  }, [loading, tmdbApiKey, catalog, user, offlineMode]);

  // Charge les pages populaires par lots, puis vérifie la fiche et les offres françaises.
  const handleMassImportFromTmdb = async (explicitKey, quantity = importQuantity, custom = null) => {
    const key = explicitKey || tmdbApiKey;
    if (!key) {
      setShowTmdbModal(true);
      return;
    }

    setIsMassImportingTmdb(true);
    setImportProgress({ done: 0, total: 0 });
    notify('Recherche de nouveaux films et séries...');
    try {
      // On lit TMDB par lots de pages jusqu'à avoir ajouté le nombre de titres
      // demandé : beaucoup de résultats sont écartés (déjà présents, ou sur
      // aucune plateforme sans achat), un nombre fixe de pages ne suffisait pas.
      const pagesPerRound = Math.min(5, Math.max(1, Math.ceil(quantity / 40)));
      const maxRounds = 6;
      const existingIds = new Set(catalog.map((item) => item.id));
      const existingTitles = new Set(catalog.map((item) => item.titre.toLowerCase().trim()));
      // Import sur mesure : on repart de la première page (les titres déjà
      // présents sont sautés) et on écarte ce qui ressemble à vos déceptions.
      let page = custom ? 1 : catalogImportPage;
      const tasteProfile = custom ? buildProfile(catalog) : null;
      const mediaTypesToImport = custom?.formats?.length ? custom.formats : ['movie', 'tv'];
      const moodsToImport = custom?.moods?.length ? custom.moods : [null];
      const myProviderIds = STREAMING_PLATFORMS.filter((p) => myPlatforms.includes(p.id)).map((p) => p.tmdbId).join('|');
      const recentFrom = `${new Date().getFullYear() - 3}-01-01`;
      let lastPage = page;
      let addedCount = 0;
      let verifiedCount = 0;
      let failedCount = 0;
      setImportProgress({ done: 0, total: quantity });

      for (let round = 0; round < maxRounds && addedCount < quantity; round += 1) {
        const firstPage = page;
        lastPage = Math.min(500, firstPage + pagesPerRound - 1);
        const candidates = [];

        const discoverQueries = [];
        for (const mediaType of mediaTypesToImport) {
          for (const moodValue of moodsToImport) {
            for (let current = firstPage; current <= lastPage; current += 1) {
              const dateKey = mediaType === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte';
              const params = new URLSearchParams({
                api_key: key,
                language: 'fr-FR',
                sort_by: 'popularity.desc',
                include_adult: 'false',
                page: String(current),
                watch_region: 'FR',
                with_watch_monetization_types: 'flatrate|free|ads',
                'vote_count.gte': mediaType === 'movie' ? '80' : '40',
                'vote_average.gte': String(MINIMUM_TMDB_RATING),
                [dateKey]: `${MINIMUM_RELEASE_YEAR}-01-01`
              });
              if (custom) {
                const mood = moodValue ? TONIGHT_MOOD_MAP[moodValue] : null;
                const spec = mood?.[mediaType] || {};
                if (spec.genres) params.set('with_genres', spec.genres);
                if (spec.keywords) params.set('with_keywords', spec.keywords);
                // Palier large : on ne garde que les exclusions évidentes.
                if (spec.without) params.set('without_genres', custom.wide ? '16,27,10764,10767' : spec.without);
                if (mood?.language) params.set('with_original_language', mood.language);
                else if (custom.language !== 'ALL') params.set('with_original_language', custom.language);
                if (custom.strict) {
                  const [minVote, minCount] = qualityFor(moodValue ? [moodValue] : [], mediaType);
                  params.set('vote_average.gte', String(minVote));
                  params.set('vote_count.gte', String(custom.order === 'recent' ? Math.round(minCount / 3) : minCount));
                }
                if (custom.wide) {
                  // Films français : peu d'avis sur TMDB, on ne les pénalise pas.
                  params.set('vote_average.gte', '6');
                  params.set('vote_count.gte', mediaType === 'movie' ? '30' : '15');
                }
                if (custom.order === 'top') params.set('sort_by', 'vote_count.desc');
                if (custom.order === 'recent') params.set(dateKey, recentFrom);
                if (custom.onlyMine && myProviderIds) params.set('with_watch_providers', myProviderIds);
              }
              discoverQueries.push({ mediaType, url: `https://api.themoviedb.org/3/discover/${mediaType}?${params.toString()}` });
            }
          }
        }
        const discoverResults = await Promise.all(discoverQueries.map(async ({ mediaType, url }) => {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`TMDB ${mediaType} search failed (${response.status})`);
          const data = await response.json();
          return (data.results || []).map((entry) => ({ ...entry, media_type: mediaType }));
        }));
        discoverResults.flat()
          .filter((entry) => isEligibleTmdbCandidate(entry))
          .forEach((entry) => candidates.push(entry));

        const uniqueCandidates = [];
        candidates.forEach((candidate) => {
          const title = (candidate.title || candidate.name || '').toLowerCase().trim();
          const id = `tmdb-${candidate.media_type}-${candidate.id}`;
          if (!title || existingIds.has(id) || existingTitles.has(title)) return;
          existingIds.add(id);
          uniqueCandidates.push(candidate);
        });

        let nextIndex = 0;
        const workers = Array.from({ length: 5 }, async () => {
          while (nextIndex < uniqueCandidates.length && addedCount < quantity) {
            const candidate = uniqueCandidates[nextIndex];
            nextIndex += 1;
            const docId = `tmdb-${candidate.media_type}-${candidate.id}`;
            try {
              const full = await fetchFullTmdbItem(candidate.id, candidate.media_type, key);
              if (!full || !hasNoCostOffer(full)) continue;
              if (custom?.onlyMine && myPlatforms.length > 0) {
                const onMine = getStreamingProviders(full).some((provider) =>
                  myPlatforms.includes(normalizePlatformName(provider.name))
                );
                if (!onMine) continue;
              }
              if (tasteProfile && tasteScore(full, tasteProfile) < -3) continue;
              const newDoc = {
                ...full,
                id: docId,
                statut: 'pas_vu',
                noteMalo: null,
                noteMomo: null,
                commentaire: ''
              };
              const normalizedTitle = newDoc.titre.toLowerCase().trim();
              if (existingTitles.has(normalizedTitle) || addedCount >= quantity) continue;
              existingTitles.add(normalizedTitle);
              if (user && !offlineMode) {
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', docId), newDoc);
              } else {
                setCatalog((prev) => {
                  const next = [newDoc, ...prev];
                  saveCatalogBackup(next);
                  return next;
                });
              }
              if (newDoc.disponibilite?.verified) verifiedCount += 1;
              addedCount += 1;
              setImportProgress((progress) =>
                progress ? { ...progress, done: addedCount } : progress
              );
            } catch (err) {
              failedCount += 1;
              console.error(`Unable to add catalogue item ${docId}:`, err);
            }
          }
        });
        await Promise.all(workers);

        if (lastPage >= 500) break;
        page = lastPage + 1;
      }
      if (!custom) {
        const nextPage = lastPage >= 500 ? 1 : lastPage + 1;
        setCatalogImportPage(nextPage);
        try {
          localStorage.setItem('bebs_family_catalog_page', String(nextPage));
        } catch {
          console.error('Unable to save the next catalogue page locally.');
        }
      }
      // Critères très serrés déjà épuisés (tout est dans votre liste) : on
      // élargit tout seul la note minimale plutôt que de répondre « rien ».
      if (custom?.strict && addedCount === 0 && !failedCount) {
        notify('Vous avez déjà tous les « jamais déçus » de ce style. J’élargis un peu la note…');
        setIsMassImportingTmdb(false);
        await handleMassImportFromTmdb(key, quantity, { ...custom, strict: false });
        return;
      }
      if (custom && !custom.wide && addedCount < quantity && !failedCount) {
        if (addedCount) notify(`${addedCount} titres ajoutés. J’élargis un peu pour en trouver d’autres…`);
        else notify('J’élargis un peu la recherche (films moins connus, styles voisins)…');
        setIsMassImportingTmdb(false);
        await handleMassImportFromTmdb(key, quantity - addedCount, { ...custom, strict: false, wide: true, alreadyAdded: addedCount });
        return;
      }
      addedCount += custom?.alreadyAdded || 0;
      verifiedCount += custom?.alreadyAdded || 0;
      notify(
        addedCount > 0
          ? `${addedCount} titres ajoutés, ${verifiedCount} disponibilités vérifiées. Les autres seront vérifiées à l’ouverture de leur fiche.${failedCount ? ` ${failedCount} titres n’ont pas pu être ajoutés.` : ''}`
          : failedCount
            ? `${failedCount} titres n’ont pas pu être ajoutés. Réessaie dans un instant.`
            : custom
              ? 'Vous avez déjà tout ce qui correspond à ces critères. Ajoutez une autre envie, « Séries » ou « Toutes » les langues.'
              : 'Aucun nouveau titre dans ce lot. Le lot suivant est prêt.'
      );
    } catch (err) {
      console.error(err);
      notify('Impossible de charger le catalogue. Réessaie dans un instant.');
    } finally {
      setIsMassImportingTmdb(false);
      setImportProgress(null);
    }
  };

  // Import « selon nos goûts » : on part des films que vous avez adorés
  // (8/10 et plus) et on va chercher ce que TMDB recommande « dans le même
  // esprit ». Chaque candidat est noté selon vos goûts ; seuls les meilleurs
  // entrent, avec la raison de leur présence.
  const handleTasteImport = async (quantity = 60) => {
    const key = tmdbApiKey;
    if (!key) {
      setShowTmdbModal(true);
      return;
    }
    const best = (item) => Math.max(personScore(item, 'malo') ?? -1, personScore(item, 'momo') ?? -1);
    const seeds = catalog
      .map((item) => ({ item, score: best(item), ref: String(item.id).match(/^tmdb-(movie|tv)-(\d+)$/) }))
      .filter((entry) => entry.ref && entry.score >= 8)
      // Variés : tirés au hasard parmi les coups de cœur (les documentaires
      // donnent des recommandations sans rapport), pour ne pas repartir
      // toujours des mêmes titres déjà exploités.
      .filter((entry) => !(entry.item.genres || []).some((g) => /documentaire/i.test(g)))
      .map((entry) => ({ ...entry, order: entry.score + Math.random() * 3 }))
      .sort((a, b) => b.order - a.order)
      .slice(0, 45);
    if (seeds.length === 0) {
      notify('Notez d’abord quelques films que vous avez adorés (8/10 et plus) dans Critiquer.');
      return;
    }

    setIsMassImportingTmdb(true);
    setImportProgress({ done: 0, total: quantity });
    notify(`Recherche de films dans l’esprit de vos ${seeds.length} coups de cœur…`);
    try {
      const existingIds = new Set(catalog.map((item) => item.id));
      const existingTitles = new Set(catalog.map((item) => item.titre.toLowerCase().trim()));
      const tasteProfile = buildProfile(catalog);

      // 1. Recommandations TMDB de chaque coup de cœur, regroupées.
      const pool = new Map();
      await Promise.all(seeds.map(async ({ item, score, ref }) => {
        const [, mediaType, tmdbId] = ref;
        try {
          const pages = await Promise.all([1, 2].map(async (page) => {
            const response = await fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}/recommendations?api_key=${key}&language=fr-FR&page=${page}`);
            return response.ok ? (await response.json()).results || [] : [];
          }));
          pages.flat().forEach((entry, rank) => {
            const type = entry.media_type || mediaType;
            if (type !== 'movie' && type !== 'tv') return;
            const docId = `tmdb-${type}-${entry.id}`;
            const title = (entry.title || entry.name || '').toLowerCase().trim();
            if (!title || existingIds.has(docId) || existingTitles.has(title)) return;
            if (!isEligibleTmdbCandidate({ ...entry, media_type: type })) return;
            // Les recommandations TMDB sont bruyantes : assez d'avis et une
            // bonne note, et pas de dessin animé ni de documentaire si le
            // coup de cœur n'en est pas un.
            if ((entry.vote_count || 0) < (type === 'movie' ? 150 : 40) || (entry.vote_average || 0) < 6.4) return;
            const seedGenres = (item.genres || []).join(' ').toLowerCase();
            const ids = entry.genre_ids || [];
            if (ids.includes(16) && !/animation/.test(seedGenres)) return;
            if (ids.includes(99) && !/documentaire/.test(seedGenres)) return;
            if (ids.includes(10762)) return;
            const current = pool.get(docId) || { entry: { ...entry, media_type: type }, weight: 0, because: [], seeds: 0 };
            current.seeds = (current.seeds || 0) + 1;
            // Plus le film source est aimé et plus la reco est haute, plus elle compte.
            current.weight += (score - 7) * (1 - rank / 40);
            if (current.because.length < 2) current.because.push(item.titre);
            pool.set(docId, current);
          });
        } catch (err) {
          console.error('Recommendations failed for', item.titre, err);
        }
      }));

      // 1 bis. Séries françaises bien notées mais peu connues : TMDB les
      // recommande rarement, on va les chercher directement.
      try {
        const params = new URLSearchParams({
          api_key: key, language: 'fr-FR', watch_region: 'FR', with_original_language: 'fr',
          sort_by: 'vote_average.desc', 'vote_count.gte': '12', 'vote_average.gte': '7.2',
          'first_air_date.gte': `${MINIMUM_RELEASE_YEAR}-01-01`, without_genres: '16,99,10764,10767,10763',
          with_watch_monetization_types: 'flatrate|free|ads'
        });
        const pages = await Promise.all([1, 2].map(async (page) => {
          const res = await fetch(`https://api.themoviedb.org/3/discover/tv?${params.toString()}&page=${page}`);
          return res.ok ? (await res.json()).results || [] : [];
        }));
        pages.flat().forEach((entry) => {
          const docId = `tmdb-tv-${entry.id}`;
          const title = (entry.name || '').toLowerCase().trim();
          if (!title || existingIds.has(docId) || existingTitles.has(title) || pool.has(docId)) return;
          // Poids neutre : c'est votre profil de goûts qui décidera.
          pool.set(docId, { entry: { ...entry, media_type: 'tv' }, weight: 0.5, because: [] });
        });
      } catch (err) {
        console.error('French series discovery failed:', err);
      }

      // 2. On garde les plus soutenus, puis on vérifie fiche, plateforme et goûts.
      const shortlist = [...pool.entries()]
        .sort((a, b) => b[1].weight - a[1].weight)
        .slice(0, quantity * 5);
      const scored = [];
      let nextIndex = 0;
      const workers = Array.from({ length: 6 }, async () => {
        while (nextIndex < shortlist.length) {
          const [docId, info] = shortlist[nextIndex];
          nextIndex += 1;
          try {
            const full = await fetchFullTmdbItem(info.entry.id, info.entry.media_type, key);
            if (!full || !hasNoCostOffer(full)) continue;
            const taste = tasteScore(full, tasteProfile);
            // Seul ce qui ressemble nettement à vos déceptions est écarté :
            // un genre « moyen » pour vous ne doit pas bloquer une reco
            // venue d'un film adoré.
            if (taste < -3) continue;
            // Vos goûts d'abord : le soutien des recommandations TMDB est plafonné
            // pour qu'une série très « recommandée » ne passe pas devant.
            // Recommandé par plusieurs coups de cœur : signal bien plus fiable.
            scored.push({ docId, full, info, total: taste * 1.5 + Math.min(info.weight, 3) + Math.min((info.seeds || 1) - 1, 3) * 1.5 });
          } catch (err) {
            console.error(`Unable to check ${docId}:`, err);
          }
          setImportProgress({ done: Math.min(quantity, scored.length), total: quantity });
        }
      });
      await Promise.all(workers);

      // 3. Les meilleurs entrent, avec leur raison.
      // Variété : au plus 2 titres inspirés du même coup de cœur, et peu de
      // documentaires (un documentaire adoré n'en appelle pas vingt).
      const perSeed = new Map();
      let docs = 0;
      const maxDocs = 2;
      const chosen = scored.sort((a, b) => b.total - a.total).filter(({ full, info }) => {
        const seed = info.because[0] || 'pépite';
        if ((perSeed.get(seed) || 0) >= 2) return false;
        const isDoc = (full.genres || []).some((g) => /documentaire/i.test(g));
        if (isDoc && docs >= maxDocs) return false;
        if (isDoc) docs += 1;
        perSeed.set(seed, (perSeed.get(seed) || 0) + 1);
        return true;
      }).slice(0, quantity);
      let addedCount = 0;
      for (const { docId, full, info } of chosen) {
        const title = full.titre.toLowerCase().trim();
        if (existingTitles.has(title)) continue;
        existingTitles.add(title);
        const newDoc = {
          ...full,
          id: docId,
          statut: 'pas_vu',
          noteMalo: null,
          noteMomo: null,
          commentaire: '',
          recoReason: info.because.length
            ? `Parce que vous avez adoré ${info.because.join(' et ')}`
            : 'Pépite française très bien notée, proche de vos goûts'
        };
        try {
          if (user && !offlineMode) {
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', docId), newDoc);
          } else {
            setCatalog((prev) => {
              const next = [newDoc, ...prev];
              saveCatalogBackup(next);
              return next;
            });
          }
          addedCount += 1;
        } catch (err) {
          console.error(`Unable to add ${docId}:`, err);
        }
      }
      notify(
        addedCount > 0
          ? `${addedCount} titres ajoutés, choisis d’après vos coups de cœur.`
          : 'Rien de nouveau qui vous ressemble pour l’instant. Notez quelques films de plus et réessayez.'
      );
    } catch (err) {
      console.error(err);
      notify('Impossible de chercher des films pour l’instant. Réessaie dans un instant.');
    } finally {
      setIsMassImportingTmdb(false);
      setImportProgress(null);
    }
  };

  const handleSaveTmdbKey = async (e) => {
    e.preventDefault();
    const cleaned = tmdbKeyInput.trim() || DEFAULT_TMDB_API_KEY;
    setTmdbApiKey(cleaned);
    try {
      localStorage.setItem('bebs_family_tmdb_key', cleaned);
    } catch {}
    await syncPrefs({ tmdbApiKey: cleaned });
    setShowTmdbModal(false);
    handleMassImportFromTmdb(cleaned);
  };

  // Recherche en direct sur TMDB dans l'onglet Catalogue
  useEffect(() => {
    if (!tmdbApiKey || searchQuery.trim().length < 2 || activeTab !== 'catalogue') {
      setTmdbSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingTmdb(true);
      try {
        const res = await fetch(
          `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(
            tmdbApiKey
          )}&language=fr-FR&query=${encodeURIComponent(searchQuery.trim())}&include_adult=false`
        );
        const data = await res.json();
        // Une recherche doit tout trouver : aucun filtre de note, d'année ou
        // de plateforme, seulement une étiquette qui dit où le voir.
        const candidates = (data.results || [])
          .filter((result) => result.media_type === 'movie' || result.media_type === 'tv')
          .slice(0, 12);
        const enrichedResults = await Promise.all(candidates.map(async (result) => {
          const full = await fetchFullTmdbItem(result.id, result.media_type, tmdbApiKey, { skipQuality: true }).catch(() => null);
          return full ? { ...result, ...full, searchWhere: searchWhereLabel(full, myPlatforms) } : { ...result, searchWhere: null };
        }));
        setTmdbSearchResults(enrichedResults);
      } catch {}
      setIsSearchingTmdb(false);
    }, 350);

    return () => clearTimeout(timer);
  }, [searchQuery, tmdbApiKey, activeTab, myPlatforms]);

  // Films repères : ajoutés comme « vus » et notés « Trop bien » pour la ou
  // les personnes choisies. Le moteur s'en sert comme de vos autres avis.
  const [referenceStatus, setReferenceStatus] = useState({});
  const findReferenceInCatalog = (ref) => {
    const id = referenceStatus[ref.titre]?.tmdbId;
    const norm = (value) => String(value || '').toLowerCase().replace(/[’']/g, "'").trim();
    return catalog.find((item) =>
      (id && item.tmdbId === id && item.tmdbMediaType === 'movie') || norm(item.titre) === norm(ref.titre)
    );
  };

  const handleAddReference = async (ref, who) => {
    if (!tmdbApiKey) return;
    setReferenceStatus((current) => ({ ...current, [ref.titre]: { ...current[ref.titre], state: 'loading' } }));
    // Un film repère = adoré : 9/10, enregistré comme les autres notes.
    const notes = {
      ...(who !== 'momo' ? scoreFields('malo', 9) : {}),
      ...(who !== 'malo' ? scoreFields('momo', 9) : {})
    };
    try {
      let existing = findReferenceInCatalog(ref);
      let tmdbId = existing?.tmdbId || referenceStatus[ref.titre]?.tmdbId;
      if (!existing && !tmdbId) {
        const search = async (withYear) => {
          const params = new URLSearchParams({ api_key: tmdbApiKey, language: 'fr-FR', query: ref.titre });
          if (withYear) params.set('year', String(ref.year));
          const res = await fetch(`https://api.themoviedb.org/3/search/movie?${params.toString()}`);
          if (!res.ok) return null;
          const data = await res.json();
          return (data.results || [])[0] || null;
        };
        const hit = (await search(true)) || (await search(false));
        if (!hit) {
          setReferenceStatus((current) => ({ ...current, [ref.titre]: { state: 'missing' } }));
          return;
        }
        tmdbId = hit.id;
        existing = catalog.find((item) => item.tmdbId === tmdbId && item.tmdbMediaType === 'movie');
      }

      if (existing) {
        const updates = { statut: 'vu', ...notes };
        setCatalog((prev) => {
          const next = prev.map((item) => (item.id === existing.id ? { ...item, ...updates } : item));
          saveCatalogBackup(next);
          return next;
        });
        if (user && !offlineMode) {
          await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', existing.id), updates);
        }
      } else {
        const full = await fetchFullTmdbItem(tmdbId, 'movie', undefined, { skipQuality: true });
        if (!full) {
          setReferenceStatus((current) => ({ ...current, [ref.titre]: { state: 'missing' } }));
          return;
        }
        const newDoc = {
          ...full,
          id: `tmdb-movie-${tmdbId}`,
          statut: 'vu',
          noteMalo: null,
          noteMomo: null,
          commentaire: '',
          ...notes
        };
        if (user && !offlineMode) {
          await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', newDoc.id), newDoc);
        } else {
          setCatalog((prev) => {
            const next = [newDoc, ...prev];
            saveCatalogBackup(next);
            return next;
          });
        }
      }
      setReferenceStatus((current) => ({ ...current, [ref.titre]: { state: 'done', tmdbId } }));
      notify(`🤩 « ${ref.titre} » ajouté à vos films repères.`);
    } catch (err) {
      console.error('Unable to add reference film:', err);
      setReferenceStatus((current) => ({ ...current, [ref.titre]: { state: 'error' } }));
      notify('Impossible d’ajouter ce film. Réessaie.');
    }
  };

  const handleImportSingleTmdb = async (rawResult, markWatched = false) => {
    setImportingId(rawResult.id);
    const mediaType = rawResult.media_type || rawResult.tmdbMediaType;
    const full = rawResult.disponibilite?.verified
      ? rawResult
      : await fetchFullTmdbItem(rawResult.tmdbId || rawResult.id, mediaType, undefined, { skipQuality: true });
    if (!full) {
      setImportingId(null);
      notify('Ce titre ne respecte pas les critères ou ses offres ne sont pas vérifiables.');
      return;
    }

    const docId = `tmdb-${rawResult.media_type}-${rawResult.id}`;
    const existing = catalog.find((c) => c.id === docId || c.titre.toLowerCase() === full.titre.toLowerCase());
    if (existing) {
      setImportingId(null);
      openDetailModal(existing);
      return;
    }

    const newItem = {
      ...full,
      id: docId,
      statut: markWatched ? 'vu' : 'pas_vu',
      noteMalo: null,
      noteMomo: null,
      commentaire: ''
    };

    try {
      if (user && !offlineMode) {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', docId), newItem);
      } else {
        setCatalog((prev) => [newItem, ...prev]);
      }
      notify(`🎬 "${newItem.titre}" ajouté à Bebs Family !`);
      openDetailModal(newItem, false);
    } catch (err) {
      console.error('Unable to add search result:', err);
      notify('Impossible d’ajouter ce titre. Réessaie.');
    }
    setImportingId(null);
  };

  // --------------------------------------------------------------------------
  // E. MODALE FICHE DÉTAILLÉE FAÇON CINÉFAMILLE
  // --------------------------------------------------------------------------
  // Échap ferme la fenêtre « Réglages du catalogue ».
  useEffect(() => {
    if (!showTmdbModal) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setShowTmdbModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showTmdbModal]);

  // Les menus de l'en-tête se ferment avec Échap ou un clic ailleurs.
  useEffect(() => {
    if (!showImportMenu && !showProfileMenu) return undefined;
    const close = () => {
      setShowImportMenu(false);
      setShowProfileMenu(false);
    };
    const onPointer = (event) => {
      if (!event.target.closest?.('.cinema-header__actions')) close();
    };
    const onKey = (event) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [showImportMenu, showProfileMenu]);

  // Échap ferme la fiche (ou la bande-annonce en premier) et le fond ne défile
  // pas tant que la fiche est ouverte.
  useEffect(() => {
    if (!selectedItem) return undefined;
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      if (showTrailer) setShowTrailer(false);
      else setSelectedItem(null);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedItem, showTrailer]);

  const openDetailModal = async (item, shouldRefresh = true) => {
    setSelectedItem(item);
    setDetailMaloScore(personScore(item, 'malo'));
    setDetailMomoScore(personScore(item, 'momo'));
    setDetailComment(item.commentaire || '');
    setShowTrailer(false);
    setEpisodeRows([]);
    setSimilarItems([]);

    if (!tmdbApiKey || !shouldRefresh) return;
    setIsEnrichingModal(true);
    try {
      const mediaType = item.tmdbMediaType || (item.type === 'Série' ? 'tv' : 'movie');
      let tmdbId = item.tmdbId;
      if (!tmdbId) {
        const searchResponse = await fetch(
          `https://api.themoviedb.org/3/search/${mediaType}?api_key=${encodeURIComponent(
            tmdbApiKey
          )}&language=fr-FR&query=${encodeURIComponent(item.titre)}`
        );
        if (!searchResponse.ok) throw new Error(`TMDB search failed (${searchResponse.status})`);
        const searchData = await searchResponse.json();
        tmdbId = searchData.results?.[0]?.id;
      }

      if (tmdbId) {
        const full = await fetchFullTmdbItem(tmdbId, mediaType);
        if (full) {
          const merged = {
            ...item,
            ...full,
            id: item.id,
            statut: item.statut,
            noteMalo: item.noteMalo,
            noteMomo: item.noteMomo,
            scoreMalo: item.scoreMalo ?? null,
            scoreMomo: item.scoreMomo ?? null,
            commentaire: item.commentaire
          };
          setSelectedItem(merged);

          // « recommendations » (ce que regardent les spectateurs du même titre)
          // est bien plus pertinent que « similar » ; ce dernier complète si besoin.
          // Un minimum de votes écarte les titres obscurs notés 5/5 par 3 personnes.
          const tmdbList = (endpoint) => fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}/${endpoint}?api_key=${encodeURIComponent(tmdbApiKey)}&language=fr-FR&page=1`)
            .then((response) => response.ok ? response.json() : null)
            .then((data) => data?.results || [])
            .catch(() => []);
          Promise.all([tmdbList('recommendations'), tmdbList('similar')])
            .then(([recommended, similar]) => {
              const seen = new Set();
              const quality = (candidate) => Number(candidate.vote_average) >= MINIMUM_TMDB_RATING && Number(candidate.vote_count) >= (mediaType === 'tv' ? 40 : 80);
              const pool = recommended.filter(quality).length >= 6 ? recommended : [...recommended, ...similar];
              const candidates = pool
                .filter((candidate) => {
                  if (seen.has(candidate.id)) return false;
                  seen.add(candidate.id);
                  return true;
                })
                .filter((candidate) => Number(candidate.release_date?.slice(0, 4) || candidate.first_air_date?.slice(0, 4) || 0) >= MINIMUM_RELEASE_YEAR)
                .filter((candidate) => Number(candidate.vote_average) >= MINIMUM_TMDB_RATING)
                .filter((candidate) => Number(candidate.vote_count) >= (mediaType === 'tv' ? 40 : 80))
                .slice(0, 10);
              setSimilarItems(candidates.map((candidate) => ({
                id: `tmdb-${mediaType}-${candidate.id}`,
                tmdbId: candidate.id,
                tmdbMediaType: mediaType,
                titre: mediaType === 'movie' ? candidate.title : candidate.name,
                type: mediaType === 'movie' ? 'Film' : 'Série',
                annee: Number((candidate.release_date || candidate.first_air_date || '').slice(0, 4)) || null,
                duree: mediaType === 'movie' ? 'Film' : 'Série',
                posterUrl: candidate.poster_path ? `https://image.tmdb.org/t/p/w500${candidate.poster_path}` : null,
                backdropUrl: candidate.backdrop_path ? `https://image.tmdb.org/t/p/w1280${candidate.backdrop_path}` : null,
                tmdbVote: Number(candidate.vote_average) || null,
                tmdbVoteCount: Number(candidate.vote_count) || null,
                genres: [],
                disponibilite: { verified: false, included: [], free: [], ads: [], rent: [], buy: [] },
                statut: 'pas_vu'
              })));
            })
            .catch(() => setSimilarItems([]));

          if (mediaType === 'tv' && tmdbId) {
            setEpisodeLoading(true);
            const seasons = (full.tmdbSeasons || []).filter((season) => season.season_number > 0);
            const seasonNumbers = [...new Set(seasons.map((season) => season.season_number))].sort((a, b) => b - a);
            const seasonNumber = seasonNumbers[0];
            if (seasonNumber) {
              fetch(`https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}?api_key=${encodeURIComponent(tmdbApiKey)}&language=fr-FR`)
                .then((response) => response.ok ? response.json() : null)
                .then((season) => {
                  if (season?.episodes?.length) {
                    setEpisodeRows(season.episodes.slice(0, 6).map((episode) => ({
                      number: episode.episode_number,
                      title: episode.name || `Épisode ${episode.episode_number}`,
                      overview: episode.overview || 'Synopsis indisponible pour cet épisode.',
                      duration: episode.runtime ? `${episode.runtime} min` : '',
                      still: episode.still_path ? `https://image.tmdb.org/t/p/w300${episode.still_path}` : null,
                      season: seasonNumber
                    })));
                  }
                })
                .catch(() => setEpisodeRows([]))
                .finally(() => setEpisodeLoading(false));
            } else {
              setEpisodeLoading(false);
            }
          }

          const updates = { ...merged };
          delete updates.id;
          if (user && !offlineMode) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), updates);
          } else {
            setCatalog((prev) => prev.map((x) => (x.id === item.id ? merged : x)));
          }
        }
      }
    } catch (err) {
      console.error('Unable to refresh film details:', err);
      notify('Impossible de vérifier les offres pour le moment.');
    } finally {
      setIsEnrichingModal(false);
    }
  };

  const handleSaveDetailModal = async () => {
    if (!selectedItem) return;
    const hasVote = detailMaloScore !== null || detailMomoScore !== null;
    const updates = {
      statut: hasVote ? 'vu' : 'pas_vu',
      ...scoreFields('malo', detailMaloScore),
      ...scoreFields('momo', detailMomoScore),
      commentaire: detailComment.trim()
    };

    try {
      setCatalog((prev) => {
        const next = prev.map((x) => (x.id === selectedItem.id ? { ...x, ...updates } : x));
        saveCatalogBackup(next);
        return next;
      });
      if (user && !offlineMode) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', selectedItem.id), updates);
      }
      setSelectedItem((prev) => ({ ...prev, ...updates }));
      notify(`💾 Avis enregistrés pour "${selectedItem.titre}" !`);
    } catch (err) {
      console.error('Unable to save film reviews:', err);
      notify('Impossible d’enregistrer vos avis. Réessaie.');
    }
  };

  // --------------------------------------------------------------------------
  // F. LISTES FILTRÉES POUR CATALOGUE & CALIBRATION
  // --------------------------------------------------------------------------
  // Un seul jeu de règles pour la liste ET les compteurs des plateformes :
  // le chiffre sur une pastille est exactement ce qu'on verra en la touchant.
  const matchesCatalogFilters = (item, { skipPlatform = false } = {}) => {
        if (catalogTypeFilter !== 'ALL' && item.type !== catalogTypeFilter) return false;
        if (statusFilter === 'pas_vu' && item.statut !== 'pas_vu') return false;
        if (statusFilter === 'vu' && item.statut !== 'vu') return false;
        if (statusFilter === 'coups_de_coeur') {
          if (item.noteMalo !== 'trop_bien' && item.noteMomo !== 'trop_bien') return false;
        }
        if (availabilityFilter === 'available' && !hasNoCostOffer(item)) return false;
        if (availabilityFilter === 'unchecked' && item.disponibilite?.verified) return false;
        if (
          !skipPlatform &&
          platformFilters.length > 0 &&
          !getStreamingProviders(item).some((provider) => platformFilters.includes(normalizePlatformName(provider.name)))
        ) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const inTitle = item.titre.toLowerCase().includes(q);
          const inGenres = (item.genres || []).some((g) => g.toLowerCase().includes(q));
          const inCast = (item.casting || []).some((c) => c.toLowerCase().includes(q));
          const inPlats = (item.plateformes || []).some((p) => p.toLowerCase().includes(q));
          if (!inTitle && !inGenres && !inCast && !inPlats) return false;
        }
        return true;
  };

  const catalogueList = useMemo(() => {
    // Une plateforme choisie à la main (même hors abonnements) l'emporte sur
    // le filtre « mes abonnements ».
    const base = applyGlobalFilters(enrichedCatalog, { ignorePlatforms: platformFilters.length > 0 });
    return base
      .filter((item) => matchesCatalogFilters(item))
      .sort((a, b) => {
        if (sortBy === 'unseen') {
          if (a.statut !== b.statut) return a.statut === 'pas_vu' ? -1 : 1;
          return b.scores.matchTotal - a.scores.matchTotal;
        }
        if (sortBy === 'popularity') {
          return (b.tmdbVote || 7.5) - (a.tmdbVote || 7.5);
        }
        return b.scores.matchTotal - a.scores.matchTotal;
      });
  }, [enrichedCatalog, onlyMyPlatforms, myPlatforms, excludedTags, statusFilter, catalogTypeFilter, availabilityFilter, platformFilters, searchQuery, sortBy]);

  // Filtres plateformes : vos abonnements d'abord, puis toutes les autres
  // (connues ou présentes dans la liste), avec le nombre de titres de chacune.
  const platformFilterRows = useMemo(() => {
    const counts = new Map();
    const logos = new Map();
    applyGlobalFilters(enrichedCatalog, { ignorePlatforms: true })
      .filter((item) => matchesCatalogFilters(item, { skipPlatform: true }))
      .forEach((item) => {
        const seenHere = new Set();
        ['included', 'free', 'ads'].flatMap((category) => item.disponibilite?.[category] || [])
          .forEach((provider) => {
            const name = normalizePlatformName(provider.name);
            if (!logos.has(name) && provider.logo) logos.set(name, provider.logo);
            if (seenHere.has(name)) return;
            seenHere.add(name);
            counts.set(name, (counts.get(name) || 0) + 1);
          });
      });
    const known = STREAMING_PLATFORMS.map((platform) => platform.id);
    const toOption = (name) => ({ name, count: counts.get(name) || 0, provider: { name, logo: logos.get(name) || null } });
    const mine = myPlatforms.map(toOption);
    const others = [...new Set([...known, ...counts.keys()])]
      .filter((name) => !myPlatforms.includes(name))
      .map(toOption)
      .filter((option) => known.includes(option.name) || option.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { mine, others };
  }, [enrichedCatalog, myPlatforms, excludedTags, catalogTypeFilter, statusFilter, availabilityFilter, searchQuery]);

  const homepageRails = useMemo(() => {
    const availableCatalog = enrichedCatalog
      .filter(hasNoCostOffer)
      .filter((item) => getStreamingProviders(item).some((provider) =>
        myPlatforms.includes(normalizePlatformName(provider.name))
      ));
    // Téléréalité, talk-shows, infos : jamais recommandés.
    const unseen = availableCatalog.filter((item) => item.statut !== 'vu' && !isShowTv(item));
    // Même moteur que « Ce soir » : vos goûts (par rapport à votre moyenne)
    // + une note TMDB fiable. Une seule façon de juger un film dans l'app.
    const byMatch = (a, b) => b.scores.matchTotal - a.scores.matchTotal;
    // Chaque titre n'apparaît qu'une fois sur l'accueil : une rangée ne reprend
    // jamais un titre déjà montré plus haut.
    const shown = new Set();
    const take = (items, limit = 12, sorter = byMatch) => {
      // Une seule fois la même saga par rangée (pas 4 « Apocalypse » d'affilée).
      const sagas = new Set();
      const saga = (item) => String(item.titre || '').toLowerCase().split(/\s*(?:[:,(–]|\s-\s|…)\s*/)[0].trim();
      // Et pas plus de 3 documentaires ou dessins animés par rangée.
      const capped = { documentaire: 0, animation: 0 };
      const picked = [...items].sort(sorter).filter((item) => {
        if (shown.has(item.id) || sagas.has(saga(item))) return false;
        const kind = ['documentaire', 'animation'].find((genre) => (item.genres || []).some((g) => g.toLowerCase() === genre));
        if (kind && capped[kind] >= 3) return false;
        if (kind) capped[kind] += 1;
        sagas.add(saga(item));
        return true;
      }).slice(0, limit);
      picked.forEach((item) => shown.add(item.id));
      // Pourquoi on le propose, en une ligne sous la carte.
      return picked.map((item) => ({
        ...item,
        why: item.statut === 'vu' ? null : isWanted(item) ? 'Vous aviez envie de le voir' : whyFor(item, tasteProfile)
      }));
    };
    // Découverte : très bien noté par le public, dans des genres que vous
    // regardez peu (goût proche du neutre), jamais ce qui ressemble à ce que
    // vous n'aimez pas. Une rangée sur dix, pas tout l'accueil.
    const discovery = unseen.filter((item) => {
      if (isWanted(item) || isFlop(item) || publicNote(item) < 70) return false;
      const taste = tasteScore(item, tasteProfile);
      return taste > -2 && taste < 3;
    });
    const genreMatch = (keywords) => unseen.filter((item) =>
      (item.genres || []).some((genre) => keywords.some((keyword) => genre.toLowerCase().includes(keyword)))
    );
    const currentYear = new Date().getFullYear();

    return [
      { title: 'Vous aviez envie de les voir', items: take(unseen.filter(isWanted)) },
      { title: 'Choisis pour vous', items: take(unseen, 10) },
      { title: 'Pour sortir de vos habitudes', items: take(discovery, 12, (a, b) => publicNote(b) - publicNote(a)) },
      { title: 'Nouveautés', items: take(unseen.filter((item) => Number(item.annee) >= currentYear - 1)) },
      { title: 'Comédies', items: take(unseen.filter((item) => isComedy(item, { strict: true }))) },
      { title: 'Histoires et émotions', items: take(genreMatch(['drame', 'romance', 'émotion'])) },
      { title: 'Suspense et enquêtes', items: take(genreMatch(['thriller', 'crime', 'mystère', 'policier', 'enquête'])) },
      { title: 'Aventure et imaginaire', items: take(genreMatch(['aventure', 'action', 'science-fiction', 'fantastique']).filter((item) => !(item.genres || []).some((g) => /animation|familial|kids/i.test(g)))) },
      { title: 'Séries à commencer', items: take(unseen.filter((item) => item.type === 'Série')) },
      { title: 'Films pour ce soir', items: take(unseen.filter((item) => item.type === 'Film')) },
      { title: 'Déjà vus', items: take(availableCatalog.filter((item) => item.statut === 'vu')) }
    ].filter((section) => section.items.length > 0);
  }, [enrichedCatalog, myPlatforms, tasteProfile]);

  // Compteurs du menu de statut : mêmes filtres que la grille, statut mis à part.
  const statusCounts = useMemo(() => {
    const visible = applyGlobalFilters(enrichedCatalog).filter((item) => {
      if (catalogTypeFilter !== 'ALL' && item.type !== catalogTypeFilter) return false;
      if (availabilityFilter === 'available' && !hasNoCostOffer(item)) return false;
      if (availabilityFilter === 'unchecked' && item.disponibilite?.verified) return false;
      return true;
    });
    return {
      toWatch: visible.filter((item) => item.statut === 'pas_vu').length,
      seen: visible.filter((item) => item.statut === 'vu').length
    };
  }, [enrichedCatalog, onlyMyPlatforms, myPlatforms, excludedTags, catalogTypeFilter, availabilityFilter]);

  // Mêmes filtres que l'écran ouvert par l'onglet (plateformes, exclusions,
  // dispo sans achat) : le badge annonce exactement ce qu'on va voir.
  const navCounts = useMemo(() => {
    const visible = applyGlobalFilters(enrichedCatalog).filter(hasNoCostOffer);
    return {
      films: visible.filter((item) => item.type === 'Film').length,
      toWatch: visible.filter((item) => item.statut === 'pas_vu').length
    };
  }, [enrichedCatalog, onlyMyPlatforms, myPlatforms, excludedTags]);

  const featuredItem = homepageRails[0]?.items[0] || enrichedCatalog[0] || null;

  // Marathon Marvel : les films du MCU (mot-clé TMDB 180547) dans l'ordre de sortie, sans
  // ceux déjà vus, pour arriver à jour avant Avengers: Doomsday.
  useEffect(() => {
    if (!tmdbApiKey) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const cached = sessionStorage.getItem('bebs_marvel_v2');
        if (cached) {
          setMarvelMovies(JSON.parse(cached));
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const pages = await Promise.all([1, 2, 3].map((page) =>
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${tmdbApiKey}&language=fr-FR&with_keywords=180547&without_genres=16&with_runtime.gte=80&sort_by=primary_release_date.asc&primary_release_date.lte=${today}&vote_count.gte=300&page=${page}`)
            .then((res) => (res.ok ? res.json() : { results: [] }))
            .catch(() => ({ results: [] }))
        ));
        const movies = pages.flatMap((page) => page.results || []).map((movie) => ({
          id: `tmdb-movie-${movie.id}`,
          tmdbId: movie.id,
          tmdbMediaType: 'movie',
          titre: movie.title,
          type: 'Film',
          annee: (movie.release_date || '').slice(0, 4),
          synopsis: movie.overview,
          posterUrl: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
          backdropUrl: movie.backdrop_path ? `https://image.tmdb.org/t/p/w1280${movie.backdrop_path}` : null,
          tmdbVote: movie.vote_average,
          tmdbVoteCount: movie.vote_count,
          genres: [],
          statut: 'pas_vu',
          noteMalo: null,
          noteMomo: null
        }));
        if (cancelled) return;
        sessionStorage.setItem('bebs_marvel_v2', JSON.stringify(movies));
        setMarvelMovies(movies);
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [tmdbApiKey]);

  const marvelRail = useMemo(() => {
    const seen = new Set(
      catalog.filter((item) => item.statut === 'vu').map((item) => item.titre.toLowerCase().trim())
    );
    const seenIds = new Set(catalog.filter((item) => item.statut === 'vu' && item.tmdbId).map((item) => item.tmdbId));
    return marvelMovies
      .filter((movie) => !seen.has(movie.titre.toLowerCase().trim()) && !seenIds.has(movie.tmdbId))
      .map((movie) => enrichedCatalog.find((item) => item.tmdbId === movie.tmdbId && item.tmdbMediaType === 'movie') || movie)
      .slice(0, 12);
  }, [marvelMovies, catalog, enrichedCatalog]);

  const homeRails = useMemo(() => {
    if (!marvelRail.length || !homepageRails.length) return homepageRails;
    return [
      homepageRails[0],
      { title: 'Marathon Marvel avant Doomsday : la suite, dans l’ordre', items: marvelRail },
      ...homepageRails.slice(1)
    ];
  }, [homepageRails, marvelRail]);

  // « Alors, ce film ? » : le titre choisi un soir, à noter à la visite suivante.
  const tonightFollowUp = useMemo(() => {
    if (!tonightPick || Date.now() - tonightPick.at < 2 * 3600 * 1000) return null;
    const item = catalog.find((entry) => entry.id === tonightPick.id);
    if (!item || item.noteMalo || item.noteMomo) return null;
    return item;
  }, [tonightPick, catalog]);

  const dismissTonightPick = () => {
    clearTonightPick();
    setTonightPick(null);
  };

  const handleTonightFeedback = async (score) => {
    const item = tonightFollowUp;
    if (!item || score === null) return;
    const updates = {
      statut: 'vu',
      ...scoreFields('malo', score),
      ...scoreFields('momo', score)
    };
    try {
      setCatalog((prev) => {
        const next = prev.map((entry) => (entry.id === item.id ? { ...entry, ...updates } : entry));
        saveCatalogBackup(next);
        return next;
      });
      if (user && !offlineMode) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), updates);
      }
      notify(`⭐ Merci ! « ${item.titre} » : ${formatScore(score)}/10. Les prochaines idées en tiendront compte.`);
      dismissTonightPick();
    } catch (err) {
      console.error('Unable to save tonight feedback:', err);
      setCatalog((prev) => prev.map((entry) => (entry.id === item.id ? item : entry)));
      notify('Impossible d’enregistrer cet avis. Réessaie.');
    }
  };

  // « Ce soir » suit vos notes en direct : dès qu'une note change, les idées
  // affichées sont reclassées avec vos goûts à jour, et un titre que vous
  // venez de noter (donc déjà vu) disparaît.
  const ratingsKey = useMemo(
    () => catalog.map((item) => `${item.id}:${item.scoreMalo ?? item.noteMalo ?? ''}:${item.scoreMomo ?? item.noteMomo ?? ''}`).join('|'),
    [catalog]
  );
  const lastRatingsKey = useRef(ratingsKey);
  useEffect(() => {
    if (lastRatingsKey.current === ratingsKey) return;
    lastRatingsKey.current = ratingsKey;
    setQuizResults((prev) => {
      if (!prev.length) return prev;
      const byId = new Map(catalog.map((item) => [item.id, item]));
      const stillUnseen = prev.filter((result) => {
        const inCatalog = byId.get(result.id);
        return !inCatalog || (personScore(inCatalog, 'malo') === null && personScore(inCatalog, 'momo') === null);
      });
      return pickTonight(stillUnseen, buildProfile(catalog));
    });
  }, [ratingsKey, catalog]);

  const swipeOrderRef = useRef([]);
  // Critiquer sert aussi de calibrage : les films les plus connus d'abord
  // (ceux qu'on a le plus de chances d'avoir vus), en alternant les genres
  // pour apprendre vite ce que vous aimez… et ce que vous n'aimez pas.
  const swipeQueue = useMemo(() => {
    const pending = enrichedCatalog.filter((item) => {
      const maloAnswered = Boolean(item.noteMalo || item.notSeenMaloAt);
      const momoAnswered = Boolean(item.noteMomo || item.notSeenMomoAt);
      if (voterMode === 'both') return !(maloAnswered && momoAnswered);
      if (voterMode === 'malo') return !maloAnswered;
      return !momoAnswered;
    });
    const fame = (item) => Number(item.tmdbVoteCount ?? item.vote_count ?? 0);
    // Genres + réalisateur + têtes d'affiche : deux Marvel partagent leurs
    // acteurs, ils ne se suivent donc plus.
    const tags = (item) => [
      ...(item.genres || []).slice(0, 2),
      item.realisateur,
      ...(item.casting || []).slice(0, 3),
      SUPERHERO_TITLE.test(item.titre || '') ? 'super-héros' : null,
      fame(item) >= 8000 && (item.genres || []).some((g) => /Action|Aventure|Science-Fiction|Fantastique/.test(g)) ? 'blockbuster' : null
    ].filter(Boolean);
    const byId = new Map(pending.map((item) => [item.id, item]));
    // L'ordre est figé pour la session : répondre à une carte ne rebat pas le
    // paquet, les nouveaux titres s'ajoutent à la suite.
    const kept = swipeOrderRef.current.filter((id) => byId.has(id));
    const keptSet = new Set(kept);
    const fresh = pending.filter((item) => !keptSet.has(item.id)).sort((x, y) => fame(y) - fame(x));
    const recent = kept.slice(-3).map((id) => tags(byId.get(id))).flat();
    while (fresh.length) {
      // Le plus connu qui ne partage rien avec les trois cartes précédentes ;
      // à défaut, celui qui partage le moins.
      // On ne cherche que parmi les 12 plus connus restants : sinon la
      // variété l'emporte sur la notoriété et on tombe sur des titres obscurs.
      const overlap = (item) => tags(item).filter((tag) => recent.includes(tag)).length;
      const windowSize = Math.min(12, fresh.length);
      let index = 0;
      for (let i = 1; i < windowSize; i += 1) {
        if (overlap(fresh[i]) < overlap(fresh[index])) index = i;
      }
      const [next] = fresh.splice(index, 1);
      kept.push(next.id);
      recent.push(...tags(next));
      recent.splice(0, Math.max(0, recent.length - 18));
    }
    swipeOrderRef.current = kept;
    return kept.map((id) => byId.get(id));
  }, [enrichedCatalog, voterMode]);

  const currentSwipeCard = useMemo(() => {
    if (swipeQueue.length === 0) return null;
    const unskipped = swipeQueue.filter((i) => !skippedIds.includes(i.id));
    return unskipped[0] || null;
  }, [swipeQueue, skippedIds]);

  // Carte « Critiquer » : elle occupe exactement la hauteur visible sous
  // l'en-tête, pour que les boutons restent au même endroit sans défiler.
  useEffect(() => {
    setSwipeSynopsisOpen(false);
  }, [currentSwipeCard?.id]);

  // Étape « note » : le retour du téléphone / navigateur (et Échap) revient à
  // « Vu / Pas vu » au lieu de quitter la page.
  const swipeStepRef = useRef(swipeStep);
  const ignoreNextPop = useRef(false);
  useEffect(() => {
    swipeStepRef.current = swipeStep;
  }, [swipeStep]);
  useEffect(() => {
    const onPop = () => {
      if (ignoreNextPop.current) {
        ignoreNextPop.current = false;
        return;
      }
      if (swipeStepRef.current === 'rate') setSwipeStep('ask');
    };
    const onKey = (event) => {
      if (event.key === 'Escape' && swipeStepRef.current === 'rate' && !selectedItem) leaveRateStep();
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
    };
  });

  const enterRateStep = () => {
    window.history.pushState({ bfRate: true }, '');
    setSwipeStep('rate');
  };

  const leaveRateStep = () => {
    if (window.history.state?.bfRate) {
      ignoreNextPop.current = true;
      window.history.back();
    }
    setSwipeStep('ask');
  };

  useEffect(() => {
    if (activeTab !== 'calibrate') return undefined;
    const measure = () => {
      const card = swipeCardRef.current;
      if (!card) return;
      const top = card.getBoundingClientRect().top + window.scrollY;
      // La barre d'onglets du bas (téléphone) ne doit pas cacher les boutons.
      const bottomBar = document.querySelector('.cinema-bottom-nav')?.offsetHeight || 0;
      setSwipeCardHeight(Math.max(420, Math.round(window.innerHeight - top - bottomBar - 16)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeTab, Boolean(currentSwipeCard)]);

  // interest : null (pas vu, sans avis), 'oui' (j'aimerais le voir), 'non' (pas pour moi).
  const handleMarkNotSeen = async (interest = null) => {
    if (!currentSwipeCard) return;
    const item = currentSwipeCard;
    let updates;

    const markedAt = new Date().toISOString();
    if (voterMode === 'both') {
      updates = {
        statut: item.noteMalo || item.noteMomo ? 'vu' : 'pas_vu',
        notSeenMaloAt: item.noteMalo ? null : markedAt,
        notSeenMomoAt: item.noteMomo ? null : markedAt,
        envieMalo: item.noteMalo ? null : interest,
        envieMomo: item.noteMomo ? null : interest
      };
    } else if (voterMode === 'malo') {
      updates = {
        statut: item.noteMomo ? 'vu' : 'pas_vu',
        noteMalo: null,
        notSeenMaloAt: markedAt,
        envieMalo: interest
      };
    } else {
      updates = {
        statut: item.noteMalo ? 'vu' : 'pas_vu',
        noteMomo: null,
        notSeenMomoAt: markedAt,
        envieMomo: interest
      };
    }

    setCatalog((prev) => {
      const next = prev.map((entry) => (entry.id === item.id ? { ...entry, ...updates } : entry));
      saveCatalogBackup(next);
      return next;
    });

    try {
      if (user && !offlineMode) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), updates);
      }
      setSkippedIds((prev) => [...prev, item.id]);
      setSwipeStep('ask');
      setLastReview(item);
      notify(interest === 'oui'
        ? `👀 « ${item.titre} » : envie notée, il remonte dans vos suggestions.`
        : interest === 'non'
          ? `🙅 « ${item.titre} » : pas pour vous, il disparaît de vos listes.`
          : `« ${item.titre} » marqué pas encore vu.`);
    } catch (err) {
      console.error('Unable to mark film as not seen:', err);
      setCatalog((prev) => prev.map((entry) => (entry.id === item.id ? item : entry)));
      notify('Impossible d’enregistrer « pas encore vu ». Réessaie.');
    }
  };

  const handleSwipeRate = async (score) => {
    if (!currentSwipeCard || score === null || score === undefined) return;
    const item = currentSwipeCard;
    const updates = {
      statut: 'vu',
      ...(voterMode !== 'momo' ? scoreFields('malo', score) : {}),
      ...(voterMode !== 'malo' ? scoreFields('momo', score) : {})
    };

    try {
      setCatalog((prev) => {
        const next = prev.map((x) => (x.id === item.id ? { ...x, ...updates } : x));
        saveCatalogBackup(next);
        return next;
      });
      if (user && !offlineMode) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), updates);
      }
      setLastReview(item);
      notify(`⭐ « ${item.titre} » : ${formatScore(score)}/10 (${scoreLabel(score)}).`);
    } catch (err) {
      console.error('Unable to save film rating:', err);
      setCatalog((prev) => prev.map((entry) => (entry.id === item.id ? item : entry)));
      notify('Impossible d’enregistrer cet avis. Réessaie.');
      return;
    }
    setSwipeStep('ask');
  };

  // Envie sur un titre pas vu, depuis la fiche ou le profil (null = retirer).
  const handleSetInterest = async (item, interest) => {
    const people = voterMode === 'both' ? ['Malo', 'Momo'] : [voterMode === 'malo' ? 'Malo' : 'Momo'];
    const updates = Object.fromEntries(people.map((who) => [`envie${who}`, interest]));
    setCatalog((prev) => {
      const next = prev.map((entry) => (entry.id === item.id ? { ...entry, ...updates } : entry));
      saveCatalogBackup(next);
      return next;
    });
    setSelectedItem((current) => (current && current.id === item.id ? { ...current, ...updates } : current));
    try {
      if (user && !offlineMode) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), updates);
      }
      notify(interest === 'oui'
        ? `👀 « ${item.titre} » remonte dans vos suggestions.`
        : interest === 'non'
          ? `🙅 « ${item.titre} » retiré de vos listes (retrouvable dans le profil).`
          : `« ${item.titre} » est de retour dans vos listes.`);
    } catch (err) {
      console.error('Unable to save interest:', err);
      setCatalog((prev) => prev.map((entry) => (entry.id === item.id ? item : entry)));
      notify('Impossible d’enregistrer. Réessaie.');
    }
  };

  // Annule le dernier avis donné dans « Critiquer » : remet le titre tel qu'il
  // était avant le clic et le repropose.
  const handleUndoLastReview = async () => {
    if (!lastReview) return;
    const item = lastReview;
    const restored = {
      statut: item.statut ?? 'pas_vu',
      noteMalo: item.noteMalo ?? null,
      noteMomo: item.noteMomo ?? null,
      scoreMalo: item.scoreMalo ?? null,
      scoreMomo: item.scoreMomo ?? null,
      notSeenMaloAt: item.notSeenMaloAt ?? null,
      notSeenMomoAt: item.notSeenMomoAt ?? null,
      envieMalo: item.envieMalo ?? null,
      envieMomo: item.envieMomo ?? null
    };
    setCatalog((prev) => {
      const next = prev.map((entry) => (entry.id === item.id ? { ...entry, ...restored } : entry));
      saveCatalogBackup(next);
      return next;
    });
    setSkippedIds((prev) => prev.filter((id) => id !== item.id));
    setSwipeStep('ask');
    setLastReview(null);
    try {
      if (user && !offlineMode) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), restored);
      }
      notify(`↩️ Avis annulé pour « ${item.titre} ».`);
    } catch (err) {
      console.error('Unable to undo review:', err);
      notify('Impossible d’annuler cet avis. Réessaie.');
    }
  };

  // --------------------------------------------------------------------------
  // G. EXPORT / IMPORT JSON & GÉNÉRATION ZIP COMPLET BEBS FAMILY
  // --------------------------------------------------------------------------
  const handleExportJson = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      app: 'Bebs Family',
      url: 'https://bebs-cine-family.vercel.app',
      myPlatforms,
      excludedTags,
      // Tout le catalogue, y compris les titres masqués par le seuil de qualité :
      // une sauvegarde ne doit perdre aucun avis.
      items: catalog
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bdd_bebs_family.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('📥 Fichier bdd_bebs_family.json téléchargé !');
  };

  const handleImportJson = async () => {
    try {
      const parsed = JSON.parse(jsonImportText);
      const list = Array.isArray(parsed) ? parsed : parsed.items || parsed.catalogue || [];
      if (list.length === 0) {
        notify('Aucun film trouvé dans ce JSON.');
        return;
      }
      for (const item of list) {
        const id = item.id || `import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const cleanItem = { ...item, id };

        const existing = catalog.find((entry) => entry.id === id || entry.titre?.toLowerCase() === cleanItem.titre?.toLowerCase());
        // Une fiche importée complète la fiche existante, sans jamais l'effacer :
        // seuls les champs renseignés sont repris, et un avis déjà donné l'emporte.
        let mergedItem = cleanItem;
        if (existing) {
          const provided = Object.fromEntries(
            Object.entries(cleanItem).filter(([, value]) => value !== undefined && value !== null && value !== '')
          );
          const keepExisting = (key) => existing[key] || provided[key] || existing[key] || null;
          mergedItem = {
            ...existing,
            ...provided,
            statut: existing.statut === 'vu' ? 'vu' : provided.statut || existing.statut || 'pas_vu',
            noteMalo: keepExisting('noteMalo'),
            noteMomo: keepExisting('noteMomo'),
            // Une note de 0 est une vraie note : on ne la confond pas avec « vide ».
            scoreMalo: existing.scoreMalo ?? provided.scoreMalo ?? null,
            scoreMomo: existing.scoreMomo ?? provided.scoreMomo ?? null,
            commentaire: keepExisting('commentaire') || '',
            notSeenMaloAt: keepExisting('notSeenMaloAt'),
            notSeenMomoAt: keepExisting('notSeenMomoAt'),
            envieMalo: keepExisting('envieMalo'),
            envieMomo: keepExisting('envieMomo')
          };
        }
        delete mergedItem.scores;
        mergedItem.id = existing?.id || id;

        if (user && !offlineMode) {
          await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', mergedItem.id), mergedItem);
        }
        setCatalog((prev) => {
          const exists = prev.some((p) => p.id === mergedItem.id);
          const next = exists ? prev.map((p) => (p.id === mergedItem.id ? mergedItem : p)) : [mergedItem, ...prev];
          saveCatalogBackup(next);
          return next;
        });
      }
      setJsonImportText('');
      setShowJsonImportBox(false);
      notify(`✅ ${list.length} films/séries fusionnés dans Bebs Family !`);
    } catch (err) {
      notify('JSON invalide. Vérifie le format collé.');
    }
  };


  const isCinemaHome = activeTab === 'home';

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return undefined;

    const updateParallax = () => {
      const bounds = hero.getBoundingClientRect();
      // 0 au repos, puis l'image glisse un peu moins vite que la page quand on
      // défile. Plafonné à la marge du zoom (scale 1.12 = 6 % de chaque côté)
      // pour ne jamais découvrir le haut de l'affiche.
      const maxOffset = bounds.height * 0.06;
      const offset = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 0
        : Math.min(maxOffset, Math.max(0, -bounds.top * 0.15));
      hero.style.setProperty('--hero-parallax-y', `${offset}px`);
    };

    updateParallax();
    window.addEventListener('scroll', updateParallax, { passive: true });
    return () => window.removeEventListener('scroll', updateParallax);
  }, [loading, featuredItem?.id]);

  // ============================================================================
  // 7. ÉCRAN DE CHARGEMENT CINÉMATIQUE
  // ============================================================================
  if (loading) {
    return (
      <div className="cinema-loading min-h-screen bg-[#0b0b0b] text-white" aria-busy="true">
        <header className="border-b border-white/10 bg-black/90 px-5 py-5 sm:px-8">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-6">
            <span className="cinema-wordmark text-3xl text-[#E50914]">Bebs <span className="text-white">Family</span></span>
            <div className="hidden items-center gap-8 md:flex" aria-hidden="true">
              <span className="cinema-loading__bar w-16" />
              <span className="cinema-loading__bar w-28" />
              <span className="cinema-loading__bar w-20" />
              <span className="cinema-loading__bar w-16" />
            </div>
            <span className="cinema-loading__bar w-20" />
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] px-4 pb-14 pt-5 sm:px-8">
          <div className="cinema-skeleton cinema-loading__hero rounded-xl sm:rounded-2xl" />
          {[0, 1, 2].map((row) => (
            <section key={row} className="mt-9" aria-hidden="true">
              <div className="cinema-loading__bar mb-4 h-6 w-48" />
              <div className="no-scrollbar flex gap-4 overflow-hidden">
                {[0, 1, 2, 3, 4].map((card) => (
                  <div key={card} className="cinema-skeleton aspect-video w-[78vw] max-w-[330px] shrink-0 rounded-md sm:w-[290px] lg:w-[320px]" />
                ))}
              </div>
            </section>
          ))}
        </main>
      </div>
    );
  }

  // Onglets : en haut sur grand écran, barre fixe en bas sur téléphone (le
  // menu qui défile cachait « Critiquer » et « Ma liste »).
  const NAV_TABS = [
    { id: 'home', label: 'Accueil', short: 'Accueil', icon: Home, count: null },
    { id: 'series', label: 'Séries', short: 'Séries', icon: Tv, count: null },
    { id: 'catalogue', label: 'Films', short: 'Films', icon: Film, count: navCounts.films },
    { id: 'quiz', label: 'Ce soir', short: 'Ce soir', icon: Moon, count: null },
    { id: 'calibrate', label: 'Critiquer', short: 'Critiquer', icon: Star, count: swipeQueue.length },
    { id: 'maListe', label: 'Ma liste', short: 'Ma liste', icon: Bookmark, count: navCounts.toWatch }
  ];
  const goNav = (id) => {
    setNavSection(id);
    window.scrollTo(0, 0);
    if (id === 'series') {
      setStatusFilter('ALL');
      setCatalogTypeFilter('Série');
      setSearchQuery('');
      setActiveTab('catalogue');
    } else if (id === 'catalogue') {
      setStatusFilter('ALL');
      setCatalogTypeFilter('Film');
      setSearchQuery('');
      setActiveTab('catalogue');
    } else if (id === 'maListe') {
      setStatusFilter('pas_vu');
      setCatalogTypeFilter('ALL');
      setSearchQuery('');
      setActiveTab('catalogue');
    } else {
      setActiveTab(id);
    }
  };

  // ============================================================================
  // 8. RENDU PRINCIPAL (DESIGN COCON CINÉFAMILLE : BEBS FAMILY)
  // ============================================================================
  return (
    <div
      className={`cinema-app min-h-screen selection:bg-[#E50914]/30 ${
        isCinemaHome ? 'cinema-home-view bg-[#0b0b0b] text-white' : 'cinema-interior-view bg-[#0b0b0b] text-white'
      }`}
    >
      {isOwnerDevice === false && activeTab !== 'dna_deploy' && (
        <button
          type="button"
          onClick={() => setActiveTab('dna_deploy')}
          className="bf-owner-banner"
        >
          🔒 Protégez vos notes : choisissez votre code famille
        </button>
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className="cinema-toast fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-2xl border border-[#E8DFD3] bg-[#2B2620] px-4 py-3 text-xs font-bold text-white shadow-2xl sm:text-sm">
          <Sparkles className="h-4 w-4 shrink-0 text-[#E07A5F]" />
          <span>{toast}</span>
        </div>
      )}

      {/* ====================================================================== */}
      {/* HEADER BEBS FAMILY + BARRES DE FILTRES GLOBAUX                         */}
      {/* ====================================================================== */}
      <header
        className="cinema-header sticky top-0 z-30 border-b border-white/10 bg-[#080808]/92 backdrop-blur-xl"
      >
        <div className="cinema-header__inner mx-auto max-w-[1600px] px-4 py-3 sm:px-7">
          <div className="cinema-header__bar flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setNavSection('home');
                setActiveTab('home');
              }}
              className="cinema-header__brand cinema-wordmark shrink-0 text-3xl leading-none text-[#E50914]"
              aria-label="Retour à l'accueil"
            >
              Bebs <span className="text-white">Family</span>
            </button>

            <nav className="cinema-header__nav cinema-top-nav no-scrollbar ml-2 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" aria-label="Navigation principale">
              {NAV_TABS.map((tab) => {
                const active = navSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => goNav(tab.id)}
                    className={`cinema-nav__item flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition ${
                      active
                        ? 'cinema-nav__item--active border-transparent text-white'
                        : 'border-transparent text-white/65 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-white/10 text-white/70'}`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="cinema-header__actions relative flex shrink-0 items-center gap-1 lg:ml-auto">
              <button
                type="button"
                onClick={() => {
                  setNavSection('search');
                  setStatusFilter('ALL');
                  setCatalogTypeFilter('ALL');
                  setActiveTab('catalogue');
                  window.setTimeout(() => {
                    document.querySelector('[placeholder="Rechercher un film, une série ou un acteur..."]')?.focus();
                  }, 0);
                }}
                className="cinema-icon-button"
                aria-label="Rechercher"
                title="Rechercher"
              >
                <Search className="h-5 w-5" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    setShowImportMenu((value) => !value);
                  }}
                  className="cinema-icon-button"
                  aria-label="Ajouter plusieurs films"
                  title="Ajouter des films"
                  disabled={isMassImportingTmdb}
                >
                  {isMassImportingTmdb ? <Loader2 className="h-5 w-5 animate-spin" /> : <PlusIcon className="h-5 w-5" />}
                </button>
                {showImportMenu && (
                  <div className="cinema-header-menu absolute right-0 top-12 w-48">
                    <p>Ajouter depuis TMDB</p>
                    {[50, 100, 200, 300].map((quantity) => (
                      <button
                        key={quantity}
                        type="button"
                        onClick={() => {
                          setImportQuantity(quantity);
                          setShowImportMenu(false);
                          handleMassImportFromTmdb(undefined, quantity);
                        }}
                      >
                        {quantity} titres
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        handleTasteImport(60);
                      }}
                    >
                      ❤️ Selon nos goûts (60 titres)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        setShowCustomImport(true);
                      }}
                    >
                      ✨ Import sur mesure…
                    </button>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowImportMenu(false);
                    setShowProfileMenu((value) => !value);
                  }}
                  className="cinema-profile-button"
                  aria-label="Menu profil"
                  aria-expanded={showProfileMenu}
                >
                  BF
                </button>
                {showProfileMenu && (
                  <div className="cinema-header-menu absolute right-0 top-12 w-56">
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        setNavSection('dna_deploy');
                        setActiveTab('dna_deploy');
                      }}
                    >
                      <User className="h-4 w-4" /> Profil
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        setTmdbKeyInput(tmdbApiKey);
                        setShowTmdbModal(true);
                      }}
                    >
                      <Settings className="h-4 w-4" /> Réglages
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        setShowFiltersDrawer((value) => !value);
                      }}
                    >
                      <SlidersHorizontal className="h-4 w-4" /> Filtres & abonnements
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* BARRES "MES PLATEFORMES" & "EXCLURE CE QUI NOUS SAOULE CE SOIR" */}
          {showFiltersDrawer && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-white/12 bg-black/70 p-3 shadow-2xl backdrop-blur-xl">
              {/* Ligne 1 : MES PLATEFORMES */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10px] font-black uppercase tracking-wider text-white/55">
                  MES PLATEFORMES :
                </span>
                {STREAMING_PLATFORMS.map((plat) => {
                  const active = myPlatforms.includes(plat.id);
                  return (
                    <button
                      key={plat.id}
                      onClick={() => togglePlatform(plat.id)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                        active
                          ? `${plat.bg} ${plat.text} shadow-2xs ring-2 ring-[#2B2620]/15`
                          : 'border border-white/12 bg-white/5 text-white/55 opacity-65 hover:opacity-100'
                      }`}
                    >
                      <span>{plat.label || plat.id}</span>
                    </button>
                  );
                })}

                <button
                  onClick={() => setOnlyMyPlatforms((v) => !v)}
                  className={`ml-auto rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                    onlyMyPlatforms
                      ? 'border-[#E50914] bg-[#E50914] text-white'
                      : 'border-white/12 bg-white/5 text-white/65 hover:border-[#E50914]'
                  }`}
                >
                  {onlyMyPlatforms ? '✓ Mes abonnements seulement' : 'Voir mes abonnements'}
                </button>
              </div>

              {/* Ligne 2 : EXCLURE CE QUI NOUS SAOULE CE SOIR */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <span className="mr-1 text-[10px] font-black uppercase tracking-wider text-white/55">
                  À éviter ce soir :
                </span>
                {EXCLUSION_TAGS.map((tag) => {
                  const excluded = excludedTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      onClick={() => toggleExclusion(tag.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                        excluded
                          ? 'border-rose-300 bg-rose-50 text-rose-800 line-through'
                          : 'border-white/12 bg-white/5 text-white/65 hover:border-[#E50914]/50'
                      }`}
                    >
                      <span>{tag.emoji}</span>
                      <span>{tag.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        </div>
      </header>

      <nav className="cinema-bottom-nav" aria-label="Navigation">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = navSection === tab.id;
          return (
            <button key={tab.id} type="button" aria-current={active ? 'page' : undefined} className={`cinema-bottom-nav__item ${active ? 'is-active' : ''}`} onClick={() => goNav(tab.id)}>
              <span className="cinema-bottom-nav__icon">
                <Icon size={21} aria-hidden="true" />
                {tab.id === 'calibrate' && tab.count > 0 && <span className="cinema-bottom-nav__dot">{tab.count > 99 ? '99+' : tab.count}</span>}
              </span>
              <span>{tab.short}</span>
            </button>
          );
        })}
      </nav>

      {/* ====================================================================== */}
      {/* CONTENU PRINCIPAL                                                      */}
      {/* ====================================================================== */}
      <main className={`cinema-main mx-auto px-4 py-6 ${isCinemaHome ? 'max-w-screen-2xl' : 'max-w-6xl'}`}>
        {activeTab === 'home' && (
          <div className="cinema-home -mx-4 -mt-6 space-y-9 pb-10 sm:-mx-6">
            {tonightFollowUp && (
              <section className="mx-3 mt-4 rounded-xl border border-white/10 bg-[#1c1c1c] p-4 sm:mx-5 sm:p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-center gap-3">
                    {tonightFollowUp.posterUrl && (
                      <img src={tonightFollowUp.posterUrl} alt="" className="h-16 w-11 shrink-0 rounded object-cover" />
                    )}
                    <div>
                      <p className="text-base font-extrabold text-white sm:text-lg">
                        Alors, « {tonightFollowUp.titre} » ?
                      </p>
                      <p className="text-xs font-semibold text-white/60">
                        Votre avis rend les prochaines idées encore plus justes.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-full lg:w-[34rem]">
                      <ScoreButtons
                        value={null}
                        onPick={(score) => handleTonightFeedback(score)}
                        extra={(
                          <button type="button" onClick={dismissTonightPick} className="bf-score__other">
                            Pas regardé
                          </button>
                        )}
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}
            {featuredItem && (
              <section ref={heroRef} className="cinema-hero relative isolate mx-3 mt-4 flex min-h-[68svh] items-end overflow-hidden rounded-xl bg-[#181818] sm:mx-5 sm:mt-5 sm:min-h-[74svh] sm:rounded-2xl">
                {(featuredItem.backdropUrl || featuredItem.posterUrl) && (
                  <img
                    src={featuredItem.backdropUrl || featuredItem.posterUrl}
                    alt=""
                    className="cinema-hero__image absolute inset-0 -z-20 h-full w-full object-cover object-center opacity-80"
                  />
                )}
                <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#101010] via-[#101010]/75 to-transparent" />
                <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#101010] via-transparent to-[#101010]/10" />
                <div className="cinema-hero__content max-w-2xl px-5 pb-9 pt-28 sm:px-10 sm:pb-12 lg:px-14">
                  <p className="text-xs font-black uppercase tracking-[0.15em] text-[#ff555d]">
                    {featuredItem.statut === 'vu' ? 'Dans votre collection' : 'À découvrir'}
                  </p>
                  <h2 className="cinema-hero__title mt-3 text-4xl leading-none text-white sm:text-6xl">
                    {featuredItem.titre}
                  </h2>
                  <p className="mt-2 text-sm font-semibold text-white/75">
                    {(featuredItem.genres || []).slice(0, 2).join(' • ')}
                    {featuredItem.annee ? ` • ${featuredItem.annee}` : ''}
                    {featuredItem.duree ? ` • ${featuredItem.duree}` : ''}
                  </p>
                  {featuredItem.synopsis && (
                    <p className="mt-3 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
                      {featuredItem.synopsis}
                    </p>
                  )}
                  <div className="cinema-hero__actions mt-5 flex flex-wrap gap-3">
                    <button
                      onClick={() => openDetailModal(featuredItem)}
                      className="rounded-lg bg-white px-5 py-3 text-sm font-extrabold text-[#171717] transition hover:bg-white/85"
                    >
                      Voir la fiche
                    </button>
                    <button
                      onClick={() => {
                        setQuizStep(0);
                        setQuizCompleted(false);
                        setNavSection('quiz');
                        setActiveTab('quiz');
                      }}
                      className="rounded-lg bg-white/15 px-5 py-3 text-sm font-extrabold text-white backdrop-blur-sm transition hover:bg-white/25"
                    >
                      Choisir selon mon envie
                    </button>
                  </div>
                </div>
              </section>
            )}

            <div className="space-y-8 px-4 sm:px-6 lg:px-8">
              {homeRails.map((section) => (
                <CinemaRail
                  key={section.title}
                  title={section.title}
                  items={section.items}
                  onSelect={openDetailModal}
                  dark
                />
              ))}
              {homepageRails.length === 0 && (
                <div className="rounded-2xl bg-white/5 p-8 text-center text-sm text-white/70">
                  Le catalogue est vide pour le moment. Ajoutez des films pour commencer.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* ONGLET 1 : QUIZ DU SOIR (3 CHOIX -> TOP 5 TMDB) */}
        {/* ==================================================================== */}
        {activeTab === 'quiz' && (() => {
          const ALL_QUIZ_STEPS = [
            {
              key: 'format',
              title: 'Quel format préférez-vous ?',
              subtitle: 'Un film complet ou une série à commencer ?',
              options: [
                { value: 'movie', emoji: '🎬', label: 'Un film', desc: 'Une histoire complète en une soirée' },
                { value: 'tv', emoji: '📺', label: 'Une série', desc: 'Un épisode ou plus' },
                { value: 'ALL', emoji: '🍿', label: 'Les deux conviennent', desc: 'Proposez films et séries' }
              ]
            },
            {
              key: 'style',
              title: 'Quel type d’image souhaitez-vous ?',
              subtitle: 'Avec des acteurs ou en animation ?',
              options: [
                { value: 'live', emoji: '🎥', label: 'Avec des acteurs', desc: 'Films et séries en prises de vue réelles' },
                { value: 'animation', emoji: '🎨', label: 'En animation', desc: 'Animation pour tous les âges' },
                { value: 'ALL', emoji: '🍿', label: 'Les deux conviennent', desc: 'Pas de préférence' }
              ]
            },
            {
              key: 'language',
              title: 'Quelle langue préférez-vous ?',
              subtitle: 'Selon la langue d’origine du film ou de la série.',
              options: [
                { value: 'fr', emoji: '🇫🇷', label: 'Français', desc: 'Œuvres francophones' },
                { value: 'en', emoji: '🇬🇧', label: 'Anglais', desc: 'Œuvres anglophones' },
                { value: 'ALL', emoji: '🌍', label: 'Toutes les langues', desc: 'Pas de préférence' }
              ]
            },
            {
              key: 'mood',
              title: 'Vous avez envie de quoi ce soir ?',
              subtitle: 'Plusieurs envies possibles. On ne garde que des titres très bien notés.',
              options: [
                ...TONIGHT_MOODS.map(({ value, emoji, label, desc }) => ({ value, emoji, label, desc })),
                { value: 'ALL', emoji: '🎲', label: 'Surprenez-nous', desc: 'Un mélange selon vos goûts' }
              ]
            },
            {
              key: 'pace',
              title: 'Quel rythme vous convient ?',
              subtitle: 'Choisissez le rythme que vous souhaitez pour ce soir.',
              options: [
                { value: 'fast', emoji: '🚀', label: 'Dynamique', desc: 'Une histoire qui démarre vite' },
                { value: 'sunny', emoji: '☀️', label: 'Fluide', desc: 'Un rythme agréable et régulier' },
                { value: 'slow_ok', emoji: '🛋️', label: 'Calme', desc: 'Une histoire qui prend son temps' }
              ]
            },
            {
              key: 'energy',
              title: 'Quel ton recherchez-vous ?',
              subtitle: 'L’ambiance générale qui vous ferait du bien.',
              options: [
                { value: 'feelgood', emoji: '🧸', label: 'Léger et positif', desc: 'Une histoire réconfortante' },
                { value: 'human_drama', emoji: '🎭', label: 'Une histoire humaine', desc: 'Des émotions et des relations fortes' },
                { value: 'mindbending', emoji: '🤯', label: 'Une intrigue surprenante', desc: 'Des mystères et des rebondissements' }
              ]
            },
            {
              key: 'duration',
              title: 'Quelle durée maximum vous convient ?',
              subtitle: 'Une estimation pour les films ; les séries sont proposées selon leur format.',
              options: [
                { value: 'short', emoji: '⏱️', label: 'Moins de 1 h 45', desc: 'Un format court' },
                { value: 'medium', emoji: '⏳', label: 'Moins de 2 h 15', desc: 'Une durée intermédiaire' },
                { value: 'ALL', emoji: '🍿', label: 'Pas de limite', desc: 'Toutes les durées' }
              ]
            },
            {
              key: 'occasion',
              title: 'Quelle ambiance de soirée ?',
              subtitle: 'La dernière question rend la recommandation bien plus personnelle.',
              options: [
                { value: 'christmas', emoji: '🎄', label: 'Ambiance Noël', desc: 'Chaleureux, familial et lumineux' },
                { value: 'summer_friends', emoji: '☀️', label: 'Été entre potes', desc: 'Solaire, drôle et plein d’énergie' },
                { value: 'family_cocoon', emoji: '🧸', label: 'Soirée famille', desc: 'Tendre, facile et rassurant' },
                { value: 'couple', emoji: '🌙', label: 'Soirée à deux', desc: 'Romantique, intime ou émouvant' },
                { value: 'action_night', emoji: '💥', label: 'Soirée action', desc: 'Vif, spectaculaire et intense' },
                { value: 'rainy', emoji: '🌧️', label: 'Temps gris / cocooning', desc: 'Calme, contemplatif ou émouvant' }
              ]
            }
          ];

          // Les 3 questions qui comptent le plus viennent d'abord : les résultats
          // sont proposés dès la 3e, les autres servent à affiner.
          const QUICK_STEP_KEYS = ['format', 'mood', 'duration'];
          const QUICK_STEP_COUNT = QUICK_STEP_KEYS.length;
          const QUIZ_STEPS = [
            ...QUICK_STEP_KEYS.map((key) => ALL_QUIZ_STEPS.find((step) => step.key === key)),
            ...ALL_QUIZ_STEPS.filter((step) => !QUICK_STEP_KEYS.includes(step.key))
          ];
          const runTop5Query = async (answersToUse, pageNum = 1) => {
            setQuizLoading(true);
            setQuizCompleted(true);
            setQuizPage(pageNum);
            setQuizVisible(3);

            const seenTitles = new Set(
              catalog.filter((c) => c.statut === 'vu').map((c) => c.titre.toLowerCase().trim())
            );
            const seenTmdbIds = new Set(
              catalog.filter((c) => c.statut === 'vu' && c.tmdbId).map((c) => `${c.tmdbMediaType}-${c.tmdbId}`)
            );
            const moodValues = (answersToUse.mood || []).filter((value) => TONIGHT_MOOD_MAP[value]);
            const moodsToSearch = moodValues.length ? moodValues : DEFAULT_MOODS;
            const tasteProfile = buildProfile(catalog);

            // Pépite : série française très bien notée, qu'aucune notoriété ne
            // ferait remonter face aux grosses séries américaines.
            const rateCandidate = (item) => {
              const tonight = scoreTonight(item, tasteProfile, moodValues, answersToUse);
              const gem = item.type === 'Série' && String(item.originalLanguage || '').startsWith('fr') && Number(item.tmdbVote) >= 7.5;
              return { ...item, tonight: gem ? { ...tonight, total: tonight.total + 5 } : tonight };
            };

            let candidates = [];

            // 1. Recherche TMDB : une requête par envie, triée par notoriété et
            //    par popularité, avec un seuil de qualité strict.
            if (tmdbApiKey) {
              try {
                const formats = answersToUse.format?.length ? answersToUse.format : ['ALL'];
                const mediaTypes = formats.includes('ALL') ? ['movie', 'tv'] : formats;
                const providerIds = STREAMING_PLATFORMS.filter((p) => myPlatforms.includes(p.id))
                  .map((p) => p.tmdbId)
                  .join('|');
                const onlyMine = (answersToUse.availability || []).includes('my_platforms');
                const offerSearches = onlyMine
                  ? [
                      ...(providerIds ? [{ monetization: 'flatrate', providers: providerIds }] : []),
                      { monetization: 'free|ads', providers: '' }
                    ]
                  : [{ monetization: 'flatrate|free|ads', providers: '' }];
                const durations = answersToUse.duration || [];

                const queries = [];
                mediaTypes.forEach((mType) => {
                  moodsToSearch.forEach((moodValue) => {
                    const mood = TONIGHT_MOOD_MAP[moodValue];
                    const spec = mood[mType] || {};
                    const [minVote, minCount] = qualityFor([moodValue], mType);
                    offerSearches.forEach((offerSearch) => {
                      ['vote_count.desc', 'popularity.desc'].forEach((sortBy) => {
                        const params = new URLSearchParams({
                          api_key: tmdbApiKey,
                          language: 'fr-FR',
                          watch_region: 'FR',
                          sort_by: sortBy,
                          'vote_count.gte': String(minCount),
                          'vote_average.gte': String(minVote),
                          page: String(pageNum)
                        });
                        params.set(
                          mType === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte',
                          `${MINIMUM_RELEASE_YEAR}-01-01`
                        );
                        if (spec.genres) params.set('with_genres', spec.genres);
                        if (spec.keywords) params.set('with_keywords', spec.keywords);
                        const languages = answersToUse.language || [];
                        if (mood.language) params.set('with_original_language', mood.language);
                        else if (languages.length) params.set('with_original_language', languages.join('|'));
                        if (answersToUse.style?.includes('animation')) {
                          params.set('with_genres', spec.genres ? `16,${spec.genres}` : '16');
                          if (spec.without) params.set('without_genres', spec.without);
                        } else {
                          params.set('without_genres', spec.without ? `16,${spec.without}` : '16');
                        }
                        if (mType === 'movie' && durations.includes('short') && !durations.includes('medium')) {
                          params.set('with_runtime.lte', '105');
                        } else if (mType === 'movie' && durations.includes('medium') && !durations.includes('short')) {
                          params.set('with_runtime.lte', '135');
                        }
                        params.set('with_watch_monetization_types', offerSearch.monetization);
                        if (offerSearch.providers) params.set('with_watch_providers', offerSearch.providers);
                        queries.push({ mType, moodValue, url: `https://api.themoviedb.org/3/discover/${mType}?${params.toString()}` });
                      });
                    });
                  });
                });

                // Pépites françaises : séries françaises bien notées mais peu
                // connues, introuvables par notoriété (Désenchantées…).
                const languagesWanted = answersToUse.language || [];
                if (mediaTypes.includes('tv') && (!languagesWanted.length || languagesWanted.includes('fr'))) {
                  moodsToSearch.forEach((moodValue) => {
                    const spec = TONIGHT_MOOD_MAP[moodValue].tv || {};
                    const params = new URLSearchParams({
                      api_key: tmdbApiKey,
                      language: 'fr-FR',
                      watch_region: 'FR',
                      with_original_language: 'fr',
                      sort_by: 'vote_average.desc',
                      'vote_count.gte': '5',
                      'vote_average.gte': '7.5',
                      'first_air_date.gte': `${MINIMUM_RELEASE_YEAR}-01-01`,
                      with_watch_monetization_types: 'flatrate|free|ads',
                      page: String(pageNum)
                    });
                    if (spec.genres) params.set('with_genres', spec.genres);
                    if (spec.keywords) params.set('with_keywords', spec.keywords);
                    params.set('without_genres', spec.without ? `16,10764,10767,${spec.without}` : '16,10764,10767');
                    queries.push({ mType: 'tv', moodValue, url: `https://api.themoviedb.org/3/discover/tv?${params.toString()}` });
                  });
                }

                const pages = await Promise.all(queries.map(async ({ mType, moodValue, url }) => {
                  try {
                    const res = await fetch(url);
                    if (!res.ok) return [];
                    const data = await res.json();
                    return (data.results || []).slice(0, 6).map((hit) => ({ ...hit, media_type: mType, moodValue }));
                  } catch {
                    return [];
                  }
                }));

                // Chaque envie et chaque format a sa part des 40 fiches détaillées :
                // on prend les résultats à tour de rôle, requête par requête.
                const interleaved = [];
                for (let rank = 0; rank < 6; rank += 1) {
                  pages.forEach((page) => {
                    if (page[rank]) interleaved.push(page[rank]);
                  });
                }
                const hitKeys = new Set(seenTmdbIds);
                const hits = [];
                interleaved.forEach((hit) => {
                  const keyId = `${hit.media_type}-${hit.id}`;
                  const rawTitle = String(hit.media_type === 'movie' ? hit.title : hit.name || '').toLowerCase().trim();
                  if (hitKeys.has(keyId) || seenTitles.has(rawTitle)) return;
                  if (!isEligibleTmdbCandidate(hit)) return;
                  hitKeys.add(keyId);
                  hits.push(hit);
                });

                const fullItems = await Promise.all(hits.slice(0, 40).map(async (hit) => {
                  const full = await fetchFullTmdbItem(hit.id, hit.media_type, tmdbApiKey);
                  if (!full) return null;
                  // Série française sans plateforme connue de TMDB (souvent
                  // france.tv, Arte…) : on la garde, le bouton cherchera où la voir.
                  const frenchSeriesUnknown = hit.media_type === 'tv' && String(full.originalLanguage || '').startsWith('fr') && !hasNoCostOffer(full);
                  if (!frenchSeriesUnknown && !hasNoCostOffer(full)) return null;
                  if (!frenchSeriesUnknown && onlyMine && myPlatforms.length > 0) {
                    const hasMySubscription = (full.disponibilite.included || []).some((provider) =>
                      myPlatforms.some(
                        (myPlatform) => normalizePlatformName(provider.name).toLowerCase() === myPlatform.toLowerCase()
                      )
                    );
                    const hasFreeOffer =
                      (full.disponibilite.free || []).length > 0 || (full.disponibilite.ads || []).length > 0;
                    if (!hasMySubscription && !hasFreeOffer) return null;
                  }
                  if (seenTitles.has(full.titre.toLowerCase().trim())) return null;
                  const inCatalog = catalog.find((entry) => entry.tmdbId === full.tmdbId && entry.tmdbMediaType === full.tmdbMediaType);
                  // « Pas pour nous » ne revient jamais par la recherche TMDB.
                  if (inCatalog && isNotForUs(inCatalog)) return null;
                  return {
                    ...full,
                    ...(inCatalog || {}),
                    originalLanguage: full.originalLanguage,
                    tmdbVoteCount: full.tmdbVoteCount,
                    keywords: full.keywords,
                    id: inCatalog?.id || `tmdb-${hit.media_type}-${hit.id}`,
                    matchedMood: hit.moodValue,
                    statut: inCatalog?.statut || 'pas_vu',
                  };
                }));
                candidates = fullItems.filter(Boolean).filter((item) => fitsMoods(item, moodValues)).map(rateCandidate);
              } catch (err) {
                console.error('Quiz TMDB error:', err);
              }
            }

            // 2. Complément avec notre liste, avec le même seuil de qualité.
            const localFiltered = enrichedCatalog
              .filter((item) => item.statut !== 'vu')
              .filter((item) => {
                const mType = item.type === 'Série' ? 'tv' : 'movie';
                const [minVote, minCount] = qualityFor(moodValues, mType);
                // Vous avez dit en avoir envie : pas de seuil de note, votre
                // envie vaut garantie. Le reste (envie du soir, durée…) s'applique.
                if (!isWanted(item)) {
                  if (!item.tmdbVote || item.tmdbVote < minVote) return false;
                  if (item.tmdbVoteCount && item.tmdbVoteCount < minCount) return false;
                }
                const formats = answersToUse.format || [];
                if (formats.length > 0 && !formats.includes('ALL')) {
                  const formatAllowed =
                    (formats.includes('movie') && item.type === 'Film') ||
                    (formats.includes('tv') && item.type === 'Série');
                  if (!formatAllowed) return false;
                }
                const gStr = (item.genres || []).join(' ').toLowerCase();
                if (!fitsMoods(item, moodValues)) return false;
                const styles = answersToUse.style || [];
                if (styles.includes('live') && gStr.includes('animation')) return false;
                if (styles.includes('animation') && !gStr.includes('animation')) return false;
                const languages = answersToUse.language || [];
                if (languages.length > 0 && languages.includes('fr') && !languages.includes('en') && !isFrenchTitle(item)) return false;
                if (languages.length > 0 && languages.includes('en') && !languages.includes('fr') && isFrenchTitle(item)) return false;
                const durations = answersToUse.duration || [];
                if (durations.length === 1 && durations.includes('short') && item.type === 'Film' && item.dureeMin > 105) return false;
                if (durations.length === 1 && durations.includes('medium') && item.type === 'Film' && item.dureeMin > 135) return false;
                if (!hasNoCostOffer(item)) return false;
                if ((answersToUse.availability || []).includes('my_platforms') && myPlatforms.length > 0) {
                  const hasMySubscription = (item.disponibilite.included || []).some((provider) =>
                    myPlatforms.some(
                      (myPlatform) => normalizePlatformName(provider.name).toLowerCase() === myPlatform.toLowerCase()
                    )
                  );
                  const hasFreeOffer =
                    (item.disponibilite.free || []).length > 0 ||
                    (item.disponibilite.ads || []).length > 0;
                  if (!hasMySubscription && !hasFreeOffer) return false;
                }
                return true;
              })
              .map(rateCandidate);

            localFiltered.forEach((loc) => {
              if (!candidates.some((c) => c.titre.toLowerCase() === loc.titre.toLowerCase())) {
                candidates.push(loc);
              }
            });

            const unique = [];
            const seenFinal = new Set();
            candidates.forEach((c) => {
              const k = c.titre.toLowerCase().trim();
              if (!seenFinal.has(k)) {
                seenFinal.add(k);
                unique.push(c);
              }
            });

            // Les 12 premiers selon vos goûts : note AlloCiné, et on écarte les navets.
            const ranked = [...unique].sort((a, b) => b.tonight.total - a.tonight.total);
            const checked = await Promise.all(ranked.slice(0, 12).map(fetchAllocine));
            const finalPool = [...checked, ...ranked.slice(12)].filter((item) => isWanted(item) || !isFlop(item));
            const picked = pickTonight(finalPool, tasteProfile);
            setQuizResults(picked);
            // Les 3 idées montrées reculeront la prochaine fois : on varie.
            rememberShown(picked.slice(0, 3));
            setQuizLoading(false);
          };

          const handleSelectQuizOption = (stepKey, val) => {
            if (val === 'ALL') {
              setQuizAnswers((current) => ({ ...current, [stepKey]: [] }));
              return;
            }

            setQuizAnswers((current) => {
              const selected = Array.isArray(current[stepKey]) ? current[stepKey] : [];
              const nextSelected = selected.includes(val)
                ? selected.filter((entry) => entry !== val)
                : [...selected, val];
              return { ...current, [stepKey]: nextSelected };
            });
          };

          const handleNextQuizStep = () => {
            if (quizStep < QUIZ_STEPS.length - 1) {
              setQuizStep((step) => step + 1);
            } else {
              runTop5Query(quizAnswers, 1);
            }
          };

          const handleSaveQuizPickToCatalog = async (item, markSeen = false) => {
            const toSave = {
              ...item,
              statut: markSeen ? 'vu' : 'pas_vu',
              noteMalo: null,
              noteMomo: null
            };
            ['quizScore', 'scores', 'tonight', 'pickLabel', 'pickReason'].forEach((key) => delete toSave[key]);

            try {
              if (user && !offlineMode) {
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', toSave.id), toSave);
              } else {
                setCatalog((prev) => {
                  const exists = prev.some((p) => p.id === toSave.id);
                  return exists ? prev.map((p) => (p.id === toSave.id ? toSave : p)) : [toSave, ...prev];
                });
              }
              notify(`🎬 "${item.titre}" ajouté à Bebs Family !`);
              if (markSeen) openDetailModal(toSave);
            } catch {}
          };

          // « On regarde ça » : le titre rejoint la liste, la plateforme s'ouvre,
          // et l'app redemandera votre avis à la prochaine visite.
          const handleWatchTonight = async (item) => {
            const inCatalog = catalog.some((entry) => entry.id === item.id);
            if (!inCatalog) {
              const toSave = { ...item, statut: 'pas_vu', noteMalo: null, noteMomo: null };
              ['quizScore', 'scores', 'tonight', 'pickLabel', 'pickReason'].forEach((key) => delete toSave[key]);
              try {
                if (user && !offlineMode) {
                  await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', toSave.id), toSave);
                } else {
                  setCatalog((prev) => {
                    const next = prev.some((p) => p.id === toSave.id) ? prev : [toSave, ...prev];
                    saveCatalogBackup(next);
                    return next;
                  });
                }
              } catch (err) {
                console.error('Unable to save tonight pick:', err);
              }
            }
            saveTonightPick(item);
            setTonightPick(readTonightPick());
            const provider = getAvailabilityProviders(item).find((entry) =>
              myPlatforms.includes(normalizePlatformName(entry.name))
            ) || getAvailabilityProviders(item)[0];
            // Sans plateforme connue (séries françaises souvent sur france.tv),
            // on cherche sur france.tv plutôt que de ne rien ouvrir.
            window.open(getWatchUrl(provider ? normalizePlatformName(provider.name) : 'France.tv', item), '_blank', 'noopener');
            notify(`🍿 Bonne soirée avec « ${item.titre} » ! On vous demandera votre avis demain.`);
          };

          const currentStepObj = QUIZ_STEPS[quizStep];
          const progressPct = quizStep < QUICK_STEP_COUNT
            ? Math.round(((quizStep + 1) / QUICK_STEP_COUNT) * 100)
            : Math.round(((quizStep + 1 - QUICK_STEP_COUNT) / (QUIZ_STEPS.length - QUICK_STEP_COUNT)) * 100);
          const canShowResults = quizStep >= QUICK_STEP_COUNT - 1;
          const isLastQuizStep = quizStep === QUIZ_STEPS.length - 1;

          return (
            <div className="mx-auto max-w-4xl space-y-6">
              {!quizCompleted ? (
                <section className="overflow-hidden rounded-3xl border border-[#E8DFD3] bg-white p-6 shadow-xs sm:p-8">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#7A7167]">
                    <span className="inline-flex items-center gap-1.5 text-[#C85A32]">
                      <Compass className="h-4 w-4" />
                      {quizStep < QUICK_STEP_COUNT
                        ? `Choisir pour ce soir • ${quizStep + 1}/${QUICK_STEP_COUNT}`
                        : `Affiner • ${quizStep + 1 - QUICK_STEP_COUNT}/${QUIZ_STEPS.length - QUICK_STEP_COUNT}`}
                    </span>
                    <span className="text-[#3D6B52]">Des idées adaptées à vos avis</span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#F5EFE6]">
                    <div
                      className="h-full rounded-full bg-[#C85A32] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  <div className="mt-6">
                    <h2 className="text-xl font-black text-[#2B2620] sm:text-2xl">
                      {currentStepObj.title}
                    </h2>
                    <p className="mt-1 text-xs text-[#7A7167] sm:text-sm">
                      {currentStepObj.subtitle}
                    </p>

                    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {currentStepObj.options.map((opt) => {
                        const selectedValues = quizAnswers[currentStepObj.key] || [];
                        const isSelected = Array.isArray(selectedValues) && (
                          opt.value === 'ALL' ? selectedValues.length === 0 : selectedValues.includes(opt.value)
                        );
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              handleSelectQuizOption(currentStepObj.key, opt.value);
                              // Question à choix unique : on passe à la suite d'un tap
                              // (sauf là où l'on choisit entre résultats et Affiner).
                              const single = ['format', 'style', 'language', 'duration'].includes(currentStepObj.key);
                              if (single && quizStep !== QUICK_STEP_COUNT - 1 && !isLastQuizStep) {
                                window.setTimeout(() => setQuizStep((step) => step + 1), 220);
                              }
                            }}
                            className={`group flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[#C85A32] hover:shadow-md ${
                              isSelected
                                ? 'border-[#C85A32] bg-[#C85A32]/5 ring-1 ring-[#C85A32]'
                                : 'border-[#E8DFD3] bg-[#FAF6F0]/60 hover:bg-white'
                            }`}
                          >
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-2xl shadow-2xs">
                              {opt.emoji}
                            </span>
                            <div>
                              <div className="text-sm font-black text-[#2B2620] group-hover:text-[#C85A32]">
                                {opt.label}
                              </div>
                              <div className="mt-0.5 text-xs text-[#7A7167]">{opt.desc}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const skipped = { ...quizAnswers, [currentStepObj.key]: [] };
                          setQuizAnswers(skipped);
                          if (canShowResults) runTop5Query(skipped, 1);
                          else setQuizStep((step) => step + 1);
                        }}
                        className="rounded-xl border border-[#E8DFD3] px-3.5 py-2 text-xs font-bold text-[#7A7167] transition hover:border-[#C85A32] hover:text-[#C85A32]"
                      >
                        Peu importe, passer
                      </button>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {canShowResults && !isLastQuizStep && (
                          <button
                            type="button"
                            onClick={() => setQuizStep((step) => step + 1)}
                            className="rounded-xl border border-[#E8DFD3] px-4 py-2.5 text-xs font-extrabold text-[#2B2620] hover:border-[#C85A32]"
                          >
                            Affiner encore
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={canShowResults ? () => runTop5Query(quizAnswers, 1) : handleNextQuizStep}
                          className="rounded-xl bg-[#C85A32] px-5 py-2.5 text-xs font-extrabold text-white shadow-md hover:bg-[#b24d29]"
                        >
                          {canShowResults ? 'Voir les résultats' : 'Suivant'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-[#F0E9DF] pt-4">
                    <button
                      onClick={() => setQuizStep((s) => Math.max(0, s - 1))}
                      disabled={quizStep === 0}
                      className="rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] px-4 py-2 text-xs font-extrabold text-[#5C544B] disabled:opacity-40"
                    >
                      ← Étape précédente
                    </button>

                  </div>
                </section>
              ) : (
                <div className="space-y-6">
                  <div className="flex flex-col justify-between gap-3 rounded-3xl border border-[#E8DFD3] bg-white p-5 shadow-2xs sm:flex-row sm:items-center">
                    <div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#3D6B52]">
                        ✨ Des idées pour votre soirée
                      </span>
                      <h2 className="mt-0.5 text-xl font-black text-[#2B2620]">
                        Nos idées pour ce soir
                      </h2>
                      <p className="mt-0.5 text-xs font-semibold text-[#7A7167]">
                        Que des titres très bien notés, choisis d’après vos avis.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {quizStep < QUIZ_STEPS.length - 1 && (
                        <button
                          onClick={() => {
                            setQuizCompleted(false);
                            setQuizStep((step) => Math.max(QUICK_STEP_COUNT, step + 1));
                          }}
                          className="rounded-xl bg-[#C85A32] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#b24d29]"
                        >
                          Affiner ({QUIZ_STEPS.length - Math.max(QUICK_STEP_COUNT, quizStep + 1)} questions)
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setQuizCompleted(false);
                          setQuizStep(0);
                        }}
                        className="rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] px-3.5 py-2 text-xs font-extrabold text-[#2B2620] hover:border-[#C85A32]"
                      >
                        Modifier nos réponses
                      </button>
                      <button
                        onClick={() => runTop5Query(quizAnswers, quizPage + 1)}
                        disabled={quizLoading}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#C85A32] px-4 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-[#b24d29]"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        Nouvelles idées
                      </button>
                    </div>
                  </div>

                  {quizLoading ? (
                    <div className="flex flex-col items-center justify-center rounded-3xl border border-[#E8DFD3] bg-white p-14">
                      <Loader2 className="h-9 w-9 animate-spin text-[#C85A32]" />
                      <p className="mt-3 text-sm font-extrabold text-[#2B2620]">
                        Recherche de films et séries qui vous correspondent...
                      </p>
                    </div>
                  ) : quizResults.length > 0 ? (
                    <div className="space-y-4">
                      {quizResults.slice(0, quizVisible).map((item, idx) => (
                        <article
                          key={item.id}
                          className={`overflow-hidden rounded-3xl border bg-white shadow-2xs transition hover:shadow-md ${
                            idx === 0 ? 'border-2 border-[#C85A32]' : 'border-[#E8DFD3]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row">
                            <div
                              onClick={() => openDetailModal(item)}
                              className="cursor-pointer sm:w-52 shrink-0"
                            >
                              <CardPosterVisual item={item} heightClass="h-52 sm:h-full" />
                            </div>

                            <div className="flex flex-1 flex-col justify-between p-5">
                              <div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span
                                    className={`rounded-full px-3 py-0.5 text-xs font-black ${
                                      idx === 0
                                        ? 'bg-[#C85A32] text-white'
                                        : 'border border-[#E8DFD3] bg-[#FAF6F0] text-[#2B2620]'
                                    }`}
                                  >
                                    {item.pickLabel === 'La valeur sûre' ? '🏆 ' : item.pickLabel === 'Pile vos goûts' ? '❤️ ' : item.pickLabel === 'Le pari' ? '🎲 ' : ''}
                                    {item.pickLabel || `Idée n° ${idx + 1}`}
                                  </span>

                                  {item.tmdbVote ? (
                                    <span className="rounded-xl bg-[#3D6B52]/10 px-2.5 py-1 text-xs font-bold text-[#315742]">
                                      ★ {Number(item.tmdbVote).toFixed(1).replace('.', ',')}
                                    </span>
                                  ) : null}
                                </div>

                                <h3
                                  onClick={() => openDetailModal(item)}
                                  className="mt-2 cursor-pointer text-xl font-black text-[#2B2620] hover:text-[#C85A32]"
                                >
                                  {item.titre}
                                </h3>
                                <p className="text-xs font-semibold text-[#7A7167]">
                                  {item.type} • {item.annee} • {item.duree} • Réal. {item.realisateur}
                                </p>

                                {item.pickReason && (
                                  <p className="mt-2 text-sm font-bold text-[#C85A32]">
                                    {item.pickReason}
                                  </p>
                                )}

                                <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-[#5C544B]">
                                  {item.synopsis}
                                </p>
                              </div>

                              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#F0E9DF] pt-3">
                                <button
                                  onClick={() => handleWatchTonight(item)}
                                  className="rounded-xl bg-[#C85A32] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#b24d29]"
                                >
                                  ▶ On regarde ça ce soir
                                </button>
                                <button
                                  onClick={() => openDetailModal(item)}
                                  className="rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] px-3.5 py-2 text-xs font-bold text-[#2B2620] hover:border-[#C85A32]"
                                >
                                  En savoir plus
                                </button>
                                <button
                                  onClick={() => handleSaveQuizPickToCatalog(item, false)}
                                  className="rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] px-3.5 py-2 text-xs font-bold text-[#2B2620] hover:border-[#C85A32]"
                                >
                                  + Ajouter à notre liste
                                </button>
                                <button
                                  onClick={() => handleSaveQuizPickToCatalog(item, true)}
                                  className="rounded-xl border border-[#3D6B52]/30 bg-[#3D6B52]/10 px-3.5 py-2 text-xs font-extrabold text-[#3D6B52] hover:bg-[#3D6B52]/20"
                                >
                                  Déjà vu ? Donner mon avis
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      ))}
                      <div className="flex justify-center pt-2">
                        {quizVisible < quizResults.length ? (
                          <button
                            onClick={() => setQuizVisible((count) => count + 3)}
                            className="rounded-xl border border-[#E8DFD3] bg-white px-5 py-2.5 text-sm font-extrabold text-[#2B2620] hover:border-[#C85A32]"
                          >
                            Voir 3 autres idées
                          </button>
                        ) : (
                          <button
                            onClick={() => runTop5Query(quizAnswers, quizPage + 1)}
                            className="rounded-xl border border-[#E8DFD3] bg-white px-5 py-2.5 text-sm font-extrabold text-[#2B2620] hover:border-[#C85A32]"
                          >
                            Chercher de nouvelles idées
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-3xl border border-[#E8DFD3] bg-white p-10 text-center">
                      <p className="text-sm font-bold text-[#5C544B]">
                        Aucune idée trouvée pour ces choix. Essayez une autre ambiance ou vérifiez vos abonnements dans les filtres.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* ==================================================================== */}
        {/* ONGLET 2 : 🎬 EXPLORER & CATALOGUE                                   */}
        {/* ==================================================================== */}
        {activeTab === 'catalogue' && (
          <div className="space-y-6">
            <section className="cinema-catalog-filters rounded-xl border border-white/10 bg-[#151515] p-4 shadow-2xs sm:p-5">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="relative md:col-span-8">
                  <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#7A7167]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un film, une série ou un acteur..."
                    className="w-full rounded-2xl border border-[#E8DFD3] bg-[#FAF6F0] py-2.5 pl-10 pr-4 text-xs font-semibold text-[#2B2620] placeholder-[#7A7167] focus:border-[#C85A32] focus:bg-white focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="md:col-span-4">
                  <select
                    aria-label="Filtrer par statut"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#202020] px-3.5 py-3 text-sm font-bold text-white focus:border-[#E50914] focus:outline-none"
                  >
                    <option value="ALL">
                      {catalogTypeFilter === 'Série' ? 'Toutes les séries' : catalogTypeFilter === 'Film' ? 'Tous les films' : 'Tous les films & séries'}
                    </option>
                    <option value="pas_vu">À voir ({statusCounts.toWatch})</option>
                    <option value="vu">Déjà vus ({statusCounts.seen})</option>
                    <option value="coups_de_coeur">Nos préférés</option>
                  </select>
                </div>
              </div>
              <div className="cinema-platform-filters mt-4" aria-label="Filtrer par plateforme">
                <span className="cinema-platform-filters__label">Mes plateformes</span>
                <button
                  type="button"
                  aria-pressed={platformFilters.length === 0}
                  onClick={() => setPlatformFilters([])}
                  className={`cinema-platform-filter ${platformFilters.length === 0 ? 'is-active' : ''}`}
                >
                  Toutes
                </button>
                {platformFilterRows.mine.map(({ name, count, provider }) => {
                  const isSelected = platformFilters.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-label={`Filtrer par ${getPlatformLabel(name)} (${count} titres)`}
                      aria-pressed={isSelected}
                      onClick={() => setPlatformFilters((current) =>
                        current.includes(name) ? current.filter((platform) => platform !== name) : [...current, name]
                      )}
                      className={`cinema-platform-filter ${isSelected ? 'is-active' : ''}`}
                    >
                      <ProviderMark provider={provider} compact showOffer={false} />
                      <span className="cinema-platform-filter__count">{count}</span>
                    </button>
                  );
                })}
              </div>
              <details className="cinema-platform-others mt-3" open={platformFilters.some((name) => !myPlatforms.includes(name)) || undefined}>
                <summary className="cursor-pointer text-xs font-bold text-white/60">
                  Toutes les autres plateformes ({platformFilterRows.others.length})
                </summary>
                <div className="cinema-platform-filters mt-3">
                  {platformFilterRows.others.map(({ name, count, provider }) => {
                    const isSelected = platformFilters.includes(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        aria-label={`Filtrer par ${getPlatformLabel(name)} (${count} titres)`}
                        aria-pressed={isSelected}
                        onClick={() => setPlatformFilters((current) =>
                          current.includes(name) ? current.filter((platform) => platform !== name) : [...current, name]
                        )}
                        className={`cinema-platform-filter ${isSelected ? 'is-active' : ''} ${count === 0 ? 'is-empty' : ''}`}
                      >
                        <ProviderMark provider={provider} compact showOffer={false} />
                        <span className="cinema-platform-filter__count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </details>
              <details className="mt-3 border-t border-white/10 pt-3">
                <summary className="cursor-pointer text-xs font-bold text-white/60">Plus de filtres</summary>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    aria-label="Filtrer par disponibilité"
                    value={availabilityFilter}
                    onChange={(event) => setAvailabilityFilter(event.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#202020] px-3.5 py-3 text-sm font-bold text-white focus:border-[#E50914] focus:outline-none"
                  >
                    <option value="available">Disponibles sans achat à l’unité</option>
                    <option value="ALL">Toutes les disponibilités</option>
                    <option value="unchecked">Offres à vérifier</option>
                  </select>
                  <select
                    aria-label="Trier le catalogue"
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#202020] px-3.5 py-3 text-sm font-bold text-white focus:border-[#E50914] focus:outline-none"
                  >
                    <option value="unseen">Pas encore vus d’abord</option>
                    <option value="match">Nos meilleures idées</option>
                    <option value="popularity">Les mieux notés</option>
                  </select>
                </div>
              </details>
            </section>

            {/* Recherche dans le catalogue complet */}
            {tmdbApiKey && searchQuery.trim().length >= 2 && (
                <section className="rounded-xl border border-white/10 bg-[#151515] p-4 shadow-2xs sm:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-white">
                    Résultats pour « {searchQuery.trim()} »
                  </span>
                  {isSearchingTmdb && <Loader2 className="h-4 w-4 animate-spin text-[#3D6B52]" />}
                </div>

                {tmdbSearchResults.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {tmdbSearchResults.map((r) => {
                      const title = r.media_type === 'movie' ? r.title : r.name;
                      const date = r.media_type === 'movie' ? r.release_date : r.first_air_date;
                      const year = date ? date.slice(0, 4) : '';
                      const poster = r.posterUrl || (r.poster_path
                        ? `https://image.tmdb.org/t/p/w300${r.poster_path}`
                        : null);

                      return (
                        <div
                          key={`${r.media_type}-${r.id}`}
                          className="flex flex-col justify-between overflow-hidden rounded-lg border border-white/10 bg-[#1b1b1b]"
                        >
                          <div>
                            {poster ? (
                              <img src={poster} alt={title} className="h-44 w-full object-cover" />
                            ) : (
                              <div className="flex h-44 items-center justify-center bg-[#EFE8DD] text-[#7A7167]">
                                <Film className="h-8 w-8" />
                              </div>
                            )}
                            <div className="p-3">
                              <span className="text-[10px] font-extrabold uppercase text-white/55">
                                {r.media_type === 'movie' ? 'Film' : 'Série'} {year && `• ${year}`}
                              </span>
                              <h4 className="mt-0.5 line-clamp-1 text-sm font-black text-[#2B2620]">
                                {title}
                              </h4>
                              <p className="mt-1 line-clamp-2 text-[11px] text-[#5C544B]">
                                {r.overview || 'Aucun synopsis disponible.'}
                              </p>
                              {r.searchWhere && (
                                <p className={`mt-3 inline-block rounded px-2 py-1 text-[11px] font-bold ${
                                  r.searchWhere.tone === 'ok' ? 'bg-[#1f3d2a] text-[#7ee2a0]'
                                    : r.searchWhere.tone === 'warn' ? 'bg-[#3d331f] text-[#f2c66d]'
                                    : 'bg-white/10 text-white/60'
                                }`}>
                                  {r.searchWhere.text}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="border-t border-white/10 p-2.5">
                            <button
                              onClick={() => handleImportSingleTmdb(r)}
                              disabled={importingId === r.id}
                              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-[#E50914] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#b20710] disabled:opacity-60"
                            >
                              {importingId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}
                              Voir la fiche
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  !isSearchingTmdb && (
                    <p className="text-xs text-[#7A7167]">Aucun titre trouvé.</p>
                  )
                )}
              </section>
            )}

            {/* GRILLE DU CATALOGUE */}
            <div className="flex items-end justify-between gap-3">
              <h2 className="text-lg font-black text-white">
                {platformFilters.length > 0
                  ? `${statusFilter === 'pas_vu' ? 'À voir' : 'Disponible'} sur ${platformFilters.map(getPlatformLabel).join(', ')}`
                  : catalogTypeFilter === 'Série'
                  ? 'Séries disponibles'
                  : catalogTypeFilter === 'Film'
                    ? 'Films disponibles'
                    : statusFilter === 'pas_vu'
                      ? 'À voir sur vos plateformes'
                      : availabilityFilter === 'available'
                        ? 'Disponibles sur vos plateformes'
                        : 'Catalogue'}
              </h2>
              <span className="text-xs font-bold text-white/55">{catalogueList.length} titres</span>
            </div>
            {catalogueList.length > 0 ? (
            <div className="cinema-catalog-grid grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {catalogueList.map((item) => (
                <article
                  key={item.id}
                  onClick={() => openDetailModal(item)}
                  className="group flex cursor-pointer flex-col justify-between overflow-hidden rounded-3xl border border-[#E8DFD3] bg-white shadow-2xs transition hover:border-[#C85A32] hover:shadow-md"
                >
                  <div>
                    <CardPosterVisual item={item} heightClass="h-48" />
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            item.statut === 'vu'
                              ? 'bg-[#3D6B52]/15 text-[#3D6B52]'
                              : 'bg-[#C85A32]/15 text-[#C85A32]'
                          }`}
                        >
                          {item.statut === 'vu' ? 'Déjà vu' : 'À voir'}
                        </span>
                        <span className="text-xs font-bold text-[#3D6B52]">
                          Selon vos avis
                        </span>
                      </div>

                      <h4 className="mt-1.5 text-base font-black text-[#2B2620] group-hover:text-[#C85A32]">
                        {item.titre}
                      </h4>
                      <p className="text-[11px] font-semibold text-[#7A7167]">
                        {item.type} • {item.annee} • {item.duree}
                      </p>

                    </div>
                  </div>

                  <div className="border-t border-[#F0E9DF] bg-[#FAF6F0]/70 px-4 py-2.5">
                    {item.statut === 'vu' ? (
                      <div className="flex flex-wrap gap-1">
                        <ScoreBadge item={item} who="malo" prefix="Malo" />
                        <ScoreBadge item={item} who="momo" prefix="Momo" />
                      </div>
                    ) : (
                      <span className="text-[11px] font-bold text-[#7A7167] group-hover:text-[#C85A32]">
                        Ouvrir la fiche →
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/5 p-8 text-center text-sm text-white/65">
                Aucun titre ne correspond à ces filtres. Essaie une autre plateforme ou affiche toutes les disponibilités.
              </div>
            )}
          </div>
        )}

        {/* ==================================================================== */}
        {/* ONGLET 3 : ⚡ CALIBRATION 1-CLIC                                     */}
        {/* ==================================================================== */}
        {activeTab === 'calibrate' && (
          <div className="mx-auto -mt-2 max-w-2xl space-y-3 sm:mt-0 sm:space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E8DFD3] bg-white p-1.5 shadow-2xs sm:rounded-3xl sm:p-3">
              <span className="hidden pl-2 text-xs font-black uppercase tracking-wider text-[#7A7167] sm:inline">
                Qui donne son avis ?
              </span>
              <div className="grid w-full grid-cols-3 gap-1.5 rounded-xl bg-[#FAF6F0] p-1 sm:w-auto">
                {[
                  { id: 'both', label: 'Malo & Momo', icon: Users },
                  { id: 'malo', label: 'Malo seul', icon: User },
                  { id: 'momo', label: 'Momo seule', icon: Heart }
                ].map((v) => {
                  const Icon = v.icon;
                  const active = voterMode === v.id;
                  return (
                    <button
                      key={v.id}
                      onClick={() => {
                        setVoterMode(v.id);
                        try { localStorage.setItem('bebs_family_voter_mode', v.id); } catch {}
                        setSwipeStep('ask');
                        setSkippedIds([]);
                        setLastReview(null);
                      }}
                      className={`flex min-h-[40px] items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-[11px] font-extrabold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                        active
                          ? 'bg-[#C85A32] text-white shadow-2xs'
                          : 'text-[#5C544B] hover:text-[#2B2620]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{v.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>


            {currentSwipeCard ? (
              <SwipeCard
                ref={swipeCardRef}
                key={currentSwipeCard.id}
                disabled={swipeStep !== 'ask'}
                keep={['right']}
                onSwipe={(dir) => {
                  if (dir === 'right') enterRateStep();
                  else if (dir === 'up') handleMarkNotSeen('oui');
                  else if (dir === 'down') handleMarkNotSeen('non');
                  else handleMarkNotSeen(null);
                }}
                style={swipeCardHeight ? { minHeight: `${swipeCardHeight}px` } : undefined}
                className="bf-swipe-card flex flex-col overflow-hidden rounded-3xl border border-[#E8DFD3] bg-white shadow-lg"
              >
                <div className="relative min-h-[96px] flex-1 overflow-hidden bg-[#181818]">
                  {(currentSwipeCard.backdropUrl || currentSwipeCard.posterUrl) && (
                    <img
                      src={currentSwipeCard.backdropUrl || currentSwipeCard.posterUrl}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover object-top"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-transparent to-[#000000]/20" />
                  <span className="absolute left-3 top-3 rounded-full bg-[#000000]/70 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#ffffff]">
                    {currentSwipeCard.type}
                  </span>
                  {lastReview && (
                    <button
                      type="button"
                      onClick={handleUndoLastReview}
                      className="absolute right-3 top-3 max-w-[70%] truncate rounded-full bg-[#000000]/70 px-3 py-1 text-[11px] font-bold text-[#ffffff] backdrop-blur-sm hover:bg-[#000000]/90"
                    >
                      ↩ Annuler l’avis sur « {lastReview.titre} »
                    </button>
                  )}
                </div>

                <div className="shrink-0 px-5 pt-4 sm:px-7">
                  <span className="text-xs font-bold text-[#7A7167]">
                    {[currentSwipeCard.type, currentSwipeCard.annee, currentSwipeCard.duree].filter(Boolean).join(' • ')}
                  </span>
                  <h2 className="mt-1 line-clamp-2 text-xl font-black leading-tight text-[#2B2620] sm:text-3xl">
                    {currentSwipeCard.titre}
                  </h2>
                  {currentSwipeCard.synopsis && (
                    <div className="mt-2">
                      <p
                        className={`text-sm leading-relaxed text-[#5C544B] ${
                          swipeSynopsisOpen ? 'max-h-40 overflow-y-auto pr-1' : 'line-clamp-2 sm:line-clamp-3'
                        }`}
                      >
                        {currentSwipeCard.synopsis}
                      </p>
                      {currentSwipeCard.synopsis.length > 140 && (
                        <button
                          type="button"
                          aria-expanded={swipeSynopsisOpen}
                          onClick={() => setSwipeSynopsisOpen((open) => !open)}
                          className="mt-1 text-xs font-extrabold text-[#C85A32] hover:underline"
                        >
                          {swipeSynopsisOpen ? 'Réduire ▴' : 'Lire la suite ▾'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-3 shrink-0 border-t border-[#F0E9DF] px-5 pb-5 pt-3 sm:px-7">
                  <div className="mb-2 flex h-5 items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-[#C85A32]">
                      {swipeStep === 'ask'
                        ? 'Vous l’avez déjà vu ?'
                        : voterMode === 'both' ? 'Votre note' : voterMode === 'malo' ? 'Note de Malo' : 'Note de Momo'}
                    </span>
                    {swipeStep !== 'ask' ? (
                      <span className="text-[11px] font-bold text-[#8a8a8a]">Un clic suffit</span>
                    ) : (
                      <span className="swipe-hint swipe-hint--touch !mt-0 text-[11px]">ou glissez → ← ↑ ↓</span>
                    )}
                  </div>
                  <div className={`bf-rate-area ${swipeStep === 'ask' ? '' : 'bf-rate-area--rate'}`}>
                    {swipeStep === 'ask' ? (
                      <div className="grid h-full grid-cols-2 grid-rows-2 gap-2">
                        {[
                          { value: 'oui', icon: '👀', label: 'Pas vu, j’aimerais', short: 'Envie de le voir' },
                          { value: 'non', icon: '🙅', label: 'Pas vu, pas pour moi', short: 'Pas pour moi' },
                          { value: null, icon: null, label: 'Pas vu, sans avis', short: 'Pas vu' }
                        ].map((choice) => (
                          <button
                            key={String(choice.value)}
                            type="button"
                            onClick={() => handleMarkNotSeen(choice.value)}
                            className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[#E8DFD3] bg-[#FAF6F0] px-3 text-sm font-extrabold text-[#2B2620] transition hover:border-[#C85A32] sm:text-base"
                          >
                            {choice.icon ? <span aria-hidden="true">{choice.icon}</span> : <ArrowRight className="h-5 w-5 text-[#7A7167]" />}
                            <span className="hidden sm:inline">{choice.label}</span>
                            <span className="sm:hidden">{choice.short}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={enterRateStep}
                          className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#C85A32] px-3 text-sm font-extrabold text-white shadow-md transition hover:bg-[#b24d29] sm:text-base"
                        >
                          <CheckCircle2 className="h-5 w-5" />
                          Déjà vu
                        </button>
                      </div>
                    ) : (
                      <>
                        <ScoreButtons
                          value={null}
                          onPick={(score) => {
                            leaveRateStep();
                            handleSwipeRate(score);
                          }}
                        />
                        <button type="button" onClick={leaveRateStep} className="bf-rate-back">
                          ← Retour
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </SwipeCard>
            ) : (
              <div className="rounded-3xl border border-[#E8DFD3] bg-white p-10 text-center">
                <Sparkles className="mx-auto h-10 w-10 text-[#C85A32]" />
                {lastReview && (
                  <button
                    type="button"
                    onClick={handleUndoLastReview}
                    className="mx-auto mt-3 block text-xs font-bold text-[#7A7167] hover:text-[#2B2620]"
                  >
                    ↩ Annuler l’avis sur « {lastReview.titre} »
                  </button>
                )}
                {swipeQueue.length > 0 ? (
                  <>
                    <h3 className="mt-3 text-lg font-black text-[#2B2620]">Vous avez vu toutes les cartes pour le moment.</h3>
                    <button
                      onClick={() => setSkippedIds([])}
                      className="mt-4 rounded-xl bg-[#C85A32] px-4 py-2.5 text-xs font-extrabold text-white"
                    >
                      Revoir les titres passés
                    </button>
                  </>
                ) : (
                  <>
                    <h3 className="mt-3 text-lg font-black text-[#2B2620]">Tous les avis sont à jour !</h3>
                    <p className="mt-1 text-xs text-[#7A7167]">
                      Plus rien à noter. Place au film du soir.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNavSection('quiz');
                          setActiveTab('quiz');
                        }}
                        className="rounded-xl bg-[#C85A32] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#b24d29]"
                      >
                        Choisir pour ce soir
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNavSection('search');
                          setStatusFilter('ALL');
                          setCatalogTypeFilter('ALL');
                          setActiveTab('catalogue');
                          window.setTimeout(() => {
                            document.querySelector('[placeholder="Rechercher un film, une série ou un acteur..."]')?.focus();
                          }, 0);
                        }}
                        className="rounded-xl border border-[#E8DFD3] px-4 py-2.5 text-xs font-extrabold text-[#2B2620] hover:border-[#C85A32]"
                      >
                        Ajouter un titre déjà vu
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================================================================== */}
        {/* ONGLET 4 : 🧬 NOTRE ADN & DÉPLOYER ZIP                               */}
        {/* ==================================================================== */}
        {activeTab === 'dna_deploy' && (
          <div className="space-y-6">
            {(() => {
              // Ce que le moteur a compris, et vos corrections.
              const genreOv = tasteOverrides.genres || {};
              const peopleOv = tasteOverrides.people || {};
              const label = (value) => (value >= 0.5 ? 'Vous adorez' : value >= 0.15 ? 'Vous aimez'
                : value <= -0.5 ? 'Pas votre truc' : value <= -0.15 ? 'Vous aimez moins' : 'Ni plus ni moins');
              const tone = (value) => (value >= 0.15 ? 'text-[#7ee2a0]' : value <= -0.15 ? 'text-[#ff8a80]' : 'text-[#a3a3a3]');
              const genres = Object.entries(tasteProfile.genres)
                .filter(([key]) => genreOv[key] || (tasteProfile.genreCount?.[key] || 0) >= 3)
                .sort((a, b) => b[1] - a[1]);
              const peopleSorted = Object.entries(tasteProfile.people).sort((a, b) => b[1] - a[1]);
              const people = [
                ...peopleSorted.filter(([, v]) => v >= 0.3).slice(0, 8),
                ...peopleSorted.filter(([, v]) => v <= -0.3).slice(-6)
              ].filter((entry, index, list) => list.findIndex((other) => other[0] === entry[0]) === index);
              Object.keys(peopleOv).forEach((name) => {
                if (!people.some(([key]) => key === name)) people.push([name, tasteProfile.people[name] ?? 0]);
              });
              const row = (kind, key, value, overrides, count) => {
                const chosen = overrides[key];
                const chip = (choice, text) => (
                  <button
                    type="button"
                    aria-pressed={chosen === choice}
                    onClick={() => setTasteOverride(kind, key, chosen === choice ? null : choice)}
                    className={`min-h-11 min-w-11 rounded-full border px-3 text-sm font-bold transition ${
                      chosen === choice
                        ? 'border-[#E50914] bg-[#E50914] text-[#ffffff]'
                        : 'border-[#3a3a3a] bg-[#242424] text-[#d4d4d4] hover:border-[#777777]'
                    }`}
                  >
                    {text}
                  </button>
                );
                return (
                  <li key={key} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold first-letter:uppercase">{key}</p>
                      <p className={`text-xs font-semibold ${tone(value)}`}>
                        {label(value)}
                        {chosen ? ' • corrigé par vous' : count ? ` • d’après ${count} titre${count > 1 ? 's' : ''}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {chip('like', '👍')}
                      {chip('dislike', '👎')}
                    </div>
                  </li>
                );
              };
              if (!tasteProfile.size) return null;
              return (
                <section className="rounded-2xl border border-[#2e2e2e] bg-[#181818] p-5 text-[#ffffff] sm:p-6">
                  <h2 className="text-xl font-black">Ce qu’on sait de vous</h2>
                  <p className="mt-1 text-sm text-[#a3a3a3]">
                    Appris de vos {tasteProfile.size} avis et envies. Pas d’accord ? Touchez 👍 ou 👎 pour corriger, touchez à nouveau pour laisser le moteur décider.
                  </p>
                  <div className="mt-4 grid gap-6 lg:grid-cols-2">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-wider text-[#a3a3a3]">Genres</h3>
                      <ul className="mt-1 divide-y divide-[#2a2a2a]">
                        {genres.map(([key, value]) => row('genres', key, value, genreOv, tasteProfile.genreCount?.[key]))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-wider text-[#a3a3a3]">Acteurs et réalisateurs</h3>
                      {people.length ? (
                        <ul className="mt-1 divide-y divide-[#2a2a2a]">
                          {people.map(([key, value]) => row('people', key, value, peopleOv, tasteProfile.peopleCount?.[key]))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-[#8a8a8a]">Il faut au moins 2 titres notés avec la même personne.</p>
                      )}
                    </div>
                  </div>
                </section>
              );
            })()}
            <section className="rounded-2xl border border-[#2e2e2e] bg-[#181818] p-5 text-[#ffffff] sm:p-6">
              <h2 className="text-xl font-black">Vos films repères</h2>
              <p className="mt-1 text-sm text-[#a3a3a3]">
                Cochez seulement ceux que vous avez vus et adorés : ils comptent comme vos autres avis pour « Ce soir ».
              </p>
              <ul className="mt-4 divide-y divide-[#2a2a2a]">
                {REFERENCE_FILMS.map((ref) => {
                  const inCatalog = findReferenceInCatalog(ref);
                  const status = referenceStatus[ref.titre]?.state;
                  const maloLoved = (personScore(inCatalog, 'malo') ?? 0) >= 8.5;
                  const momoLoved = (personScore(inCatalog, 'momo') ?? 0) >= 8.5;
                  const choice = (who, label, active) => (
                    <button
                      type="button"
                      disabled={status === 'loading' || active}
                      onClick={() => handleAddReference(ref, who)}
                      className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                        active
                          ? 'border-[#E50914] bg-[#E50914] text-[#ffffff]'
                          : 'border-[#3a3a3a] bg-[#242424] text-[#d4d4d4] hover:border-[#777777]'
                      } disabled:cursor-default`}
                    >
                      {label}
                    </button>
                  );
                  return (
                    <li key={ref.titre} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold">{ref.titre}</p>
                        <p className="text-xs text-[#8a8a8a]">
                          {ref.by} • {ref.year}
                          {status === 'loading' && ' • ajout…'}
                          {status === 'missing' && ' • introuvable sur TMDB'}
                          {status === 'error' && ' • erreur, réessayez'}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        {choice('both', '🤩 Tous les deux', maloLoved && momoLoved)}
                        {choice('malo', 'Malo', maloLoved)}
                        {choice('momo', 'Momo', momoLoved)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
            {catalog.some(isNotForUs) && (
              <section className="rounded-2xl border border-[#2e2e2e] bg-[#181818] p-5 text-[#ffffff] sm:p-6">
                <h2 className="text-xl font-black">Pas pour nous</h2>
                <p className="mt-1 text-sm text-[#a3a3a3]">
                  Masqués de vos listes. Ils apprennent au moteur ce qui ne vous attire pas. Changé d’avis ? Remettez-les.
                </p>
                <ul className="mt-4 divide-y divide-[#2a2a2a]">
                  {catalog.filter(isNotForUs).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0 truncate text-sm font-bold">{item.titre} <span className="font-normal text-[#8a8a8a]">• {item.annee}</span></span>
                      <button
                        type="button"
                        onClick={() => handleSetInterest(item, null)}
                        className="min-h-11 shrink-0 rounded-full border border-[#3a3a3a] bg-[#242424] px-4 text-xs font-bold text-[#d4d4d4] hover:border-[#777777]"
                      >
                        Remettre
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {/* Profil ADN Malo & Momo */}
            <section className="rounded-3xl border border-[#E8DFD3] bg-white p-6 shadow-2xs">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-xl font-black text-[#2B2620]">
                    Vos goûts en quelques avis
                  </h2>
                  <p className="mt-1 text-xs text-[#7A7167]">
                    Chaque vote affine les prochaines suggestions.
                  </p>
                </div>
                <span className="rounded-full bg-[#FAF6F0] px-3 py-1 text-xs font-extrabold text-[#5C544B] border border-[#E8DFD3]">
                  {profileEngine.watchedCount} titres vus
                </span>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-[#F0E9DF] bg-[#FAF6F0] p-4">
                  <div className="text-xs font-black uppercase tracking-wider text-[#3D6B52]">
                    ❤️ Vos genres préférés
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {profileEngine.topGenres.map((g) => (
                      <span
                        key={g.genre}
                        className="rounded-lg border border-[#3D6B52]/30 bg-white px-2.5 py-1 text-xs font-extrabold text-[#3D6B52]"
                      >
                        {g.genre}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-[#F0E9DF] bg-[#FAF6F0] p-4">
                  <div className="text-xs font-black uppercase tracking-wider text-[#C85A32]">
                    ⚖️ Malo & Momo
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#5C544B]">
                    Malo aime surtout <strong>{[...profileEngine.rankedGenres].sort((a, b) => b.maloAvg - a.maloAvg)[0]?.genre || 'à découvrir'}</strong>.
                    {' '}Momo aime surtout <strong>{[...profileEngine.rankedGenres].sort((a, b) => b.momoAvg - a.momoAvg)[0]?.genre || 'à découvrir'}</strong>.
                  </p>
                </div>

                <div className="rounded-2xl border border-[#F0E9DF] bg-[#FAF6F0] p-4">
                  <div className="text-xs font-black uppercase tracking-wider text-rose-700">
                    🚫 Moins appréciés
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#5C544B]">
                    {profileEngine.avoidGenres.length > 0
                      ? profileEngine.avoidGenres.map((genre) => genre.genre).join(', ')
                      : 'Les avis sont encore en train d’affiner vos goûts.'}
                  </p>
                </div>
              </div>
            </section>

            <OwnerSpaces
              user={user}
              offline={offlineMode}
              catalog={catalog}
              notify={notify}
              isOwner={isOwnerDevice}
              setIsOwner={setIsOwnerDevice}
            />

            <details className="rounded-2xl border border-[#E8DFD3] bg-white p-4">
              <summary className="cursor-pointer text-sm font-extrabold text-[#5C544B]">
                Sauvegarde et options avancées
              </summary>
              <div className="mt-4">
            <section className="rounded-3xl border border-[#E8DFD3] bg-white p-6 shadow-2xs">
              <h2 className="text-base font-black text-[#2B2620]">Sauvegarder vos avis</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#5C544B]">
                Vos {catalog.length} titres et vos notes sont synchronisés automatiquement. Ce fichier sert de copie de secours.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  onClick={handleExportJson}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-[#C85A32] px-4 py-3 text-xs font-extrabold text-white hover:bg-[#b24d29]"
                >
                  <Download className="h-4 w-4" />
                  Télécharger la sauvegarde (.json)
                </button>
                <button
                  onClick={() => setShowJsonImportBox((prev) => !prev)}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-[#E8DFD3] px-4 py-3 text-xs font-extrabold text-[#2B2620] hover:border-[#C85A32]"
                >
                  <Upload className="h-4 w-4 text-[#C85A32]" />
                  Importer une sauvegarde
                </button>
              </div>

              {showJsonImportBox && (
                <div className="mt-3 space-y-2">
                  <textarea
                    rows={4}
                    value={jsonImportText}
                    onChange={(e) => setJsonImportText(e.target.value)}
                    placeholder="Colle ici le contenu d’un fichier de sauvegarde (.json) pour fusionner ses titres..."
                    className="w-full rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] p-3 text-xs text-[#2B2620] focus:border-[#3D6B52] focus:outline-none"
                  />
                  <button
                    onClick={handleImportJson}
                    className="rounded-xl bg-[#3D6B52] px-4 py-2 text-xs font-extrabold text-white"
                  >
                    Fusionner dans Bebs Family
                  </button>
                </div>
              )}
            </section>
              </div>
            </details>
          </div>
        )}
      </main>

      {/* ====================================================================== */}
      {/* MODALE 1 : FICHE DÉTAILLÉE IMMERSIVE STYLE CINÉFAMILLE                 */}
      {/* ====================================================================== */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedItem.titre}
          className="cinema-detail-modal fixed inset-0 z-50 flex min-h-full items-start justify-center overflow-y-auto overscroll-contain bg-black/75 p-3 backdrop-blur-sm sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedItem(null);
          }}
        >
          <div className="cinema-detail-modal__panel relative my-0 w-full max-w-[860px] overflow-hidden rounded-xl bg-[#181818] text-white shadow-2xl sm:my-8">
            <button
              onClick={() => setSelectedItem(null)}
              aria-label="Fermer la fiche"
              className="cinema-detail-modal__close bf-detail-close"
            >
              <X className="h-5 w-5" />
            </button>

            {(() => {
              const availability = selectedItem.disponibilite || {};
              const noCost = availability.verified
                ? ['included', 'free', 'ads'].flatMap((category) => availability[category] || [])
                : [];
              const provider = noCost.find((entry) => myPlatforms.includes(normalizePlatformName(entry.name))) || noCost[0];
              const platformName = provider ? normalizePlatformName(provider.name) : null;
              const inCatalog = catalog.some((entry) => entry.id === selectedItem.id);
              const rating = selectedItem.allocineRating || (selectedItem.tmdbVote ? Number((selectedItem.tmdbVote / 2).toFixed(1)) : null);
              const warningLabels = { violent: 'violence', triste: 'émotion forte', complexe: 'intrigue complexe', lent: 'rythme lent', drame_conjugal: 'drame conjugal' };
              const warnings = getContentWarnings(selectedItem).map((key) => warningLabels[key]).filter(Boolean);
              const cast = selectedItem.casting || [];
              const scrollToReview = () => document.getElementById('bf-detail-review')?.scrollIntoView({ behavior: 'smooth', block: 'center' });

              return (
                <>
                  <div className="bf-detail-hero">
                    {showTrailer && selectedItem.trailerYoutubeKey ? (
                      <iframe
                        className="bf-detail-hero__media"
                        src={`https://www.youtube.com/embed/${selectedItem.trailerYoutubeKey}?autoplay=1`}
                        title={`Bande-annonce ${selectedItem.titre}`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <>
                        {selectedItem.backdropUrl || selectedItem.posterUrl ? (
                          <img src={selectedItem.backdropUrl || selectedItem.posterUrl} alt="" className="bf-detail-hero__media" />
                        ) : (
                          <div className={`bf-detail-hero__media bg-gradient-to-br ${selectedItem.palette || 'from-zinc-700 via-zinc-800 to-black'}`} />
                        )}
                        <div className="bf-detail-hero__shade" />
                        <div className="bf-detail-hero__body">
                          <span className="bf-detail-hero__kicker">
                            <span className="cinema-wordmark">Bebs</span>
                            {selectedItem.type === 'Série' ? 'Série' : 'Film'}
                          </span>
                          <h2 className="bf-detail-hero__title">{selectedItem.titre}</h2>
                          <div className="bf-detail-hero__actions">
                            {platformName ? (
                              <a
                                href={getWatchUrl(platformName, selectedItem)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bf-detail-play"
                                aria-label={`Regarder sur ${platformName}`}
                              >
                                <Play className="h-6 w-6 fill-current" />
                                <span>
                                  Lecture
                                  <small>sur {platformName}</small>
                                </span>
                              </a>
                            ) : (
                              <span className="bf-detail-play bf-detail-play--off">Offre à vérifier</span>
                            )}
                            {inCatalog ? (
                              <span className="bf-detail-round bf-detail-round--on" title="Dans votre liste" aria-label="Dans votre liste">
                                <CheckCircle2 className="h-5 w-5" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="bf-detail-round"
                                title="Ajouter à notre liste"
                                aria-label="Ajouter à notre liste"
                                onClick={() => handleImportSingleTmdb({ ...selectedItem, id: selectedItem.tmdbId, media_type: selectedItem.tmdbMediaType })}
                              >
                                <Plus className="h-5 w-5" />
                              </button>
                            )}
                            {inCatalog && (
                              <button type="button" className="bf-detail-round" title="Donner notre avis" aria-label="Donner notre avis" onClick={scrollToReview}>
                                <ThumbsUp className="h-5 w-5" />
                              </button>
                            )}
                            {selectedItem.trailerYoutubeKey && (
                              <button
                                type="button"
                                className="bf-detail-round bf-detail-round--trailer"
                                title="Bande-annonce"
                                aria-label="Voir la bande-annonce"
                                onClick={() => setShowTrailer(true)}
                              >
                                <Youtube className="h-5 w-5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="bf-detail-info">
                    <div className="bf-detail-info__main">
                      <div className="bf-detail-meta">
                        {selectedItem.annee && <span>{selectedItem.annee}</span>}
                        {selectedItem.duree && <span>{selectedItem.duree}</span>}
                        {rating && (
                          <span className="bf-detail-badge">
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            {rating}/5
                          </span>
                        )}
                        {selectedItem.statut === 'vu' && <span className="bf-detail-badge bf-detail-badge--seen">Déjà vu</span>}
                      </div>
                      {selectedItem.statut !== 'vu' && catalog.some((entry) => entry.id === selectedItem.id) && (() => {
                        const current = interestOf(selectedItem, voterMode === 'momo' ? 'momo' : 'malo');
                        const chip = (value, label) => (
                          <button
                            type="button"
                            aria-pressed={current === value}
                            onClick={() => handleSetInterest(selectedItem, current === value ? null : value)}
                            className={`min-h-11 rounded-full border px-4 text-sm font-bold transition ${
                              current === value
                                ? 'border-[#E50914] bg-[#E50914] text-[#ffffff]'
                                : 'border-[#3a3a3a] bg-[#242424] text-[#d4d4d4] hover:border-[#777777]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                        return (
                          <div className="bf-detail-meta flex flex-wrap gap-2">
                            {chip('oui', '👀 J’aimerais le voir')}
                            {chip('non', '🙅 Pas pour nous')}
                          </div>
                        );
                      })()}
                      {warnings.length > 0 && (
                        <div className="bf-detail-meta bf-detail-meta--warn">
                          <span className="bf-detail-badge">Attention</span>
                          <span>{warnings.join(', ')}</span>
                        </div>
                      )}
                      {genreLine(selectedItem) && <p className="bf-detail-tagline">{genreLine(selectedItem)}</p>}
                      {(() => {
                        // Raison recalculée avec le moteur actuel, pas celle
                        // écrite au moment de l'ajout.
                        if (selectedItem.statut === 'vu') return null;
                        const why = isWanted(selectedItem) ? 'Vous aviez envie de le voir' : whyFor(selectedItem, tasteProfile);
                        return why ? <p className="mb-2 text-sm font-bold text-[#E07A5F]">❤️ {why}</p> : null;
                      })()}
                      <p className="bf-detail-synopsis">{selectedItem.synopsis}</p>
                      {isEnrichingModal && (
                        <p className="bf-detail-loading">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Vérification des offres en France...
                        </p>
                      )}
                    </div>
                    <dl className="bf-detail-info__side">
                      {cast.length > 0 && (
                        <div>
                          <dt>Distribution :</dt>
                          <dd>{cast.slice(0, 3).join(', ')}{cast.length > 3 && <em>, plus</em>}</dd>
                        </div>
                      )}
                      {(selectedItem.genres || []).length > 0 && (
                        <div>
                          <dt>Genres :</dt>
                          <dd>{selectedItem.genres.slice(0, 3).join(', ')}</dd>
                        </div>
                      )}
                      {selectedItem.realisateur && (
                        <div>
                          <dt>{selectedItem.type === 'Série' ? 'Création :' : 'Réalisation :'}</dt>
                          <dd>{selectedItem.realisateur}</dd>
                        </div>
                      )}
                      {rating && (
                        <div>
                          <dt>Spectateurs :</dt>
                          <dd>
                            {rating}/5
                            {selectedItem.tmdbVoteCount ? ` · ${selectedItem.tmdbVoteCount.toLocaleString('fr-FR')} avis` : ''}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </>
              );
            })()}

            <div className="cinema-detail-modal__content bf-detail-content space-y-6">
              {selectedItem.type === 'Série' && (
                <div className="cinema-episodes">
                  <div className="flex items-end justify-between gap-3">
                    <h3>Épisodes</h3>
                    {episodeRows.length > 0 && <span>Saison {episodeRows[0].season}</span>}
                  </div>
                  {episodeLoading ? (
                    <p className="cinema-watch-empty">Chargement des épisodes...</p>
                  ) : episodeRows.length > 0 ? (
                    <div className="cinema-episodes__list">
                      {episodeRows.map((episode) => (
                        <article key={episode.number} className="cinema-episode">
                          <div className="cinema-episode__still">
                            {episode.still ? <img src={episode.still} alt="" loading="lazy" /> : <span>{episode.number}</span>}
                          </div>
                          <div className="cinema-episode__text">
                            <div>
                              <strong>{episode.number}. {episode.title}</strong>
                              {episode.duration && <small>{episode.duration}</small>}
                            </div>
                            <p>{episode.overview}</p>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="cinema-watch-empty">Liste des épisodes à vérifier.</p>
                  )}
                </div>
              )}

              {similarItems.length > 0 && (
                <section className="cinema-similar">
                  <div className="flex items-end justify-between gap-3">
                    <h3>Dans le même esprit</h3>
                  </div>
                  <div className="cinema-similar__rail">
                    {similarItems.map((similar) => (
                      <button
                        key={similar.id}
                        type="button"
                        onClick={() => openDetailModal(similar)}
                        className="cinema-similar__card"
                      >
                        {similar.posterUrl ? (
                          <img src={similar.posterUrl} alt={similar.titre} loading="lazy" />
                        ) : (
                          <span>{similar.titre}</span>
                        )}
                        <strong>{similar.titre}</strong>
                        {similar.tmdbVote && <small><Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {(similar.tmdbVote / 2).toFixed(1)}/5</small>}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <div className="cinema-detail-modal__offers rounded-lg border border-white/10 bg-white/5 p-4">
                <div>
                  <span className="cinema-watch-heading">
                    Où regarder
                  </span>
                  <div className="mt-3">
                    <WatchOfferList item={selectedItem} />
                  </div>
                </div>
              </div>

              <div id="bf-detail-review" className="space-y-4 rounded-2xl border border-[#C85A32]/30 bg-[#FAF6F0] p-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#C85A32]">
                  Qu’en avez-vous pensé ?
                </h4>

                <div className="grid grid-cols-1 gap-5">
                  {[
                    ['Malo', detailMaloScore, setDetailMaloScore],
                    ['Momo', detailMomoScore, setDetailMomoScore]
                  ].map(([name, value, setValue]) => (
                    <div key={name}>
                      <ScoreButtons label={name} value={value} onPick={setValue} />
                    </div>
                  ))}
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-extrabold text-[#2B2620]">
                    <MessageSquare className="h-3.5 w-3.5 text-[#C85A32]" />
                    Commentaire commun
                  </label>
                  <input
                    type="text"
                    value={detailComment}
                    onChange={(e) => setDetailComment(e.target.value)}
                    placeholder="Ex: Vu un dimanche soir, super attachant..."
                    className="w-full rounded-xl border border-[#E8DFD3] bg-white px-3 py-2 text-xs text-[#2B2620] placeholder-[#7A7167] focus:border-[#C85A32] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={handleSaveDetailModal}
                    className="rounded-xl bg-[#C85A32] px-5 py-2.5 text-xs font-extrabold text-white shadow-2xs hover:bg-[#b24d29]"
                  >
                    Enregistrer nos avis
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODALE 2 : CLÉ API OFFICIELLE TMDB                                     */}
      {/* ====================================================================== */}
      {showCustomImport && (() => {
        const chip = (active) =>
          `rounded-full border px-3 py-1.5 text-sm font-bold transition ${
            active ? 'border-[#E50914] bg-[#E50914] text-[#ffffff]' : 'border-[#3a3a3a] bg-[#242424] text-[#d4d4d4] hover:border-[#777777]'
          }`;
        const set = (patch) => setCustomImport((current) => ({ ...current, ...patch }));
        const toggleIn = (list, value) => (list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/70 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setShowCustomImport(false);
            }}
          >
            <div role="dialog" aria-modal="true" aria-label="Import sur mesure" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#2e2e2e] bg-[#181818] p-6 text-[#ffffff] shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-xl font-black">Import sur mesure</h3>
                  <p className="mt-1 text-sm text-[#a3a3a3]">Choisissez ce que vous voulez ajouter à votre liste.</p>
                </div>
                <button type="button" aria-label="Fermer" onClick={() => setShowCustomImport(false)} className="rounded-full p-1.5 text-[#a3a3a3] hover:text-[#ffffff]">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-5 space-y-5">
                <div>
                  <p className="mb-2 text-xs font-black uppercase tracking-wider text-[#a3a3a3]">Combien</p>
                  <div className="flex flex-wrap gap-2">
                    {[20, 50, 100, 200].map((quantity) => (
                      <button key={quantity} type="button" className={chip(customImport.quantity === quantity)} onClick={() => set({ quantity })}>
                        {quantity} titres
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-black uppercase tracking-wider text-[#a3a3a3]">Format</p>
                  <div className="flex flex-wrap gap-2">
                    {[['movie', '🎬 Films'], ['tv', '📺 Séries']].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={chip(customImport.formats.includes(value))}
                        onClick={() => {
                          const formats = toggleIn(customImport.formats, value);
                          set({ formats: formats.length ? formats : [value] });
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-black uppercase tracking-wider text-[#a3a3a3]">Envies <span className="normal-case tracking-normal text-[#737373]">(aucune = de tout)</span></p>
                  <div className="flex flex-wrap gap-2">
                    {TONIGHT_MOODS.map((mood) => (
                      <button key={mood.value} type="button" className={chip(customImport.moods.includes(mood.value))} onClick={() => set({ moods: toggleIn(customImport.moods, mood.value) })}>
                        {mood.emoji} {mood.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-black uppercase tracking-wider text-[#a3a3a3]">Langue d’origine</p>
                  <div className="flex flex-wrap gap-2">
                    {[['ALL', '🌍 Toutes'], ['fr', '🇫🇷 Français'], ['en', '🇬🇧 Anglais']].map(([value, label]) => (
                      <button key={value} type="button" className={chip(customImport.language === value)} onClick={() => set({ language: value })}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-black uppercase tracking-wider text-[#a3a3a3]">Priorité</p>
                  <div className="flex flex-wrap gap-2">
                    {[['top', '🏆 Les incontournables'], ['popular', '🔥 Populaires du moment'], ['recent', '🆕 Sortis ces 3 dernières années']].map(([value, label]) => (
                      <button key={value} type="button" className={chip(customImport.order === value)} onClick={() => set({ order: value })}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
                    <input type="checkbox" className="h-4 w-4 accent-[#E50914]" checked={customImport.onlyMine} onChange={(event) => set({ onlyMine: event.target.checked })} />
                    Seulement sur nos plateformes
                  </label>
                  <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
                    <input type="checkbox" className="h-4 w-4 accent-[#E50914]" checked={customImport.strict} onChange={(event) => set({ strict: event.target.checked })} />
                    Que des titres très bien notés (« jamais déçus »)
                  </label>
                  <p className="text-xs text-[#737373]">Les titres qui ressemblent à ce que vous avez noté « Pas ouf » ou « Nul » sont écartés.</p>
                </div>
              </div>

              <button
                type="button"
                disabled={isMassImportingTmdb}
                onClick={() => {
                  setShowCustomImport(false);
                  handleMassImportFromTmdb(undefined, customImport.quantity, customImport);
                }}
                className="mt-6 w-full rounded-lg bg-[#ffffff] px-5 py-3 text-sm font-extrabold text-[#141414] transition hover:bg-[#e5e5e5] disabled:opacity-50"
              >
                Ajouter {customImport.quantity} titres
              </button>
            </div>
          </div>
        );
      })()}

      {showTmdbModal && (
        <div className="cinema-settings-modal fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="cinema-settings-modal__panel w-full max-w-lg rounded-3xl border border-[#E8DFD3] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="h-5 w-5 text-[#C85A32]" />
                <h3 className="text-lg font-black text-[#2B2620]">
                  Réglages du catalogue
                </h3>
              </div>
              <button
                onClick={() => setShowTmdbModal(false)}
                className="rounded-xl p-1.5 text-[#7A7167] hover:bg-[#FAF6F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-[#3D6B52]/30 bg-[#3D6B52]/10 p-4 text-xs leading-relaxed text-[#2B2620]">
              La connexion au catalogue est déjà configurée. Modifiez cette clé uniquement si la recherche de films ne fonctionne plus.
            </div>

            <form onSubmit={handleSaveTmdbKey} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-extrabold text-[#2B2620]">
                  Clé de connexion
                </label>
                <input
                  type="password"
                  value={tmdbKeyInput}
                  onChange={(e) => setTmdbKeyInput(e.target.value)}
                  placeholder="Laisser vide pour garder la clé actuelle"
                  className="w-full rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] px-3.5 py-2.5 text-xs font-semibold text-[#2B2620] focus:border-[#C85A32] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowTmdbModal(false)}
                  className="flex-1 rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] py-2.5 text-xs font-bold text-[#5C544B]"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-[#C85A32] py-2.5 text-xs font-extrabold text-white shadow-2xs hover:bg-[#b24d29]"
                >
                  Enregistrer et actualiser
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
export { DEFAULT_TMDB_API_KEY, STREAMING_PLATFORMS, getPlatformLabel, isEligibleCatalogItem, getAvailabilityProviders, ProviderMark, WatchOfferList, getWatchUrl, hasNoCostOffer, normalizePlatformName, DEFAULT_MY_PLATFORMS };
