// Espace invité (ex. Elian & Olivia) : ouvert par un lien secret.
// Lecture seule du catalogue du propriétaire ; tous les avis, plateformes et
// ajouts de l'invité vivent sous artifacts/{appId}/spaces/{jeton}.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot, setDoc } from 'firebase/firestore';
import { Home, Search, Moon, X, ChevronLeft, Play, Plus, Check } from 'lucide-react';
import { auth, db, appId } from './firebase.js';
import { spaceDoc, spaceCol, spaceItemDoc } from './space.js';
import { ScoreButtons, formatScore, scoreColor } from './scores.jsx';
import {
  buildTasteProfile, matchScore, tasteReason, isComedy, isFlop,
  fitsMoods, scoreTonight, pickTonight, TONIGHT_MOODS
} from './tonight.js';
import {
  DEFAULT_TMDB_API_KEY, STREAMING_PLATFORMS, getPlatformLabel, isEligibleCatalogItem,
  WatchOfferList, getWatchUrl, normalizePlatformName, fetchTmdbItem
} from './App.jsx';
import './guest.css';

const IS_LOCAL = import.meta.env.DEV && new URLSearchParams(window.location.search).has('local');
const ONBOARDING_COUNT = 15;
const FREE_PLATFORMS = ['France.tv', 'Arte', 'TF1+', 'M6+'];
const PLATFORM_CHOICES = ['Netflix', 'Prime Video', 'Disney+', 'Canal+', 'Apple TV+', 'Max', 'Ciné+ OCS', 'Paramount+'];
const OWNER_REVIEW_FIELDS = [
  'statut', 'noteMalo', 'noteMomo', 'scoreMalo', 'scoreMomo', 'envieMalo', 'envieMomo',
  'notSeenMaloAt', 'notSeenMomoAt', 'commentaire', 'scores'
];

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// L'avis de l'invité remplace celui du propriétaire : A → scoreMalo, B → scoreMomo,
// pour réutiliser tel quel le moteur de recommandations.
const overlay = (item, review) => {
  const clean = { ...item };
  OWNER_REVIEW_FIELDS.forEach((field) => delete clean[field]);
  return {
    ...clean,
    statut: review?.statut === 'vu' ? 'vu' : 'pas_vu',
    scoreMalo: typeof review?.scoreA === 'number' ? review.scoreA : null,
    scoreMomo: typeof review?.scoreB === 'number' ? review.scoreB : null,
    reviewed: Boolean(review)
  };
};

const freeProviders = (item) => (item?.disponibilite?.verified
  ? ['included', 'free', 'ads']
    .flatMap((key) => item.disponibilite[key] || [])
    .map((provider) => normalizePlatformName(provider.name))
  : item?.plateformes || []);

const onPlatforms = (item, platforms) => {
  const allowed = new Set([...(platforms || []), ...FREE_PLATFORMS].map((p) => p.toLowerCase()));
  return freeProviders(item).some((name) => allowed.has(name.toLowerCase()));
};

const firstPlatform = (item, platforms) => {
  const allowed = [...(platforms || []), ...FREE_PLATFORMS].map((p) => p.toLowerCase());
  return freeProviders(item).find((name) => allowed.includes(name.toLowerCase())) || null;
};

const genreText = (item) => (item.genres || []).join(' ').toLowerCase();

// 15 titres très connus et variés : on cherche ceux qu'ils ont le plus de
// chances d'avoir vus, pour apprendre vite.
const pickOnboardingTitles = (items) => {
  const known = items
    .filter((item) => item.posterUrl)
    .sort((a, b) => (Number(b.tmdbVoteCount) || 0) - (Number(a.tmdbVoteCount) || 0)
      || (Number(b.tmdbVote) || 0) - (Number(a.tmdbVote) || 0));
  const perGenre = {};
  const picked = [];
  const count = (isSeries) => picked.filter((item) => (item.type === 'Série') === isSeries).length;
  for (const item of known) {
    if (picked.length >= ONBOARDING_COUNT) break;
    const isSeries = item.type === 'Série';
    if (count(isSeries) >= (isSeries ? 5 : ONBOARDING_COUNT - 5)) continue;
    const genre = (item.genres || ['autre'])[0];
    if ((perGenre[genre] || 0) >= 3) continue;
    perGenre[genre] = (perGenre[genre] || 0) + 1;
    picked.push(item);
  }
  // Pas assez de variété : on complète avec les plus connus restants.
  for (const item of known) {
    if (picked.length >= ONBOARDING_COUNT) break;
    if (!picked.includes(item)) picked.push(item);
  }
  return picked;
};

// ---------------------------------------------------------------------------
// Machine à écrire : les lignes s'écrivent une à une. Un tap montre tout.
function Typewriter({ lines, speed = 32, onDone, className = '' }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? lines.join('\n').length : 0));
  const full = lines.join('\n');
  const doneRef = useRef(false);
  useEffect(() => {
    doneRef.current = false;
    setShown(reducedMotion() ? full.length : 0);
  }, [full]);
  useEffect(() => {
    if (shown >= full.length) {
      if (!doneRef.current) {
        doneRef.current = true;
        onDone?.();
      }
      return undefined;
    }
    const pause = full[shown - 1] === '\n' ? 420 : /[.!?…]/.test(full[shown - 1] || '') ? 180 : speed;
    const timer = setTimeout(() => setShown((n) => n + 1), pause);
    return () => clearTimeout(timer);
  }, [shown, full, speed, onDone]);
  const text = full.slice(0, shown).split('\n');
  return (
    <div className={`gs-type ${className}`} onClick={() => setShown(full.length)} aria-live="polite">
      <span className="gs-sr">{full}</span>
      <div aria-hidden="true">
        {text.map((line, index) => (
          <p key={index} className={index === 0 ? 'gs-type__first' : ''}>
            {line}
            {index === text.length - 1 && <span className="gs-type__caret" />}
          </p>
        ))}
      </div>
    </div>
  );
}

