import React, { forwardRef, useRef, useState } from 'react';

// Carte à faire glisser, comme sur une appli de rencontre :
//   droite → Déjà vu (on note ensuite)   gauche → Pas vu
//   haut   → Pas vu, envie de le voir    bas    → Pas pour nous
// Les boutons restent là pour qui ne swipe pas ; le glissement n'est qu'un
// raccourci. Un petit déplacement (< 12 px) reste un tap normal.
export const SWIPE_LABELS = {
  right: { text: 'Déjà vu', tone: 'seen' },
  left: { text: 'Pas vu', tone: 'skip' },
  up: { text: 'Envie de le voir', tone: 'want' },
  down: { text: 'Pas pour nous', tone: 'no' }
};

const THRESHOLD = 90;

const directionOf = (dx, dy) => {
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
};

export const SwipeCard = forwardRef(function SwipeCard({ onSwipe, keep = [], disabled = false, enabled = ['right', 'left', 'up', 'down'], className = '', style, children }, ref) {
  const start = useRef(null);
  const [drag, setDrag] = useState(null);
  const [leaving, setLeaving] = useState(null);
  const suppressClick = useRef(false);

  const onPointerDown = (event) => {
    if (disabled || leaving || event.button > 0) return;
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
  };
  const onPointerMove = (event) => {
    const s = start.current;
    if (!s || s.id !== event.pointerId) return;
    const dx = event.clientX - s.x;
    const dy = event.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < 12) return;
    if (!s.moved) {
      s.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    setDrag({ dx, dy });
  };
  const finish = (event) => {
    const s = start.current;
    start.current = null;
    if (!s || !s.moved || !drag) {
      setDrag(null);
      return;
    }
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 50);
    const { dx, dy } = drag;
    const dir = directionOf(dx, dy);
    if (Math.hypot(dx, dy) >= THRESHOLD && enabled.includes(dir) && keep.includes(dir)) {
      // La carte revient (ex. « Déjà vu » : on note sur la même carte).
      setDrag(null);
      onSwipe(dir);
    } else if (Math.hypot(dx, dy) >= THRESHOLD && enabled.includes(dir)) {
      setLeaving(dir);
      setDrag(null);
      window.setTimeout(() => {
        onSwipe(dir);
        setLeaving(null);
      }, 220);
    } else {
      setDrag(null);
    }
    event.preventDefault?.();
  };
  // Après un glissement, on n'envoie pas le clic au bouton sous le doigt.
  const onClickCapture = (event) => {
    if (suppressClick.current || leaving) {
      event.stopPropagation();
      event.preventDefault();
    }
  };

  const away = { right: [700, 0], left: [-700, 0], up: [0, -900], down: [0, 900] };
  const [tx, ty] = leaving ? away[leaving] : drag ? [drag.dx, drag.dy] : [0, 0];
  const hint = leaving || (drag && Math.hypot(drag.dx, drag.dy) > 30 ? directionOf(drag.dx, drag.dy) : null);
  const strength = drag ? Math.min(1, Math.hypot(drag.dx, drag.dy) / THRESHOLD) : leaving ? 1 : 0;
  const label = hint && enabled.includes(hint) ? SWIPE_LABELS[hint] : null;

  return (
    <div
      ref={ref}
      className={`swipe-card ${drag ? 'is-dragging' : ''} ${className}`}
      style={{
        ...style,
        transform: `translate(${tx}px, ${ty}px) rotate(${tx / 22}deg)`,
        transition: drag ? 'none' : 'transform 220ms ease',
        touchAction: disabled ? 'auto' : 'none'
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={() => { start.current = null; setDrag(null); }}
      onClickCapture={onClickCapture}
    >
      {label && (
        <div className={`swipe-stamp swipe-stamp--${hint} swipe-stamp--${label.tone}`} style={{ opacity: strength }} aria-hidden="true">
          {label.text}
        </div>
      )}
      {children}
    </div>
  );
});
