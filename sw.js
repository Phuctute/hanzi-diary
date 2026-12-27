const CACHE_NAME = 'hanzi-pwa-v3.1.39';
const API_CACHE_NAME = 'hanzi-api-v1';
const AUDIO_CACHE_NAME = 'hanzi-audio-v1';

// Fetch kèm timeout để mạng yếu/treo không làm xoay vô tận trước khi rơi về offline fallback
function fetchWithTimeout(req, ms) {
  if (typeof AbortController === 'undefined') return fetch(req);
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), ms);
  return fetch(req, { signal: ctrl.signal }).finally(() => clearTimeout(tid));
}

const BASE_SCOPE = (typeof self !== 'undefined' && self.registration && self.registration.scope)
  ? self.registration.scope
  : ((typeof self !== 'undefined' && self.location && self.location.origin)
    ? (self.location.origin + '/')
    : '/');
const FALLBACK_MIRROR_URL = 'https://phuctute.github.io/hanzi-diary/';
const BASE_PATH = (() => {
  try { return new URL(BASE_SCOPE).pathname || '/'; } catch (_) { return '/'; }
})();
const stripBase = (p) => (BASE_PATH !== '/' && p.startsWith(BASE_PATH)) ? '/' + p.slice(BASE_PATH.length) : p;
const PRECACHE_ASSETS = [
  BASE_SCOPE,
  new URL('static/img/mainlogo.png?v=3.1.39', BASE_SCOPE).href,
  new URL('static/img/icon-splash.webp?v=3.1.39', BASE_SCOPE).href,
  new URL('static/img/icon-splash-dark.webp?v=3.1.39', BASE_SCOPE).href,
  new URL('static/img/icon-512.png?v=3.1.39', BASE_SCOPE).href,
  new URL('static/img/icon-192.png', BASE_SCOPE).href,
  new URL('manifest.json', BASE_SCOPE).href,
  new URL('static/css/tw.css?v=3.1.39', BASE_SCOPE).href,
  new URL('static/css/app-main.css?v=3.1.39', BASE_SCOPE).href,
  new URL('static/vendor/fontawesome/css/all.min.css?v=3.1.39', BASE_SCOPE).href,
  new URL('static/vendor/fontawesome/webfonts/fa-solid-900.woff2', BASE_SCOPE).href,
  new URL('static/vendor/fontawesome/webfonts/fa-regular-400.woff2', BASE_SCOPE).href,
  new URL('static/vendor/fontawesome/webfonts/fa-brands-400.woff2', BASE_SCOPE).href,
  new URL('static/js/app-core.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/hanzi-writer.min.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/pinyin-pro.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/pinyin-overrides.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/chart.min.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/offline-store.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/vocab-notebook.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/grammar-hub.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/srs-engine.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/writing.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/stroke-writer.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/tocfl-exam.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/radicals.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/dict-lookup.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/measure-words.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/shadowing.js?v=3.1.39', BASE_SCOPE).href,
  new URL('static/js/modules/dictation.js?v=3.1.39', BASE_SCOPE).href,
  new URL('dict/radicals.json', BASE_SCOPE).href,
  new URL('dict/char_decomp.json', BASE_SCOPE).href,
  new URL('dict/measure_words.json', BASE_SCOPE).href
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Batch precache (5 at a time) để tránh 30+ request đồng thời tranh băng thông lúc boot
    const BATCH_SIZE = 5;
    for (let i = 0; i < PRECACHE_ASSETS.length; i += BATCH_SIZE) {
      const batch = PRECACHE_ASSETS.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map(async (url) => {
          try {
            await cache.add(url);
          } catch (err) {
            try {
              const prev = await caches.match(url, { ignoreSearch: true });
              if (prev) {
                await cache.put(url, prev.clone());
                return;
              }
            } catch (_) {}
            console.warn('[SW] Pre-cache item failed:', url, err);
          }
        })
      );
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.map((key) => {
        if (key !== CACHE_NAME && key !== API_CACHE_NAME && key !== AUDIO_CACHE_NAME) {
          console.log('[SW] Deleting old cache:', key);
          return caches.delete(key);
        }
      })
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  const relPath = stripBase(url.pathname);

  // Chỉ cache GET; bỏ qua file tải xuống (.exe / downloads)
  if (req.method !== 'GET') return;
  if (url.pathname.endsWith('.exe') || url.pathname.includes('/downloads/')) return;

  // 1. Audio TTS: Cache-First with Range Support and Sudden Network Drop Timeout
  if (relPath.startsWith('/audio/') || relPath.startsWith('/api/tts') || relPath.startsWith('/pwa/sounds/') || relPath.startsWith('/static/sounds/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(AUDIO_CACHE_NAME);
        const cleanUrl = url.origin + url.pathname + (url.search || '');
        
        // 1. Tra cứu nhanh từ cache (hỗ trợ Range 206 cho seek/Safari/iOS)
        const cached = (await cache.match(cleanUrl)) || (await cache.match(req));
        if (cached) {
          if (req.headers.has('range')) {
            const rangeHeader = req.headers.get('range') || '';
            const m = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
            if (m) {
              const buf = await cached.arrayBuffer();
              const total = buf.byteLength;
              const start = parseInt(m[1], 10);
              const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
              if (start >= total || start > end) {
                return new Response(null, {
                  status: 416,
                  statusText: 'Range Not Satisfiable',
                  headers: { 'Content-Range': `bytes */${total}` }
                });
              }
              return new Response(buf.slice(start, end + 1), {
                status: 206,
                statusText: 'Partial Content',
                headers: {
                  'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg',
                  'Content-Range': `bytes ${start}-${end}/${total}`,
                  'Content-Length': String(end - start + 1),
                  'Accept-Ranges': 'bytes'
                }
              });
            }
          }
          return cached;
        }

        // 2. Fetch có timeout 4.5s để tránh treo khi đang dùng thì đột ngột mất mạng
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 4500) : null;

        try {
          const fetchOptions = controller ? { signal: controller.signal } : {};
          const fullRes = await fetch(cleanUrl, fetchOptions);
          if (timeoutId) clearTimeout(timeoutId);

          if (fullRes && (fullRes.status === 200 || fullRes.status === 206)) {
            if (fullRes.status === 200) {
              cache.put(cleanUrl, fullRes.clone()).catch(() => {});
            }
            return fullRes;
          }
          return fullRes;
        } catch (err) {
          if (timeoutId) clearTimeout(timeoutId);
          return new Response('', { status: 408, statusText: 'Network Unavailable' });
        }
      })()
    );
    return;
  }

  // 2. Dict JSON / Hanzi Writer Data (MOE TW + fallback CDN): Cache-First (1ms local hit)
  if (relPath.startsWith('/dict/') || relPath.startsWith('/hanzi-tw/') || url.pathname.includes('hanzi-writer-data')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true }));
        if (cached) return cached;
        try {
          const networkRes = await fetchWithTimeout(req, 5000);
          if (networkRes && networkRes.status === 200) {
            cache.put(req, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch (err) {
          return new Response('', { status: 503, statusText: 'Offline' });
        }
      })
    );
    return;
  }

  // 3. Navigation (HTML): Fast Network with Cache Fallback & Instant Offline
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);

        // A. Nếu thiết bị đang offline hoàn toàn, lấy trực tiếp từ cache ngay lập tức (không chờ mạng)
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          const cached = (await cache.match(req)) ||
                         (await cache.match(BASE_SCOPE)) ||
                         (await caches.match(req)) ||
                         (await caches.match(BASE_SCOPE));
          if (cached) return cached;
        }

        // B. Thử tải từ mạng với Timeout 1.8s (tránh treo khi Wi-Fi bắt được sóng nhưng không có Internet)
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 1800) : null;
        let serverStatus = 0;

        try {
          const fetchOptions = controller ? { signal: controller.signal } : {};
          const netRes = await fetch(req, fetchOptions);
          if (timeoutId) clearTimeout(timeoutId);
          serverStatus = netRes ? netRes.status : 0;

          if (netRes && (netRes.status === 200 || netRes.status === 304)) {
            cache.put(req, netRes.clone()).catch(() => {});
            cache.put(BASE_SCOPE, netRes.clone()).catch(() => {});
            return netRes;
          }
        } catch (err) {
          if (timeoutId) clearTimeout(timeoutId);
        }

        // C. Mạng hỏng hoặc timeout -> Lấy bản sao từ Cache
        const fallbackCached = (await cache.match(req)) ||
                               (await cache.match(BASE_SCOPE)) ||
                               (await caches.match(req)) ||
                               (await caches.match(BASE_SCOPE));
        if (fallbackCached) {
          return fallbackCached;
        }

        // C2. Chưa có cache offline nhưng server chính lỗi 5xx / timeout lúc vẫn có mạng -> chuyển sang GitHub Pages dự phòng
        const canMirrorFailover = !url.hostname.includes('github.io') && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1';
        if (canMirrorFailover && (serverStatus >= 500 || (serverStatus === 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)))) {
          let mirrorAlive = serverStatus >= 500;
          if (!mirrorAlive) {
            const pCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const pTimer = pCtrl ? setTimeout(() => pCtrl.abort(), 1500) : null;
            try {
              await fetch(FALLBACK_MIRROR_URL, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', ...(pCtrl ? { signal: pCtrl.signal } : {}) });
              mirrorAlive = true;
            } catch (_) {
            } finally {
              if (pTimer) clearTimeout(pTimer);
            }
          }
          if (mirrorAlive) {
            const routeSlug = relPath.replace(/^\/+|\/+$/g, '');
            const safeHash = /^[a-zA-Z0-9_-]+$/.test(routeSlug) ? '#' + routeSlug : '';
            const targetUrl = FALLBACK_MIRROR_URL + safeHash;
            return new Response(
              `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${targetUrl}"><script>location.replace(${JSON.stringify(targetUrl)});</script>`,
              { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
            );
          }
        }

        // D. Phòng ngừa tối thượng: không bao giờ để Chrome nhận undefined dẫn đến ERR_FAILED
        return new Response(
          `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Hanzi Diary - Ngoại tuyến</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f0f4f8; color: #1e293b; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; box-sizing: border-box; text-align: center; }
    .card { background: #fff; border-radius: 24px; padding: 32px 24px; max-width: 380px; width: 100%; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.05); border: 1px solid #e2e8f0; }
    .icon { font-size: 48px; margin-bottom: 16px; }
    h1 { font-size: 18px; font-weight: 800; color: #027AB3; margin: 0 0 8px 0; }
    p { font-size: 13px; color: #64748b; line-height: 1.6; margin: 0 0 20px 0; }
    button { background: #027AB3; color: #fff; border: none; border-radius: 14px; padding: 12px 24px; font-size: 14px; font-weight: 700; width: 100%; cursor: pointer; transition: all .2s; }
    button:active { transform: scale(0.97); }
    @media (prefers-color-scheme: dark) {
      body { background: #0c0f1a; color: #f1f5f9; color-scheme: dark; }
      .card { background: #141928; border-color: rgba(148,163,184,0.22); box-shadow: 0 16px 36px -8px rgba(0,0,0,0.6); }
      h1 { color: #a5b4fc; }
      p { color: #98a6bd; }
      button { background: #4f46e5; }
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">📡</div>
    <h1>Chưa có dữ liệu ngoại tuyến</h1>
    <p>Bạn cần kết nối Internet và mở ứng dụng <b>1 lần</b> để nạp toàn bộ bài học và từ vựng vào máy. Sau đó bạn có thể dùng hoàn toàn offline.</p>
    <button onclick="window.location.reload()">Thử tải lại</button>
  </div>
</body>
</html>`,
          {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store'
            }
          }
        );
      })()
    );
    return;
  }

  // 4. Static assets (CSS, JS, Fonts, Images): Cache-First for versioned (?v=), SWR for unversioned
  if (relPath.startsWith('/static/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const hasVerParam = url.searchParams.has('v') || url.searchParams.has('_v');
        const cached = await cache.match(req);
        if (cached) {
          return cached;
        }
        const isStaticImg = relPath.startsWith('/static/img/');
        // URL không gắn ?v= hoặc ảnh logo/icon tĩnh: trả cache cũ ngay lập tức (1ms) để không bao giờ mất logo khi đổi ver, đồng thời cập nhật nền
        if (!hasVerParam || isStaticImg) {
          const looseCached = (await cache.match(url.pathname, { ignoreSearch: true })) ||
                              (await cache.match(url.href, { ignoreSearch: true })) ||
                              (isStaticImg ? await caches.match(url.pathname, { ignoreSearch: true }) : null);
          if (looseCached) {
            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
              fetch(req).then((networkRes) => {
                if (networkRes && networkRes.status === 200) {
                  cache.put(req, networkRes.clone());
                }
              }).catch(() => {});
            }
            return looseCached;
          }
        }
        try {
          const networkRes = await fetchWithTimeout(req, 5000);
          if (networkRes && networkRes.status === 200) {
            cache.put(req, networkRes.clone());
          }
          return networkRes;
        } catch (err) {
          const offlineCached = (await cache.match(url.pathname, { ignoreSearch: true })) ||
                                (await cache.match(url.href, { ignoreSearch: true }));
          if (offlineCached) return offlineCached;
          return new Response('', { status: 408, statusText: 'Static Asset Unavailable Offline' });
        }
      })()
    );
    return;
  }

  // 4b. External CDNs & Web Fonts: Stale-While-Revalidate with opaque support
  if (url.hostname.includes('jsdelivr.net') || url.hostname.includes('googleapis.com') || url.hostname.includes('gstatic.com') || url.hostname.includes('cloudflare.com')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.match(req).then((cached) => {
          const fetchPromise = fetch(req).then((networkRes) => {
            if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
              cache.put(req, networkRes.clone());
            }
            return networkRes;
          }).catch(() => cached || new Response('', { status: 503, statusText: 'Offline' }));
          return cached || fetchPromise;
        });
      })
    );
    return;
  }

  // 5. Read-only APIs: Cache-First cho dữ liệu học cố định, SWR cho feed động, Network-First cho còn lại
  const isReadOnlyApi = (relPath.includes('api.php') || relPath.startsWith('/api/')) && (
    !url.search.includes('action=logout') &&
    !relPath.includes('/api/tts')
  );

  if (isReadOnlyApi) {
    const STATIC_API_ACTIONS = new Set([
      'get_curriculum_types', 'get_books', 'get_lessons', 'get_lesson_topics', 'get_lessons_by_topic',
      'get_vocabularies', 'get_lesson_contents', 'get_lesson_review',
      'get_grammar', 'get_grammar_hub', 'get_grammar_tags', 'get_grammar_list',
      'grammar_detail', 'get_grammar_detail', 'get_grammar_contexts', 'search_grammar',
      'get_radicals', 'get_measure_words', 'get_exams', 'get_exam_detail', 'get_cat_exam_detail',
      'get_review', 'get_all_dictation_contents', 'get_shadowing_video', 'get_vocab_contexts',
      'get_dict_tags', 'get_dict_tags_major', 'get_tag_vocab', 'get_vocab_by_tag',
      'get_tocfl_counts', 'get_vocab_by_tocfl_band', 'get_tocfl_vocab',
      'get_char_meta', 'lookup_hanzi', 'dict_lookup_search', 'dict_lookup_detail'
    ]);
    const SWR_API_ACTIONS = new Set([
      'get_tocfl_honors', 'get_shadowing_topics', 'get_shadowing_videos', 'get_top_shadowing_videos'
    ]);
    const action = url.searchParams.get('action') || '';
    const isStaticApi = STATIC_API_ACTIONS.has(action) || (relPath.startsWith('/api/') && !relPath.includes('/api/tts'));
    const offline503 = () => new Response(JSON.stringify({ success: false, error: 'offline', data: [] }), {
      status: 503,
      statusText: 'Offline',
      headers: { 'Content-Type': 'application/json' }
    });

    event.respondWith(
      (async () => {
        const apiCache = await caches.open(API_CACHE_NAME);

        if (isStaticApi) {
          const cached = (await apiCache.match(req)) || (await caches.match(req));
          if (cached) return cached;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) return offline503();
          try {
            const networkRes = await fetchWithTimeout(req, 3500);
            if (networkRes && networkRes.status === 200) {
              apiCache.put(req, networkRes.clone()).catch(() => {});
            }
            return networkRes;
          } catch (err) {
            return offline503();
          }
        }

        if (SWR_API_ACTIONS.has(action)) {
          const cached = (await apiCache.match(req)) || (await caches.match(req));
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return cached || offline503();
          }
          const fetchPromise = fetchWithTimeout(req, 4000).then((networkRes) => {
            if (networkRes && networkRes.status === 200) {
              apiCache.put(req, networkRes.clone()).catch(() => {});
            }
            return networkRes;
          }).catch(() => cached || offline503());
          return cached || fetchPromise;
        }

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          const offlineCached = (await apiCache.match(req)) || (await caches.match(req));
          return offlineCached || offline503();
        }
        try {
          const networkRes = await fetchWithTimeout(req, 3500);
          if (networkRes && networkRes.status === 200) {
            apiCache.put(req, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch (err) {
          const cached = (await apiCache.match(req)) || (await caches.match(req));
          if (cached) return cached;
          return offline503();
        }
      })()
    );
    return;
  }

  // 6. Book covers & images: Cache-First, network-first before fallback (avoids /data/image_cache 404 storms)
  if (url.pathname.includes('/image/') || url.pathname.includes('/image_cache/')) {
    const placeholderSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160"><rect width="120" height="160" fill="#eef2f7"/><rect x="18" y="24" width="84" height="112" rx="10" fill="#dbeafe" stroke="#bfdbfe" stroke-width="2"/><path d="M44 64h32M44 82h24" stroke="#60a5fa" stroke-width="5" stroke-linecap="round"/></svg>';
    const svgFallback = () => new Response(placeholderSvg, {
      status: 200,
      headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }
    });
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(req)) || (await caches.match(req, { ignoreSearch: true }));
        if (cached) return cached;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return svgFallback();
        }
        try {
          const res = await fetch(req);
          if (res && res.status === 200) {
            cache.put(req, res.clone()).catch(() => {});
            return res;
          }
          const baseImg = url.pathname.split('/').pop();
          if (baseImg && url.hostname.includes('github.io')) {
            const localImgUrl = new URL(`data/image_cache/${baseImg}`, BASE_SCOPE).href;
            const localRes = await fetch(localImgUrl);
            if (localRes && localRes.status === 200) {
              cache.put(req, localRes.clone()).catch(() => {});
              return localRes;
            }
          }
          return res || new Response('', { status: 404 });
        } catch (e) {
          return svgFallback();
        }
      })
    );
    return;
  }

  // Default: pass-through network
});
