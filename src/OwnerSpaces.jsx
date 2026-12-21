// Côté propriétaire : créer un espace invité, copier son lien, voir les
// titres qu'il propose, et protéger l'écriture avec le code famille.
import React, { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, appId } from './firebase.js';
import {
  newSpaceToken, spaceLink, spaceDoc, spaceCol, spaceItemDoc,
  ownerSpacesCol, ownerSpaceDoc, isOwnerDevice, registerOwnerDevice
} from './space.js';

const DEFAULT_NAME = 'Elian & Olivia';
const DEFAULT_PHOTO = '/spaces/elian-olivia.jpg';

// Réduit la photo choisie (carré 320 px) pour la ranger dans la fiche de l'espace.
const resizePhoto = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = reject;
  reader.onload = () => {
    const img = new Image();
    img.onerror = reject;
    img.onload = () => {
      const size = 320;
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, Math.max(0, (img.height - side) / 3), side, side, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

// Le code famille : demandé une fois par appareil (Malo, Momo…).
export function useOwnerDevice(user, disabled) {
  const [isOwner, setIsOwner] = useState(null);
  useEffect(() => {
    if (!user || disabled) return;
    isOwnerDevice(user.uid).then(setIsOwner);
  }, [user, disabled]);
  return [isOwner, setIsOwner];
}

export function FamilyCodeCard({ user, onDone, notify }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (code.trim().length < 4) {
      setError('Au moins 4 caractères.');
      return;
    }
    setBusy(true);
    const ok = await registerOwnerDevice(user.uid, code.trim());
    setBusy(false);
    if (ok) {
      notify('🔒 Cet appareil est reconnu.');
      onDone();
    } else {
      setError('Ce n’est pas le bon code famille.');
    }
  };
  return (
    <form onSubmit={submit} className="bf-owner-card bf-owner-card--alert">
      <h2>🔒 Code famille</h2>
      <p>
        Choisissez un code que vous seuls connaissez, et tapez le même sur chaque appareil (Malo, Momo).
        Ensuite, seuls ces appareils pourront modifier votre catalogue et vos notes.
      </p>
      <div className="bf-owner-row">
        <input
          type="password"
          inputMode="text"
          autoComplete="off"
          value={code}
          onChange={(e) => { setCode(e.target.value); setError(''); }}
          placeholder="Votre code famille"
          aria-label="Code famille"
        />
        <button type="submit" disabled={busy}>{busy ? '…' : 'Valider'}</button>
      </div>
      {error && <p className="bf-owner-error" role="alert">{error}</p>}
    </form>
  );
}

function SpaceRow({ space, catalog, notify }) {
  const [details, setDetails] = useState(null);
  const [items, setItems] = useState([]);
  const [reviewCount, setReviewCount] = useState(0);
  useEffect(() => {
    const unsubs = [
      onSnapshot(spaceDoc(space.id), (snap) => setDetails(snap.data() || null), () => {}),
      onSnapshot(spaceCol(space.id, 'items'), (snap) => setItems(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {}),
      onSnapshot(spaceCol(space.id, 'reviews'), (snap) => setReviewCount(snap.docs.filter((d) => d.data().statut === 'vu').length), () => {})
    ];
    return () => unsubs.forEach((unsub) => unsub());
  }, [space.id]);

  const link = spaceLink(space.id);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      notify('Lien copié');
    } catch {
      window.prompt('Copiez ce lien :', link);
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: 'Bebs', text: `Votre espace ciné, ${space.name} 🍿`, url: link });
    } catch {
      // Partage annulé : rien à faire.
    }
  };

  const known = new Set(catalog.map((item) => `${item.tmdbMediaType}-${item.tmdbId}`));
  const pending = items.filter((item) => item.suggestion === 'pending' && !known.has(`${item.tmdbMediaType}-${item.tmdbId}`));

  const decide = async (item, accept) => {
    try {
      if (accept) {
        const { suggestion, addedAt, ...rest } = item;
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bebs-family', item.id), {
          ...rest,
          statut: 'pas_vu',
          noteMalo: null,
          noteMomo: null,
          commentaire: '',
          suggestedBy: space.name
        });
      }
      await setDoc(spaceItemDoc(space.id, 'items', item.id), { suggestion: accept ? 'accepted' : 'dismissed' }, { merge: true });
      notify(accept ? `« ${item.titre} » ajouté chez vous` : 'Suggestion ignorée');
    } catch {
      notify('Action impossible. Réessaie.');
    }
  };

  return (
    <div className="bf-owner-space">
      <div className="bf-owner-space__head">
        {space.photo ? <img src={space.photo} alt="" /> : <span className="bf-owner-space__letter">{space.name[0]}</span>}
        <div>
          <strong>{space.name}</strong>
          <small>
            {details?.onboardedAt || details?.ratedAt
              ? `${reviewCount} titre${reviewCount > 1 ? 's' : ''} noté${reviewCount > 1 ? 's' : ''}`
              : details?.platforms ? 'En train de noter ses premiers titres' : 'Lien pas encore ouvert'}
          </small>
        </div>
        <div className="bf-owner-space__actions">
          <button type="button" onClick={copy}>Copier le lien</button>
          {typeof navigator !== 'undefined' && navigator.share && <button type="button" onClick={share}>Partager</button>}
        </div>
      </div>
      {pending.length > 0 && (
        <div className="bf-owner-suggestions">
          <p>Suggéré par {space.name}</p>
          {pending.map((item) => (
            <div key={item.id} className="bf-owner-suggestion">
              {item.posterUrl && <img src={item.posterUrl} alt="" />}
              <span>{item.titre} <small>{item.type} • {item.annee}</small></span>
              <button type="button" onClick={() => decide(item, true)}>Ajouter</button>
              <button type="button" className="is-ghost" onClick={() => decide(item, false)}>Ignorer</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function OwnerSpaces({ user, offline, catalog, notify, isOwner, setIsOwner }) {
  const [spaces, setSpaces] = useState([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState(DEFAULT_NAME);
  const [photo, setPhoto] = useState(DEFAULT_PHOTO);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || offline) return undefined;
    return onSnapshot(ownerSpacesCol(), (snap) => setSpaces(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), () => setSpaces([]));
  }, [user, offline]);

  if (offline || !user) return null;

  const create = async (event) => {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    const token = newSpaceToken();
    const people = clean.split(/\s+et\s+|\s*[&,]\s*/i).filter(Boolean).slice(0, 2);
    const space = { name: clean, people: people.length ? people : [clean], photo: photo || null, createdAt: new Date().toISOString() };
    try {
      await setDoc(spaceDoc(token), space);
      await setDoc(ownerSpaceDoc(token), { name: clean, photo: photo || null, createdAt: space.createdAt });
      setCreating(false);
      notify(`Espace « ${clean} » créé : partagez le lien`);
    } catch {
      notify('Création impossible. Vérifiez le code famille.');
    }
    setBusy(false);
  };

  return (
    <section className="bf-owner-card">
      <h2>Espaces invités</h2>
      <p>Un espace à part pour vos proches : leurs notes et leurs ajouts ne touchent jamais les vôtres.</p>
      {isOwner === false && <FamilyCodeCard user={user} notify={notify} onDone={() => setIsOwner(true)} />}
      {spaces.map((space) => <SpaceRow key={space.id} space={space} catalog={catalog} notify={notify} />)}
      {creating ? (
        <form onSubmit={create} className="bf-owner-create">
          <label className="bf-owner-photo">
            {photo ? <img src={photo} alt="" /> : <span>Photo</span>}
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) setPhoto(await resizePhoto(file));
              }}
            />
          </label>
          <div className="bf-owner-row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Elian & Olivia" aria-label="Prénoms" />
            <button type="submit" disabled={busy}>{busy ? '…' : 'Créer'}</button>
          </div>
          <button type="button" className="bf-owner-cancel" onClick={() => setCreating(false)}>Annuler</button>
        </form>
      ) : (
        <button
          type="button"
          className="bf-owner-add"
          onClick={() => {
            const used = spaces.some((space) => space.name === DEFAULT_NAME);
            setName(used ? '' : DEFAULT_NAME);
            setPhoto(used ? null : DEFAULT_PHOTO);
            setCreating(true);
          }}
        >+ Créer un espace</button>
      )}
    </section>
  );
}
