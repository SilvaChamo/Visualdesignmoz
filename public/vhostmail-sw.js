// VhostMail: mostra as notificações de e-mail novo (no telemóvel o navegador só as deixa mostrar por um service worker) e, ao
// tocar numa, volta à janela do painel. Guarda só a página do VhostMail, para a aplicação abrir sem ligação; não muda o resto do site.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
// Só a página do VhostMail: vem sempre pela rede e a última que veio certa fica guardada para quando não há ligação. Os pedidos à
// caixa (o correio real) seguem sempre pela rede. Se a sessão acabou (401/403), a página guardada apaga-se.
var PAGINA = 'vhostmail-pagina';
var ULTIMA = '/api/vhost/vhostmail?ultima=1';
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;
  var u = new URL(r.url);
  if (u.pathname !== '/api/vhost/vhostmail') return;
  e.respondWith(
    fetch(r).then(function (res) {
      if (res.status === 401 || res.status === 403) return caches.delete(PAGINA).then(function () { return res; });
      if (!res.ok || res.redirected || String(res.headers.get('content-type')).indexOf('text/html') < 0) return res;
      var a = res.clone(), b = res.clone();
      return caches.open(PAGINA).then(function (c) {
        return Promise.all([c.put(r.url, a), u.searchParams.get('app') === '1' ? c.put(ULTIMA, b) : null]);
      }).catch(function () {}).then(function () { return res; });
    }, function (erro) {
      return caches.open(PAGINA).then(function (c) {
        return c.match(r.url).then(function (x) {
          // sem a conta no endereço (a aplicação instalada) serve a última aberta; com conta, nunca a de outra caixa
          return x || (u.searchParams.get('conta') ? null : c.match(ULTIMA));
        });
      }).then(function (x) {
        if (x) return x;
        throw erro;
      });
    })
  );
});
// Aviso de e-mail novo enviado pelo servidor (Web Push) — chega mesmo com o VhostMail fechado. Se o VhostMail estiver aberto e à vista, não
// repete o aviso (a página já avisa e toca sozinha); o aviso de teste (forcar) mostra-se sempre.
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (lista) {
      var aVista = lista.some(function (c) { return c.visibilityState === 'visible' && c.focused; });
      if (aVista && !d.forcar) return;
      return self.registration.showNotification(d.title || 'VhostMail', {
        body: d.body || 'Novo e-mail',
        icon: '/icons/icon-192x192.png',
        badge: '/icons/icon-96x96.png',
        tag: d.tag || 'vhostmail-novo',
        renotify: true,
        data: { url: d.url || '/api/vhost/vhostmail?app=1' },
      });
    })
  );
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/api/vhost/vhostmail?app=1';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (lista) {
      for (var i = 0; i < lista.length; i++) if (lista[i].url.indexOf('/api/vhost/vhostmail') >= 0 && 'focus' in lista[i]) return lista[i].focus();
      for (var j = 0; j < lista.length; j++) if ('focus' in lista[j]) return lista[j].focus();
      return self.clients.openWindow(url);
    })
  );
});