function Avatar({ space, size = 40 }) {
  return space?.photo ? (
    <img src={space.photo} alt="" className="gs-avatar" style={{ width: size, height: size }} />
  ) : (
    <span className="gs-avatar gs-avatar--letter" style={{ width: size, height: size }}>
      {(space?.name || '?')[0]}
    </span>
  );
}

function Poster({ item, onClick, badge }) {
  return (
    <button type="button" className="gs-poster" onClick={onClick} aria-label={item.titre}>
      {item.posterUrl ? <img src={item.posterUrl} alt="" loading="lazy" /> : <span className="gs-poster__fallback">{item.titre}</span>}
      {badge}
    </button>
  );
}

function Rail({ title, items, onOpen }) {
  if (!items.length) return null;
  return (
    <section className="gs-rail">
      <h2>{title}</h2>
      <div className="gs-rail__track">
        {items.map((item) => <Poster key={item.id} item={item} onClick={() => onOpen(item)} />)}
      </div>
    </section>
  );
}

// Note d'une personne : 0 à 10, ou « Pas vu » pour celle qui ne l'a pas vu.
function PersonScore({ name, value, onPick }) {
  return (
    <ScoreButtons
      label={name}
      status={value === 'no' ? 'Pas vu' : undefined}
      value={typeof value === 'number' ? value : null}
      onPick={(score) => onPick(score === null ? undefined : score)}
      extra={(
        <button
          type="button"
          className={`bf-score__btn gs-notseen ${value === 'no' ? 'is-active' : ''}`}
          aria-pressed={value === 'no'}
          onClick={() => onPick(value === 'no' ? undefined : 'no')}
        >
          Pas vu
        </button>
      )}
    />
  );
}

