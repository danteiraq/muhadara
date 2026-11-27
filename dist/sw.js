/**
 * sw.js — Service Worker لتطبيق «مُحاضرة».
 *
 * هذا الملف قالب يُستخدم كما هو في وضع التطوير، ويُعدّله scripts/build.mjs
 * في وضع الإنتاج ليحقن قائمة الأصول المبنية ورقم البناء في الكاش.
 *
 * السياسة:
 *  - الأصول المحلية: cache-first لتعمل دون إنترنت.
 *  - التنقّل (index.html): network-first معرجوع إلى النسخة المخزّنة.
 *  - الطلبات السحابية (نصوص/تعليق صوتي): تمر عبر الشبكة فقط، ولا تُخزّن أبداً.
 */

const CACHE_NAME = 'muhadara-6e1566d2fd';
const PRECACHE = [
  
  "./assets/css/styles.4f878723b4.css",
"./assets/garou-background.mp4",
"./assets/icon-180.png",
"./assets/icon-192.png",
"./assets/icon-512.png",
"./assets/icon-maskable-512.png",
"./assets/icon.svg",
"./assets/js/app.fc3361f422.js",
"./assets/js/pdf-worker.7f4519e880.js",
"./assets/models/README.md",
"./assets/vendor/pdf.min.mjs",
"./assets/vendor/pdf.worker.min.mjs",
"./index.html",
"./manifest.webmanifest"

];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('muhadara-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const type = event?.data?.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (type === 'CLEAR_CACHE') {
    event.waitUntil(caches.delete(CACHE_NAME));
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // الخدمات الخارجية (المحرك السحابي وتحويل النص إلى كلام): شبكة فقط.
  if (url.origin !== self.location.origin) return;

  // صفحة التطبيق: الشبكة أولاً، والنسخة المخزّنة عند انقطاع الاتصال.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('./index.html');
          return cached || Response.error();
        })
    );
    return;
  }

  // بقية الأصول: ذاكرة مؤقتة أولاً، ثم الشبكة مع تخزين النتائج الناجحة.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
