// Espaces invités : un lien secret (?espace=<jeton>) ouvre un espace à part.
// Tout ce que l'invité fait est rangé sous artifacts/{appId}/spaces/{jeton} :
// jamais dans le catalogue ni dans les notes du propriétaire.
import { collection, doc, getDoc, setDoc } from 'firebase/firestore';
import { db, appId } from './firebase.js';

const TOKEN_KEY = 'bebs_guest_space';
export const PREVIEW_TOKEN = 'apercu';

export const newSpaceToken = () => {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};

// Lit le jeton dans l'adresse et le garde sur l'appareil : l'icône de
// l'écran d'accueil rouvre toujours le bon espace. « ?proprio » l'oublie.
export const readGuestToken = () => {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.has('proprio')) {
      localStorage.removeItem(TOKEN_KEY);
      return null;
    }
    // Aperçu de test : parcours invité complet, rien n'est gardé ni écrit.
    if (params.has('apercu')) return PREVIEW_TOKEN;
    const fromUrl = params.get('espace');
    if (fromUrl && /^[a-z0-9]{12,64}$/.test(fromUrl)) {
      localStorage.setItem(TOKEN_KEY, fromUrl);
      return fromUrl;
    }
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const spaceLink = (token) => `${window.location.origin}/?espace=${token}`;

export const spaceDoc = (token) => doc(db, 'artifacts', appId, 'spaces', token);
export const spaceCol = (token, name) => collection(db, 'artifacts', appId, 'spaces', token, name);
export const spaceItemDoc = (token, name, id) => doc(db, 'artifacts', appId, 'spaces', token, name, id);
export const ownerSpacesCol = () => collection(db, 'artifacts', appId, 'ownerSpaces');
export const ownerSpaceDoc = (token) => doc(db, 'artifacts', appId, 'ownerSpaces', token);

// --- Code famille : seuls les appareils qui le connaissent écrivent chez vous.
const ownerDoc = (uid) => doc(db, 'artifacts', appId, 'owners', uid);
const ownerCodeDoc = () => doc(db, 'artifacts', appId, 'private', 'ownerCode');

export const isOwnerDevice = async (uid) => {
  try {
    return (await getDoc(ownerDoc(uid))).exists();
  } catch {
    return false;
  }
};

// Le premier appareil fixe le code (il ne peut plus être changé ni lu
// depuis l'app) ; les suivants doivent donner le même.
export const registerOwnerDevice = async (uid, code) => {
  let alreadySet = false;
  try {
    alreadySet = (await getDoc(ownerCodeDoc())).exists();
  } catch {
    // Lecture refusée par les règles : la création reste protégée par elles.
  }
  if (!alreadySet) {
    try {
      await setDoc(ownerCodeDoc(), { code });
    } catch {
      // Déjà fixé : normal pour le 2e appareil.
    }
  }
  try {
    await setDoc(ownerDoc(uid), { code, at: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
};