// ---------------------------------------------------------------------------
export default function GuestApp({ token }) {
  const [user, setUser] = useState(null);
  const [space, setSpace] = useState(undefined);
  const [ownerItems, setOwnerItems] = useState([]);
  const [guestItems, setGuestItems] = useState([]);
  const [reviews, setReviews] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [nav, setNav] = useState({ view: 'home' });
  const [toast, setToast] = useState(null);
  const localRef = useRef(IS_LOCAL);

  // --- Connexion + données -------------------------------------------------
  useEffect(() => {
    if (localRef.current) {
      import('./data/bdd_bebs_family.json').then((mod) => {
        const data = mod.default;
        setOwnerItems(Array.isArray(data) ? data : data.items || []);
        setSpace({ name: 'Elian & Olivia', people: ['Elian', 'Olivia'], photo: '/spaces/elian-olivia.jpg' });
        setLoaded(true);
      });
      return undefined;
    }
    signInAnonymously(auth).catch(() => setSpace(null));
    return onAuthStateChanged(auth, setUser);
  }, []);

  useEffect(() => {
    if (!user || localRef.current) return undefined;
    const unsubs = [
      onSnapshot(spaceDoc(token), (snap) => setSpace(snap.exists() ? snap.data() : null), () => setSpace(null)),
      onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'bebs-family'), (snap) => {
        setOwnerItems(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
        setLoaded(true);
      }, () => setLoaded(true)),
      onSnapshot(spaceCol(token, 'reviews'), (snap) => {
        const next = {};
        snap.docs.forEach((d) => { next[d.id] = d.data(); });
        setReviews(next);
      }),
      onSnapshot(spaceCol(token, 'items'), (snap) => setGuestItems(snap.docs.map((d) => ({ ...d.data(), id: d.id }))))
    ];
    return () => unsubs.forEach((unsub) => unsub());
  }, [user, token]);

  const notify = (message) => {
    setToast(message);
    setTimeout(() => setToast((current) => (current === message ? null : current)), 2600);
  };

  const saveSpace = async (fields) => {
    setSpace((prev) => ({ ...prev, ...fields }));
    if (localRef.current) return;
    try {
      await setDoc(spaceDoc(token), fields, { merge: true });
    } catch {
      notify('Pas de connexion : réessaie dans un instant.');
    }
  };

  const saveReview = async (itemId, review) => {
    const value = { ...review, updatedAt: new Date().toISOString() };
    setReviews((prev) => ({ ...prev, [itemId]: value }));
    if (localRef.current) return;
    try {
      await setDoc(spaceItemDoc(token, 'reviews', itemId), value);
    } catch {
      notify('Avis non enregistré : vérifie ta connexion.');
    }
  };

  // --- Navigation : chaque écran est une entrée d'historique, donc le geste
  // retour du téléphone fonctionne partout.
  useEffect(() => {
    window.history.replaceState({ gs: { view: 'home' } }, '');
    const onPop = (event) => setNav(event.state?.gs || { view: 'home' });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = (next, { replace = false } = {}) => {
    window.history[replace ? 'replaceState' : 'pushState']({ gs: next }, '');
    setNav(next);
    window.scrollTo(0, 0);
  };
  const back = () => window.history.back();

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && (nav.detailId || nav.view !== 'home')) back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);

  // --- Catalogue vu par l'invité --------------------------------------------
  const catalog = useMemo(() => {
    const ownerTmdb = new Set(ownerItems.map((item) => `${item.tmdbMediaType}-${item.tmdbId}`));
    const mine = guestItems.filter((item) => !ownerTmdb.has(`${item.tmdbMediaType}-${item.tmdbId}`));
    return [...ownerItems.filter(isEligibleCatalogItem), ...mine.map((item) => ({ ...item, addedByGuest: true }))]
      .map((item) => overlay(item, reviews[item.id]));
  }, [ownerItems, guestItems, reviews]);

  const profile = useMemo(() => buildTasteProfile(catalog), [catalog]);
  const platforms = space?.platforms || [];
  const people = space?.people?.length ? space.people : ['Elian', 'Olivia'];

  const onboardingTitles = useMemo(() => {
    const ids = space?.onboardingIds;
    if (ids?.length) return ids.map((id) => catalog.find((item) => item.id === id)).filter(Boolean);
    return pickOnboardingTitles(catalog.filter((item) => !item.addedByGuest));
  }, [catalog, space?.onboardingIds]);

  const home = useMemo(() => {
    const ranked = catalog
      .filter((item) => item.statut !== 'vu' && onPlatforms(item, platforms) && !isFlop(item))
      .map((item) => ({ ...item, match: matchScore(item, profile) }))
      .sort((a, b) => b.match - a.match);
    const shown = new Set();
    const take = (list, limit = 12) => {
      const out = [];
      for (const item of list) {
        if (out.length >= limit) break;
        if (shown.has(item.id)) continue;
        shown.add(item.id);
        out.push(item);
      }
      return out;
    };
    const hero = ranked[0] || null;
    if (hero) shown.add(hero.id);
    const year = new Date().getFullYear();
    const rails = [
      ['Choisis pour vous', take(ranked, 12)],
      ['Nouveautés', take(ranked.filter((item) => Number(item.annee) >= year - 1))],
      ['Pour rire', take(ranked.filter((item) => isComedy(item)))],
      ['Suspense et enquêtes', take(ranked.filter((item) => /thriller|crime|mystère|policier/.test(genreText(item))))],
      ['Histoires et émotions', take(ranked.filter((item) => /drame|romance/.test(genreText(item))))],
      ['Aventure et imaginaire', take(ranked.filter((item) => /aventure|action|science|fantas|animation/.test(genreText(item))))],
      ['Séries à commencer', take(ranked.filter((item) => item.type === 'Série'))],
      ['Films pour ce soir', take(ranked.filter((item) => item.type !== 'Série'))],
      ['Vos ajouts', catalog.filter((item) => item.addedByGuest)],
      ['Déjà vus', catalog
        .filter((item) => item.statut === 'vu')
        .sort((a, b) => (Math.max(b.scoreMalo ?? -1, b.scoreMomo ?? -1)) - (Math.max(a.scoreMalo ?? -1, a.scoreMomo ?? -1)))
        .slice(0, 20)]
    ];
    return { hero, rails, total: ranked.length };
  }, [catalog, platforms, profile]);

  const openItem = (item) => go({ ...nav, detailId: item.id });
  const detailItem = nav.detailId ? catalog.find((item) => item.id === nav.detailId) : null;

  // --- États spéciaux ------------------------------------------------------
  if (space === null) {
    return (
      <div className="gs-root gs-center">
        <div className="gs-card gs-card--narrow">
          <h1 className="gs-title">Ce lien ne marche plus</h1>
          <p className="gs-muted">Demande un nouveau lien à la personne qui te l’a envoyé.</p>
        </div>
      </div>
    );
  }
  if (space === undefined || !loaded) {
    return <div className="gs-root gs-center"><div className="gs-spinner" aria-label="Chargement" /></div>;
  }

  // Premier lancement : intro → plateformes → 15 titres → visite.
  const needsIntro = !space.platforms;
  const needsRating = !needsIntro && !space.ratedAt;
  const needsTour = !needsIntro && !needsRating && !space.onboardedAt;

  if (needsIntro) {
    return <Intro space={space} people={people} onDone={(chosen) => saveSpace({ platforms: chosen, onboardingIds: onboardingTitles.map((item) => item.id) })} />;
  }
  if (needsRating) {
    return (
      <RateOnboarding
        titles={onboardingTitles}
        reviews={reviews}
        people={people}
        nav={nav}
        go={go}
        back={back}
        onReview={saveReview}
        onDone={() => { saveSpace({ ratedAt: new Date().toISOString() }); go({ view: 'home' }, { replace: true }); }}
      />
    );
  }
  if (needsTour) {
    const ratedCount = Object.values(reviews).filter((r) => r.statut === 'vu').length;
    return <Tour space={space} people={people} ratedCount={ratedCount} onDone={() => saveSpace({ onboardedAt: new Date().toISOString() })} />;
  }

  return (
    <div className="gs-root">
      <header className="gs-header">
        <button type="button" className="gs-brand" onClick={() => go({ view: 'home' })}>
          <span className="gs-brand__logo">Bebs</span>
        </button>
        <nav className="gs-tabs gs-tabs--top" aria-label="Navigation">
          <TabButton icon={Home} label="Accueil" active={nav.view === 'home'} onClick={() => go({ view: 'home' }, { replace: nav.view === 'home' })} />
          <TabButton icon={Moon} label="Ce soir" active={nav.view === 'tonight'} onClick={() => go({ view: 'tonight', step: 0 })} />
          <TabButton icon={Search} label="Rechercher" active={nav.view === 'search'} onClick={() => go({ view: 'search' })} />
        </nav>
        <button type="button" className="gs-me" onClick={() => go({ view: 'me' })} aria-label="Votre profil">
          <Avatar space={space} size={36} />
        </button>
      </header>

      <main className="gs-main">
        {nav.view === 'home' && (
          <HomeView space={space} home={home} profile={profile} platforms={platforms} onOpen={openItem} go={go} />
        )}
        {nav.view === 'tonight' && (
          <Tonight nav={nav} go={go} back={back} catalog={catalog} profile={profile} platforms={platforms} onOpen={openItem} />
        )}
        {nav.view === 'search' && (
          <SearchView catalog={catalog} token={token} local={localRef.current} onOpen={openItem} notify={notify} onAdded={(item) => setGuestItems((prev) => (prev.some((p) => p.id === item.id) ? prev : [...prev, item]))} />
        )}
        {nav.view === 'me' && (
          <MeView space={space} people={people} catalog={catalog} back={back} saveSpace={saveSpace} />
        )}
      </main>

      <nav className="gs-tabs gs-tabs--bottom" aria-label="Navigation">
        <TabButton icon={Home} label="Accueil" active={nav.view === 'home'} onClick={() => go({ view: 'home' }, { replace: nav.view === 'home' })} />
        <TabButton icon={Moon} label="Ce soir" active={nav.view === 'tonight'} onClick={() => go({ view: 'tonight', step: 0 })} />
        <TabButton icon={Search} label="Rechercher" active={nav.view === 'search'} onClick={() => go({ view: 'search' })} />
      </nav>

      {detailItem && (
        <Detail item={detailItem} people={people} platforms={platforms} profile={profile} back={back} onReview={saveReview} review={reviews[detailItem.id]} />
      )}
      {toast && <div className="gs-toast" role="status">{toast}</div>}
    </div>
  );
}

