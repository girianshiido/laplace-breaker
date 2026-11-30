export function initPwa(events) {
    const install = document.querySelector('#install');
    const update = document.querySelector('#update');
    const standalone = matchMedia('(display-mode: standalone)');
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    let prompt;
    let registration;
    let knownInstalled = false;
    let reloadRequested = false;
    try {
        knownInstalled = localStorage.getItem('laplace-breaker-installed') === 'yes';
    }
    catch { /* Storage is optional. */ }
    function showInstall() {
        install.hidden = standalone.matches || navigator.standalone === true ||
            (knownInstalled && !prompt) || !(prompt || ios);
    }
    function markInstalled() {
        prompt = undefined;
        knownInstalled = true;
        try {
            localStorage.setItem('laplace-breaker-installed', 'yes');
        }
        catch { /* Use session detection. */ }
        showInstall();
    }
    function showUpdate() {
        const waiting = Boolean(registration?.waiting && navigator.serviceWorker.controller);
        update.classList.toggle('update-ready', waiting);
        update.textContent = waiting ? 'Mise à jour disponible' : 'Mise à jour';
    }
    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        prompt = event;
        knownInstalled = false;
        showInstall();
    });
    window.addEventListener('appinstalled', markInstalled);
    standalone.addEventListener('change', showInstall);
    install.addEventListener('click', async () => {
        const current = prompt;
        if (!current) {
            events.installHelp();
            return;
        }
        prompt = undefined;
        try {
            await current.prompt();
            if ((await current.userChoice).outcome === 'accepted')
                markInstalled();
        }
        catch {
            events.status('L’installation est momentanément indisponible.');
        }
        showInstall();
    });
    showInstall();
    if (!('serviceWorker' in navigator)) {
        update.onclick = () => events.status('La mise à jour automatique est indisponible dans ce navigateur.');
        return;
    }
    async function check(manual) {
        if (!registration) {
            if (manual)
                events.status('Le service de mise à jour est indisponible.');
            return;
        }
        try {
            await registration.update();
            const worker = registration.installing;
            if (worker) {
                if (manual)
                    events.status('Vérification de la nouvelle version…');
                await new Promise(resolve => {
                    const done = () => {
                        if (worker.state !== 'installed' && worker.state !== 'redundant' && worker.state !== 'activated')
                            return;
                        worker.removeEventListener('statechange', done);
                        resolve();
                    };
                    worker.addEventListener('statechange', done);
                    done();
                });
            }
            showUpdate();
            if (manual)
                events.status(registration.waiting ? 'La nouvelle version est prête. Lance la mise à jour pour l’appliquer.' : 'Le jeu est à jour.');
        }
        catch {
            if (manual)
                events.status('Impossible de vérifier la mise à jour. Réessaie avec une connexion.');
        }
    }
    update.addEventListener('click', () => {
        const waiting = registration?.waiting;
        if (!waiting || !navigator.serviceWorker.controller) {
            void check(true);
            return;
        }
        events.save();
        reloadRequested = true;
        events.status('Application de la mise à jour…');
        waiting.postMessage({ type: 'SKIP_WAITING' });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadRequested)
            location.reload();
        else
            showUpdate();
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
        registration = reg;
        showUpdate();
        reg.addEventListener('updatefound', () => {
            const worker = reg.installing;
            worker?.addEventListener('statechange', () => {
                if (worker.state === 'installed')
                    showUpdate();
            });
        });
        void navigator.serviceWorker.ready.then(() => {
            document.querySelector('#offline')?.removeAttribute('hidden');
            showUpdate();
        });
    }).catch(() => {
        if (location.protocol !== 'file:')
            update.title = 'Service de mise à jour indisponible';
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && navigator.onLine)
            void check(false);
    });
    window.addEventListener('online', () => { void check(false); });
    window.setInterval(() => { if (!document.hidden && navigator.onLine)
        void check(false); }, 60000);
}
