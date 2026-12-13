# Bebs Family

Netflix-style app for Malo & Momo to pick, rate and track films and series. React 18 + Vite, Firebase (Firestore), TMDB. Deployed on Vercel: https://bebs-cine-family.vercel.app

## UX principles (always apply)

- Pick the simplest, prettiest and most accessible solution, and the smartest one: fewest taps, nothing to learn.
- Be logical and follow the conventions of the platform people already know:
  - Navigation controls (Back, Cancel) sit apart from the choices, at the bottom or top of the area, never mixed in with options like the rating buttons.
  - Every step that opens or goes deeper must be undoable with the phone's / browser's back gesture as well as an on-screen Back button.
  - Escape closes what is open.
- One tap for repeated actions (rating in series): no extra confirmation unless the action is destructive.
- Buttons stay in the same place from one item or step to the next; nothing jumps.
- Responsive on mobile and desktop: thumb-sized targets (at least 44 px), key content and actions above the fold, long text collapsed behind "Lire la suite".
- Dark, streaming-style look; consistent with the existing components.

## Data

- Ratings are whole numbers from 0 to 10, stored as `scoreMalo` / `scoreMomo`. `noteMalo` / `noteMomo` (trop_bien…nul) are derived from them for filters and older reviews.
- Unseen titles can carry `envieMalo` / `envieMomo`: `'oui'` (want to see: lighter positive signal, boosted, "Vous aviez envie de les voir" rail) or `'non'` (not for us: lighter negative signal, hidden everywhere, restorable from the profile). See `tasteWeight`, `isWanted`, `isNotForUs` in `src/scores.jsx`.
- Taste corrections from the « Ce qu'on sait de vous » profile page are stored in the shared prefs doc as `tasteOverridesJson` (`{genres: {key: 'like'|'dislike'}, people: {...}}`), applied in `buildTasteProfile(catalog, overrides)`. Genre keys go through `genreKey` (English TMDB genres mapped to French).
- The recommendation engine (`src/tonight.js`, `computeDynamicEngine`) reads `personWeight` from `src/scores.jsx`. Any new review field must flow through the save path, backups (export/import), and the engine.
- Guest spaces (`src/GuestApp.jsx`, `src/space.js`): a secret link `?espace=<token>` opens a separate app that reads the owner catalogue read-only. Guest data lives only under `artifacts/{appId}/spaces/{token}` (`reviews/{itemId}`: `statut`, `scoreA`, `scoreB`, `seenA`, `seenB`; `items/{id}`: titles they added, `suggestion: pending|accepted|dismissed`). The owner manages spaces and suggestions from the Profile page (`src/OwnerSpaces.jsx`, list in `artifacts/{appId}/ownerSpaces`). `?proprio` forgets a guest token on a device.
- Security: `firestore.rules` (pasted by hand in the Firebase console). Owner writes need the device registered with the family code (`artifacts/{appId}/owners/{uid}`). Never write to `public/data` from guest code.

## Workflow

- Commit and push directly to `main` (no branches, no PRs). Vercel deploys on push.
- After each deploy, check the live site before saying it's done.
- Test write actions locally with `?local=1` (dev only). Never write test data to the shared Firestore.
- `package-lock.json` is not committed.