function TabButton({ icon: Icon, label, active, onClick }) {
  return (
    <button type="button" className={`gs-tab ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClick}>
      <Icon size={20} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
function Intro({ space, people, onDone }) {
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState(false);
  const [chosen, setChosen] = useState([]);
  const names = people.join(' & ');
  const toggle = (id) => setChosen((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

  useEffect(() => {
    const onPop = () => setStep(0);
    if (step === 1) window.history.pushState({ gs: { view: 'home' } }, '');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [step]);

  if (step === 0) {
    return (
      <div className="gs-root gs-intro">
        <div className="gs-intro__glow" aria-hidden="true" />
        <div className="gs-intro__inner">
          <div className="gs-intro__avatar"><Avatar space={space} size={132} /></div>
          <Typewriter
            className="gs-intro__text"
            onDone={() => setTyped(true)}
            lines={[
              `Salut ${names} 👋`,
              'Bienvenue dans votre ciné à vous.',
              'Ici, une seule question : qu’est-ce qu’on regarde ce soir ?',
              'Pour bien vous répondre, on doit d’abord apprendre vos goûts.',
              'Deux minutes, promis.'
            ]}
          />
          <div className={`gs-intro__cta ${typed ? 'is-visible' : ''}`}>
            <button type="button" className="gs-btn gs-btn--primary gs-btn--big" onClick={() => setStep(1)}>
              C’est parti
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="gs-root gs-onboard">
      <div className="gs-onboard__bar">
        <button type="button" className="gs-back" onClick={() => window.history.back()}><ChevronLeft size={20} /> Retour</button>
        <span className="gs-muted">Étape 1 sur 2</span>
      </div>
      <div className="gs-onboard__body">
        <h1 className="gs-title">Vous êtes abonnés à quoi ?</h1>
        <p className="gs-muted">On ne vous proposera que ce que vous pouvez regarder. France.tv, Arte, TF1+ et M6+ sont déjà inclus, c’est gratuit.</p>
        <div className="gs-platforms">
          {PLATFORM_CHOICES.map((id) => {
            const platform = STREAMING_PLATFORMS.find((p) => p.id === id);
            const active = chosen.includes(id);
            return (
              <button key={id} type="button" aria-pressed={active} className={`gs-platform ${active ? 'is-active' : ''}`} onClick={() => toggle(id)}>
                {platform?.logo && <img src={`https://image.tmdb.org/t/p/w92${platform.logo}`} alt="" />}
                <span>{getPlatformLabel(id)}</span>
                {active && <Check size={18} className="gs-platform__check" />}
              </button>
            );
          })}
        </div>
      </div>
      <div className="gs-onboard__foot">
        <button type="button" className="gs-btn gs-btn--primary gs-btn--big" onClick={() => onDone(chosen)}>
          {chosen.length ? 'Continuer' : 'Aucun abonnement, continuer'}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function RateOnboarding({ titles, reviews, people, nav, go, back, onReview, onDone }) {
  const index = nav.view === 'rate' ? nav.step : titles.findIndex((item) => !reviews[item.id]);
  const current = index >= 0 ? titles[index] : null;
  const [seen, setSeen] = useState(null);
  const [scores, setScores] = useState([undefined, undefined]);
  const advanceRef = useRef(null);

  useEffect(() => {
    if (nav.view !== 'rate') go({ view: 'rate', step: Math.max(0, index) }, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const review = current ? reviews[current.id] : null;
    setSeen(review ? review.statut === 'vu' : null);
    setScores(review?.statut === 'vu'
      ? [review.scoreA ?? (review.seenA === false ? 'no' : undefined), review.scoreB ?? (review.seenB === false ? 'no' : undefined)]
      : [undefined, undefined]);
    return () => clearTimeout(advanceRef.current);
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const finished = !current || index >= titles.length;
  useEffect(() => {
    if (finished) onDone();
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps
  if (finished) return null;

  const next = () => {
    if (index + 1 >= titles.length) onDone();
    else go({ view: 'rate', step: index + 1 });
  };

  const markNotSeen = () => {
    onReview(current.id, { statut: 'pas_vu', scoreA: null, scoreB: null });
    next();
  };

  const pick = (who, value) => {
    const updated = [...scores];
    updated[who] = value;
    setScores(updated);
    clearTimeout(advanceRef.current);
    if (updated.every((v) => v !== undefined)) {
      const nobody = updated.every((v) => v === 'no');
      onReview(current.id, nobody
        ? { statut: 'pas_vu', scoreA: null, scoreB: null }
        : {
          statut: 'vu',
          scoreA: typeof updated[0] === 'number' ? updated[0] : null,
          scoreB: typeof updated[1] === 'number' ? updated[1] : null,
          seenA: updated[0] !== 'no',
          seenB: updated[1] !== 'no'
        });
      advanceRef.current = setTimeout(next, 450);
    }
  };

  return (
    <div className="gs-root gs-onboard">
      <div className="gs-onboard__bar">
        {index > 0 ? (
          <button type="button" className="gs-back" onClick={back}><ChevronLeft size={20} /> Retour</button>
        ) : <span />}
        <span className="gs-muted">{index + 1} / {titles.length}</span>
        <button type="button" className="gs-link" onClick={next}>Passer</button>
      </div>
      <div className="gs-progress" aria-hidden="true"><span style={{ width: `${((index + 1) / titles.length) * 100}%` }} /></div>

      <div className="gs-rate" key={current.id}>
        <div className="gs-rate__poster">
          {current.posterUrl && <img src={current.posterUrl} alt="" />}
        </div>
        <div className="gs-rate__info">
          <p className="gs-kicker">{current.type} • {current.annee}</p>
          <h1 className="gs-title">{current.titre}</h1>
          {seen !== true ? (
            <>
              <p className="gs-muted">Vous l’avez vu ?</p>
              <div className="gs-rate__choices">
                <button type="button" className="gs-btn gs-btn--ghost gs-btn--big" onClick={markNotSeen}>Pas vu</button>
                <button type="button" className="gs-btn gs-btn--primary gs-btn--big" onClick={() => setSeen(true)}>Vu</button>
              </div>
            </>
          ) : (
            <div className="gs-rate__scores">
              <p className="gs-muted">Votre note sur 10</p>
              {people.slice(0, 2).map((name, who) => (
                <PersonScore key={name} name={name} value={scores[who]} onPick={(value) => pick(who, value)} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
const TOUR_STEPS = (people, ratedCount) => [
  {
    icon: '🧠',
    lines: [
      ratedCount ? `Merci ! ${ratedCount} titre${ratedCount > 1 ? 's' : ''} noté${ratedCount > 1 ? 's' : ''}.` : 'Merci !',
      'Pourquoi ces notes ?',
      'Chaque note nous dit ce que vous aimez : les genres, les acteurs, les réalisateurs.',
      `Plus vous notez, plus les idées collent à ${people.join(' & ')}.`
    ]
  },
  {
    icon: '🏠',
    lines: [
      'L’accueil, c’est pour vous.',
      'Des rangées choisies selon vos goûts, uniquement sur vos plateformes.',
      'Rien de ce que vous avez déjà vu.'
    ]
  },
  {
    icon: '🌙',
    lines: [
      'Ce soir, vous ne savez pas quoi regarder ?',
      'Trois questions : film ou série, l’envie du moment, le temps que vous avez.',
      'Et on vous donne 3 idées.'
    ]
  },
  {
    icon: '🔍',
    lines: [
      'Un titre en tête ?',
      'Cherchez-le, dites si vous l’avez vu, notez-le sur 10.',
      'Chaque note rend l’app un peu plus maligne.'
    ]
  }
];

function Tour({ space, people, ratedCount, onDone }) {
  const steps = TOUR_STEPS(people, ratedCount);
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState(false);
  useEffect(() => {
    const onPop = () => setStep((s) => Math.max(0, s - 1));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const next = () => {
    if (step + 1 >= steps.length) {
      onDone();
      return;
    }
    window.history.pushState({ gs: { view: 'home' } }, '');
    setTyped(false);
    setStep(step + 1);
  };
  const current = steps[step];
  return (
    <div className="gs-root gs-intro gs-tour">
      <div className="gs-intro__glow" aria-hidden="true" />
      <div className="gs-intro__inner" key={step}>
        <div className="gs-tour__icon" aria-hidden="true">{current.icon}</div>
        <Typewriter className="gs-intro__text" lines={current.lines} onDone={() => setTyped(true)} />
      </div>
      <div className="gs-tour__foot">
        <div className="gs-dots" aria-label={`Étape ${step + 1} sur ${steps.length}`}>
          {steps.map((_, i) => <span key={i} className={i === step ? 'is-active' : ''} />)}
        </div>
        <button type="button" className={`gs-btn gs-btn--primary gs-btn--big ${typed ? '' : 'is-waiting'}`} onClick={next}>
          {step + 1 >= steps.length ? 'Découvrir notre accueil' : 'Suivant'}
        </button>
        {step + 1 < steps.length && <button type="button" className="gs-link" onClick={onDone}>Passer la visite</button>}
      </div>
      <span className="gs-sr">{space?.name}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
function HomeView({ space, home, profile, platforms, onOpen, go }) {
  const { hero, rails } = home;
  const reason = hero ? tasteReason(hero, profile) : null;
  const platform = hero ? firstPlatform(hero, platforms) : null;
  return (
    <>
      {hero ? (
        <section className="gs-hero">
          {(hero.backdropUrl || hero.posterUrl) && <img className="gs-hero__img" src={hero.backdropUrl || hero.posterUrl} alt="" />}
          <div className="gs-hero__shade" />
          <div className="gs-hero__body">
            <p className="gs-kicker">Pour {space.name}</p>
            <h1 className="gs-hero__title">{hero.titre}</h1>
            <p className="gs-hero__meta">{[hero.type, hero.annee, hero.duree].filter(Boolean).join(' • ')}</p>
            {reason && <p className="gs-hero__reason">{reason}</p>}
            <div className="gs-hero__actions">
              {platform && (
                <a className="gs-btn gs-btn--white" href={getWatchUrl(platform, hero)} target="_blank" rel="noreferrer">
                  <Play size={18} fill="currentColor" /> Regarder sur {getPlatformLabel(platform)}
                </a>
              )}
              <button type="button" className="gs-btn gs-btn--glass" onClick={() => onOpen(hero)}>Plus d’infos</button>
            </div>
          </div>
        </section>
      ) : (
        <div className="gs-card gs-empty">
          <p>Rien à vous proposer sur vos plateformes pour l’instant.</p>
          <button type="button" className="gs-btn gs-btn--primary" onClick={() => go({ view: 'me' })}>Changer mes plateformes</button>
        </div>
      )}
      <button type="button" className="gs-tonight-cta" onClick={() => go({ view: 'tonight', step: 0 })}>
        <Moon size={22} />
        <span><strong>Ce soir, on regarde quoi ?</strong><small>3 questions, 3 idées</small></span>
      </button>
      {rails.map(([title, items]) => <Rail key={title} title={title} items={items} onOpen={onOpen} />)}
    </>
  );
}

// ---------------------------------------------------------------------------
const FORMAT_OPTIONS = [
  { value: 'film', emoji: '🎬', label: 'Un film' },
  { value: 'serie', emoji: '📺', label: 'Une série' },
  { value: 'any', emoji: '🤷', label: 'Peu importe' }
];
const TIME_OPTIONS = [
  { value: 'short', emoji: '⚡', label: 'Moins de 1h45' },
  { value: 'any', emoji: '🍿', label: 'On a le temps' }
];

function Tonight({ nav, go, back, catalog, profile, platforms, onOpen }) {
  const step = nav.step || 0;
  const answers = nav.answers || {};
  const [more, setMore] = useState(false);
  const answer = (key, value) => {
    const nextAnswers = { ...answers, [key]: value };
    let nextStep = step + 1;
    if (key === 'format' && value === 'serie') nextAnswers.time = 'any';
    if (key === 'mood' && nextAnswers.format === 'serie') nextStep = 3;
    go({ view: 'tonight', step: nextStep, answers: nextAnswers });
  };

  const results = useMemo(() => {
    if (step < 3) return [];
    const moods = answers.mood && answers.mood !== 'any' ? [answers.mood] : [];
    const candidates = catalog.filter((item) => {
      if (item.statut === 'vu' || !onPlatforms(item, platforms) || isFlop(item)) return false;
      if (answers.format === 'film' && item.type === 'Série') return false;
      if (answers.format === 'serie' && item.type !== 'Série') return false;
      if (answers.time === 'short' && item.type !== 'Série' && Number(item.dureeMin) > 105) return false;
      return fitsMoods(item, moods);
    }).map((item) => ({ ...item, tonight: scoreTonight(item, profile, moods) }));
    return candidates.length ? pickTonight(candidates, profile) : [];
  }, [step, answers, catalog, platforms, profile]);

  const questions = [
    { key: 'format', title: 'Ce soir, plutôt…', options: FORMAT_OPTIONS },
    {
      key: 'mood',
      title: 'Quelle envie ?',
      options: [...TONIGHT_MOODS.map((m) => ({ value: m.value, emoji: m.emoji, label: m.label, desc: m.desc })), { value: 'any', emoji: '🎲', label: 'Peu importe, surprenez-nous' }]
    },
    { key: 'time', title: 'Vous avez combien de temps ?', options: TIME_OPTIONS }
  ];

  if (step < 3) {
    const q = questions[step];
    return (
      <div className="gs-quiz">
        <div className="gs-onboard__bar">
          <button type="button" className="gs-back" onClick={back}><ChevronLeft size={20} /> Retour</button>
          <span className="gs-muted">Question {step + 1} sur {answers.format === 'serie' && step >= 1 ? 2 : 3}</span>
          <span />
        </div>
        <h1 className="gs-title">{q.title}</h1>
        <div className={`gs-options ${q.options.length > 4 ? 'gs-options--grid' : ''}`}>
          {q.options.map((option) => (
            <button key={option.value} type="button" className={`gs-option ${answers[q.key] === option.value ? 'is-active' : ''}`} onClick={() => answer(q.key, option.value)}>
              <span className="gs-option__emoji" aria-hidden="true">{option.emoji}</span>
              <span>
                <strong>{option.label}</strong>
                {option.desc && <small>{option.desc}</small>}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const top = results.slice(0, 3);
  const others = results.slice(3, 9);
  return (
    <div className="gs-quiz">
      <div className="gs-onboard__bar">
        <button type="button" className="gs-back" onClick={back}><ChevronLeft size={20} /> Retour</button>
        <span />
        <button type="button" className="gs-link" onClick={() => go({ view: 'tonight', step: 0 })}>Recommencer</button>
      </div>
      <h1 className="gs-title">Nos idées pour ce soir</h1>
      {!top.length && (
        <div className="gs-card gs-empty">
          <p>Rien ne colle à toutes vos réponses sur vos plateformes.</p>
          <button type="button" className="gs-btn gs-btn--primary" onClick={() => go({ view: 'tonight', step: 0 })}>Changer les réponses</button>
        </div>
      )}
      <div className="gs-picks">
        {top.map((item) => {
          const platform = firstPlatform(item, platforms);
          return (
            <article key={item.id} className="gs-pick">
              <Poster item={item} onClick={() => onOpen(item)} />
              <div className="gs-pick__body">
                {item.pickLabel && <p className="gs-kicker">{item.pickLabel}</p>}
                <h2>{item.titre}</h2>
                <p className="gs-muted">{[item.type, item.annee, item.duree].filter(Boolean).join(' • ')}</p>
                {item.pickReason && <p className="gs-pick__reason">{item.pickReason}</p>}
                <div className="gs-pick__actions">
                  {platform && (
                    <a className="gs-btn gs-btn--white gs-btn--small" href={getWatchUrl(platform, item)} target="_blank" rel="noreferrer">
                      <Play size={16} fill="currentColor" /> {getPlatformLabel(platform)}
                    </a>
                  )}
                  <button type="button" className="gs-btn gs-btn--glass gs-btn--small" onClick={() => onOpen(item)}>Infos</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {others.length > 0 && (more ? (
        <Rail title="Autres idées" items={others} onOpen={onOpen} />
      ) : (
        <button type="button" className="gs-btn gs-btn--ghost gs-more" onClick={() => setMore(true)}>Voir d’autres idées</button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
function SearchView({ catalog, token, local, onOpen, notify, onAdded }) {
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState([]);
  const [busy, setBusy] = useState(null);
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const q = query.trim().toLowerCase();
  const localHits = useMemo(() => (q.length < 2 ? [] : catalog.filter((item) => item.titre.toLowerCase().includes(q)).slice(0, 18)), [q, catalog]);

  useEffect(() => {
    if (q.length < 2) {
      setRemote([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`https://api.themoviedb.org/3/search/multi?api_key=${DEFAULT_TMDB_API_KEY}&language=fr-FR&query=${encodeURIComponent(q)}`);
        const data = await res.json();
        const known = new Set(catalog.map((item) => `${item.tmdbMediaType}-${item.tmdbId}`));
        setRemote((data.results || [])
          .filter((r) => (r.media_type === 'movie' || r.media_type === 'tv') && r.poster_path && !known.has(`${r.media_type}-${r.id}`))
          .slice(0, 12));
      } catch {
        setRemote([]);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [q, catalog]);

  const add = async (result) => {
    setBusy(result.id);
    const full = await fetchTmdbItem(DEFAULT_TMDB_API_KEY, result.id, result.media_type, { skipQuality: true });
    if (!full) {
      setBusy(null);
      notify('Impossible de récupérer ce titre.');
      return;
    }
    const id = `tmdb-${result.media_type}-${result.id}`;
    const item = { ...full, id, addedAt: new Date().toISOString(), suggestion: 'pending' };
    try {
      if (!local) await setDoc(spaceItemDoc(token, 'items', id), item);
      onAdded(item);
      notify(`« ${item.titre} » ajouté chez vous`);
      onOpen(item);
    } catch {
      notify('Ajout impossible : vérifie ta connexion.');
    }
    setBusy(null);
  };

  return (
    <div className="gs-search">
      <label className="gs-search__field">
        <Search size={20} aria-hidden="true" />
        <input ref={inputRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Un film, une série…" aria-label="Rechercher un titre" />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Effacer"><X size={18} /></button>}
      </label>
      {q.length < 2 && <p className="gs-muted gs-search__hint">Tapez au moins 2 lettres.</p>}
      {localHits.length > 0 && (
        <div className="gs-grid">
          {localHits.map((item) => (
            <Poster key={item.id} item={item} onClick={() => onOpen(item)} badge={item.statut === 'vu' ? <span className="gs-badge">Vu</span> : null} />
          ))}
        </div>
      )}
      {remote.length > 0 && (
        <>
          <h2 className="gs-subtitle">Pas encore chez vous</h2>
          <div className="gs-grid">
            {remote.map((r) => (
              <div key={`${r.media_type}-${r.id}`} className="gs-remote">
                <img src={`https://image.tmdb.org/t/p/w342${r.poster_path}`} alt="" loading="lazy" />
                <p>{r.title || r.name}</p>
                <button type="button" className="gs-btn gs-btn--white gs-btn--small" disabled={busy === r.id} onClick={() => add(r)}>
                  <Plus size={16} /> {busy === r.id ? 'Ajout…' : 'Ajouter'}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {q.length >= 2 && !localHits.length && !remote.length && <p className="gs-muted gs-search__hint">Aucun résultat.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
function MeView({ space, people, catalog, back, saveSpace }) {
  const [platforms, setPlatforms] = useState(space.platforms || []);
  const seen = catalog.filter((item) => item.statut === 'vu');
  const toggle = (id) => {
    const next = platforms.includes(id) ? platforms.filter((p) => p !== id) : [...platforms, id];
    setPlatforms(next);
    saveSpace({ platforms: next });
  };
  return (
    <div className="gs-me-view">
      <div className="gs-onboard__bar">
        <button type="button" className="gs-back" onClick={back}><ChevronLeft size={20} /> Retour</button>
      </div>
      <div className="gs-me-view__head">
        <Avatar space={space} size={88} />
        <div>
          <h1 className="gs-title">{space.name || people.join(' & ')}</h1>
          <p className="gs-muted">{seen.length} titre{seen.length > 1 ? 's' : ''} vu{seen.length > 1 ? 's' : ''} et noté{seen.length > 1 ? 's' : ''}</p>
        </div>
      </div>
      <h2 className="gs-subtitle">Vos plateformes</h2>
      <div className="gs-platforms">
        {PLATFORM_CHOICES.map((id) => {
          const platform = STREAMING_PLATFORMS.find((p) => p.id === id);
          const active = platforms.includes(id);
          return (
            <button key={id} type="button" aria-pressed={active} className={`gs-platform ${active ? 'is-active' : ''}`} onClick={() => toggle(id)}>
              {platform?.logo && <img src={`https://image.tmdb.org/t/p/w92${platform.logo}`} alt="" />}
              <span>{getPlatformLabel(id)}</span>
              {active && <Check size={18} className="gs-platform__check" />}
            </button>
          );
        })}
      </div>
      <button type="button" className="gs-link gs-me-view__tour" onClick={() => saveSpace({ onboardedAt: null })}>Revoir la visite</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
function Detail({ item, people, platforms, profile, back, onReview, review }) {
  const [rating, setRating] = useState(item.statut === 'vu');
  const scoreValue = (who) => {
    const key = who === 0 ? 'scoreA' : 'scoreB';
    const seenKey = who === 0 ? 'seenA' : 'seenB';
    if (typeof review?.[key] === 'number') return review[key];
    return review?.statut === 'vu' && review?.[seenKey] === false ? 'no' : undefined;
  };
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  useEffect(() => setRating(item.statut === 'vu'), [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (who, value) => {
    const values = [scoreValue(0), scoreValue(1)];
    values[who] = value;
    const nobody = values.every((v) => v === 'no' || v === undefined) && values.some((v) => v === 'no') && values.every((v) => v !== undefined);
    onReview(item.id, nobody
      ? { statut: 'pas_vu', scoreA: null, scoreB: null }
      : {
        statut: 'vu',
        scoreA: typeof values[0] === 'number' ? values[0] : null,
        scoreB: typeof values[1] === 'number' ? values[1] : null,
        seenA: values[0] !== 'no',
        seenB: values[1] !== 'no'
      });
  };
  const notSeen = () => {
    onReview(item.id, { statut: 'pas_vu', scoreA: null, scoreB: null });
    setRating(false);
  };
  const platform = firstPlatform(item, platforms);
  const reason = item.statut !== 'vu' ? tasteReason(item, profile) : null;

  return (
    <div className="gs-detail" role="dialog" aria-modal="true" aria-label={item.titre} onClick={back}>
      <div className="gs-detail__panel" onClick={(e) => e.stopPropagation()}>
        <div className="gs-detail__hero">
          {(item.backdropUrl || item.posterUrl) && <img src={item.backdropUrl || item.posterUrl} alt="" />}
          <div className="gs-hero__shade" />
          <button type="button" className="gs-detail__close" onClick={back} aria-label="Fermer"><X size={22} /></button>
          <div className="gs-detail__title">
            <h1>{item.titre}</h1>
            <p className="gs-hero__meta">{[item.type, item.annee, item.duree].filter(Boolean).join(' • ')}{Number(item.tmdbVote) > 0 && ` • ★ ${formatScore(item.tmdbVote)}`}</p>
          </div>
        </div>
        <div className="gs-detail__body">
          <div className="gs-hero__actions">
            {platform && (
              <a className="gs-btn gs-btn--white" href={getWatchUrl(platform, item)} target="_blank" rel="noreferrer">
                <Play size={18} fill="currentColor" /> Regarder sur {getPlatformLabel(platform)}
              </a>
            )}
          </div>
          {reason && <p className="gs-hero__reason">{reason}</p>}

          <section className="gs-detail__rate">
            {!rating ? (
              <div className="gs-detail__seen">
                <span>Vous l’avez vu ?</span>
                <button type="button" className="gs-btn gs-btn--primary" onClick={() => setRating(true)}>Oui, on le note</button>
              </div>
            ) : (
              <>
                <div className="gs-detail__seen">
                  <span>Votre note sur 10</span>
                  <button type="button" className="gs-link" onClick={notSeen}>Finalement pas vu</button>
                </div>
                {people.slice(0, 2).map((name, who) => (
                  <PersonScore key={name} name={name} value={scoreValue(who)} onPick={(value) => pick(who, value)} />
                ))}
              </>
            )}
          </section>

          {item.synopsis && <p className="gs-detail__synopsis">{item.synopsis}</p>}
          <dl className="gs-detail__facts">
            {item.casting?.length > 0 && (<><dt>Avec</dt><dd>{item.casting.slice(0, 4).join(', ')}</dd></>)}
            {item.genres?.length > 0 && (<><dt>Genres</dt><dd>{item.genres.join(', ')}</dd></>)}
            {item.realisateur && (<><dt>{item.type === 'Série' ? 'Création' : 'Réalisation'}</dt><dd>{item.realisateur}</dd></>)}
          </dl>
          <WatchOfferList item={item} />
          {item.statut === 'vu' && (typeof item.scoreMalo === 'number' || typeof item.scoreMomo === 'number') && (
            <p className="gs-muted">
              {[0, 1].map((who) => {
                const value = who === 0 ? item.scoreMalo : item.scoreMomo;
                return typeof value === 'number' ? (
                  <span key={who} className="gs-score-chip" style={{ color: scoreColor(value) }}>{people[who]} {formatScore(value)}/10</span>
                ) : null;
              })}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
