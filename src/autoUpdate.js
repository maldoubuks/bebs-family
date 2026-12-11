// Une app d'une seule page ne se met pas à jour toute seule : un onglet ouvert
// avant une mise en ligne garde l'ancienne version. Quand l'onglet redevient
// visible (au plus une fois par minute), on compare le script servi par le site
// à celui chargé ; s'il a changé, on recharge.
const CHECK_INTERVAL_MS = 60_000;

function currentScript() {
  const el = document.querySelector('script[type="module"][src*="/assets/"]');
  return el ? new URL(el.src).pathname : null;
}

export function startAutoUpdate() {
  if (import.meta.env.DEV) return;
  const loaded = currentScript();
  if (!loaded) return;
  let lastCheck = Date.now();

  const check = async () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < CHECK_INTERVAL_MS) return;
    lastCheck = Date.now();
    try {
      const html = await fetch('/', { cache: 'no-store' }).then((response) => response.text());
      const served = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
      if (served && served !== loaded) window.location.reload();
    } catch {
      // Hors ligne : on réessaiera au prochain retour sur l'onglet.
    }
  };

  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
}
