import React from 'react';

// Notes sur 10 (par demi-points). On garde aussi l'ancienne réaction
// (trop_bien, bien…) déduite de la note, pour les filtres et l'historique.

const LEGACY_SCORES = { trop_bien: 9, bien: 7, neutre: 5, pas_ouf: 3.5, nul: 1.5 };
const LEGACY_WEIGHTS = { trop_bien: 3, bien: 1.5, neutre: 0, pas_ouf: -1.5, nul: -3 };

export const scoreToReaction = (score) => {
  if (score >= 8.5) return 'trop_bien';
  if (score >= 6.5) return 'bien';
  if (score >= 5) return 'neutre';
  if (score >= 3) return 'pas_ouf';
  return 'nul';
};

export const SCORE_LABELS = [
  [9.5, 'Chef-d’œuvre'],
  [8.5, 'Coup de cœur'],
  [7.5, 'Très bien'],
  [6.5, 'Bien'],
  [5, 'Correct'],
  [3, 'Pas ouf'],
  [0, 'Nul']
];

export const scoreLabel = (score) => SCORE_LABELS.find(([min]) => score >= min)?.[1] || 'Nul';

export const scoreColor = (score) => {
  if (score >= 8.5) return '#f5b700';
  if (score >= 6.5) return '#46c37b';
  if (score >= 5) return '#a3a3a3';
  if (score >= 3) return '#f08c3a';
  return '#e5484d';
};

export const formatScore = (score) => String(score).replace('.', ',');

// Note de la personne : la note sur 10 si elle existe, sinon l'ancienne réaction.
export const personScore = (item, who) => {
  const score = item?.[who === 'malo' ? 'scoreMalo' : 'scoreMomo'];
  if (typeof score === 'number') return score;
  const note = item?.[who === 'malo' ? 'noteMalo' : 'noteMomo'];
  return note in LEGACY_SCORES ? LEGACY_SCORES[note] : null;
};

// Poids pour les recommandations : 10 → +3, 7,5 → +1,5, 5 → 0, 0 → −3.
export const personWeight = (item, who) => {
  const score = item?.[who === 'malo' ? 'scoreMalo' : 'scoreMomo'];
  if (typeof score === 'number') return Math.max(-3, Math.min(3, (score - 5) * 0.6));
  const note = item?.[who === 'malo' ? 'noteMalo' : 'noteMomo'];
  return note in LEGACY_WEIGHTS ? LEGACY_WEIGHTS[note] : null;
};

// Champs à enregistrer pour une note (null = pas de note).
export const scoreFields = (who, score) => {
  const suffix = who === 'malo' ? 'Malo' : 'Momo';
  if (score === null || score === undefined) return { [`score${suffix}`]: null, [`note${suffix}`]: null };
  return {
    [`score${suffix}`]: score,
    [`note${suffix}`]: scoreToReaction(score),
    [`notSeen${suffix}At`]: null,
    [`envie${suffix}`]: null
  };
};

// Envie sur un titre pas encore vu : 'oui' (j'aimerais le voir) ou 'non'
// (pas pour moi). Signal plus léger qu'une note : il affine vos goûts sans
// peser autant qu'un film réellement vu.
export const interestOf = (item, who) => item?.[who === 'malo' ? 'envieMalo' : 'envieMomo'] ?? null;
export const interestWeight = (item, who) => {
  if (item?.statut === 'vu' && personWeight(item, who) !== null) return null;
  const value = interestOf(item, who);
  return value === 'oui' ? 0.8 : value === 'non' ? -1.2 : null;
};
// Ce qui compte pour le moteur : la note si elle existe, sinon l'envie.
export const tasteWeight = (item, who) => personWeight(item, who) ?? interestWeight(item, who);
// « Pas pour nous » : quelqu'un a dit non et personne n'a dit oui.
export const isNotForUs = (item) => item?.statut !== 'vu'
  && (interestOf(item, 'malo') === 'non' || interestOf(item, 'momo') === 'non')
  && interestOf(item, 'malo') !== 'oui' && interestOf(item, 'momo') !== 'oui';
export const isWanted = (item) => item?.statut !== 'vu'
  && (interestOf(item, 'malo') === 'oui' || interestOf(item, 'momo') === 'oui');

export function ScoreBadge({ item, who, prefix }) {
  const score = personScore(item, who);
  if (score === null) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-[#3a3a3a] bg-[#1f1f1f] px-2 py-0.5 text-[11px] font-bold text-[#e5e5e5]">
      {prefix && <span className="opacity-70">{prefix} :</span>}
      <span style={{ color: scoreColor(score) }}>{formatScore(score)}/10</span>
    </span>
  );
}

// Note en un clic : 11 boutons de 0 à 10. Sur mobile, deux rangées
// (0–5 et 6–10) pour garder des cibles assez grandes pour le pouce.
export function ScoreButtons({ value, onPick, label, extra, status }) {
  return (
    <div className="bf-score">
      {label && (
        <div className="bf-score__head">
          <span className="bf-score__who">{label}</span>
          <span className="bf-score__label">
            {status || (value === null || value === undefined ? 'Pas encore noté' : `${formatScore(value)}/10 • ${scoreLabel(value)}`)}
          </span>
        </div>
      )}
      <div className={`bf-score__grid ${extra ? 'bf-score__grid--extra' : ''}`} role="group" aria-label={label ? `Note de ${label} sur 10` : 'Note sur 10'}>
        {Array.from({ length: 11 }, (_, score) => {
          const active = value === score;
          return (
            <button
              key={score}
              type="button"
              aria-pressed={active}
              aria-label={`${score} sur 10, ${scoreLabel(score)}`}
              title={scoreLabel(score)}
              onClick={() => onPick(active && label ? null : score)}
              className={`bf-score__btn ${active ? 'is-active' : ''}`}
              style={{ '--bf-score-color': scoreColor(score) }}
            >
              {score}
            </button>
          );
        })}
        {extra}
      </div>
    </div>
  );
}
