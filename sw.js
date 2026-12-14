/* QCC Hub service worker. NETWORK-FIRST with no HTTP cache for the page, so a new upload of
 * index.html shows up on the next open (Core's old worker could show stale copies).
 * The cache is only the offline fallback. A new version takes over at once.
 * Cache name and prefix are filled in by src/build.js.
 */
var CACHE = 'hub-test-shell-v5';
var CACHE_PREFIX = 'hub-test-shell-';
var ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (a) {
        return fetch(new Request(a, { cache: 'no-store' })).then(function (res) {
          if (res && res.ok) return cache.put(a, res);
        }).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  var data = event.data;
  if (data === 'skipWaiting' || (data && data.type === 'skipWaiting')) self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  // Only this site's own files. Core (Google) requests go straight to the network.
  if (url.origin !== self.location.origin) return;
  // The hub sits at the site root, so its scope also covers the app folders. Leave those to their own service workers.
  var here = new URL('./', self.location.href).pathname;
  if (url.pathname.indexOf(here) === 0 && /^(core|vouchers|pos|kitchen)\//.test(url.pathname.slice(here.length))) return;
  event.respondWith(
    fetch(req, { cache: 'no-store' }).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (cached) {
        return cached || caches.match('./index.html');
      });
    })
  );
});
