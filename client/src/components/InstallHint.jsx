import { useEffect, useState } from 'react';

const DISMISS_KEY = 'qb.installHint.dismissed';
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** "Add to Home Screen" nudge. Uses the browser prompt where offered; explains the Share menu on iOS. */
export default function InstallHint() {
  const [prompt, setPrompt] = useState(null);
  const [hidden, setHidden] = useState(() => {
    try { return isStandalone() || localStorage.getItem(DISMISS_KEY) === '1'; } catch { return isStandalone(); }
  });

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setPrompt(e); };
    const onInstalled = () => setHidden(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  if (hidden || (!prompt && !isIos())) return null;

  const dismiss = () => { setHidden(true); try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* fine */ } };
  const install = async () => {
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === 'accepted') setHidden(true);
  };

  return (
    <aside className="install-hint card" aria-label="Install the app">
      <div>
        <p className="install-title">Put The Quest Board on your home screen</p>
        {prompt
          ? <p className="small muted">Opens like an app, full screen, one tap away.</p>
          : <p className="small muted">In Safari, tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.</p>}
      </div>
      <div className="actions">
        {prompt && <button type="button" className="btn btn-primary btn-sm" onClick={install}>Install app</button>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>Not now</button>
      </div>
    </aside>
  );
}
