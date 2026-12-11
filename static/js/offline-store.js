/**
 * Hanzi Diary Offline Data Engine (v3.1.29)
 * Lưu trữ dạng mô-đun: Core Bundle (~194KB) + Tải theo từng Giáo trình (Curriculum Bundles).
 * Hỗ trợ Web Speech API, IndexedDB và Cache Storage chuẩn đồng bộ với Service Worker.
 */
(function() {
    'use strict';

    const DB_NAME = 'hanzi_offline_db';
    const DB_VERSION = 1;
    const STORE_NAME = 'data';
    const OFFLINE_VER_KEY = 'hanzi_offline_version';
    const CURRENT_VERSION = '3.1.29';
    const DATA_VERSION = '3.1.25';
    const API_CACHE_NAME = 'hanzi-api-v' + CURRENT_VERSION;

    let dbInstance = null;
    let cachedBundle = null;
    let syncState = 'idle'; // 'idle' | 'syncing' | 'ready' | 'error'
    let readyPromise = null;
    let coreSyncPromise = null;
    const activeSyncs = new Set();
    const inFlightCurriculumPromises = new Map();

    function openDB() {
        if (dbInstance) return Promise.resolve(dbInstance);
        return new Promise((resolve) => {
            if (!('indexedDB' in window)) return resolve(null);
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME);
                }
            };
            req.onsuccess = (e) => {
                dbInstance = e.target.result;
                resolve(dbInstance);
            };
            req.onerror = () => resolve(null);
        });
    }

    function saveBundleToDB(bundle) {
        return openDB().then((db) => {
            if (!db) return false;
            return new Promise((resolve) => {
                try {
                    const tx = db.transaction(STORE_NAME, 'readwrite');
                    const store = tx.objectStore(STORE_NAME);
                    store.put(bundle, 'bundle');
                    tx.oncomplete = () => resolve(true);
                    tx.onerror = () => resolve(false);
                } catch (e) { resolve(false); }
            });
        });
    }

    function loadBundleFromDB() {
        return openDB().then((db) => {
            if (!db) return null;
            return new Promise((resolve) => {
                try {
                    const tx = db.transaction(STORE_NAME, 'readonly');
                    const store = tx.objectStore(STORE_NAME);
                    const req = store.get('bundle');
                    req.onsuccess = () => resolve(req.result || null);
                    req.onerror = () => resolve(null);
                } catch (e) { resolve(null); }
            });
        });
    }

    function whenReady() {
        if (!readyPromise) {
            readyPromise = loadBundleFromDB().then((dbBundle) => {
                if (dbBundle && !cachedBundle) {
                    cachedBundle = dbBundle;
                    if ((typeof navigator !== 'undefined' && !navigator.onLine) ||
                        (localStorage.getItem(OFFLINE_VER_KEY) === DATA_VERSION && cachedBundle.version === DATA_VERSION)) {
                        syncState = 'ready';
                        updateUIBadge();
                    }
                }
                return cachedBundle;
            }).catch(() => cachedBundle);
        }
        return readyPromise;
    }

    function cleanupOldApiCaches() {
        if (!('caches' in window)) return;
        caches.keys().then((keys) => {
            keys.forEach((k) => {
                if (k.startsWith('hanzi-api-v') && k !== API_CACHE_NAME) {
                    caches.delete(k).catch(() => {});
                }
            });
        }).catch(() => {});
    }

    async function fetchBundleFile(candidates) {
        for (const url of candidates) {
            try {
                const sep = url.includes('?') ? '&' : '?';
                const bustUrl = `${url}${sep}_v=${DATA_VERSION}`;
                const res = await fetch(bustUrl);
                if (res && res.ok) return await res.json();
            } catch(e) {}
        }
        return null;
    }

    // Tải Core Bundle (nhẹ ~194KB) - deduplicated across concurrent callers
    function syncCore(opts) {
        if (coreSyncPromise) return coreSyncPromise;
        const skipSave = !!(opts && opts.skipSave);
        coreSyncPromise = (async () => {
            await whenReady();
            console.log('[HanziOffline] Tải Core Bundle siêu nhẹ (~194KB gzipped)...');
            const core = await fetchBundleFile([
                'data/offline_core.json',
                '/api/offline_bundle?type=core',
                'https://p.vql.vn/api/offline_bundle?type=core'
            ]);
            if (!core) throw new Error('Không thể tải offline_core.json');

            const prevVer = cachedBundle ? cachedBundle.version : null;
            if (!cachedBundle) {
                cachedBundle = {
                    version: DATA_VERSION,
                    lesson_vocab: {},
                    lesson_contents: {},
                    downloaded_curriculums: []
                };
            }
            Object.assign(cachedBundle, core);
            cachedBundle.lesson_vocab = cachedBundle.lesson_vocab || {};
            cachedBundle.lesson_contents = cachedBundle.lesson_contents || {};
            if (prevVer && prevVer !== DATA_VERSION) {
                cachedBundle.downloaded_curriculums = [];
                cachedBundle._staleCurriculums = true;
            } else {
                cachedBundle.downloaded_curriculums = cachedBundle.downloaded_curriculums || [];
            }

            if (!skipSave) {
                await saveBundleToDB(cachedBundle);
                localStorage.setItem(OFFLINE_VER_KEY, DATA_VERSION);
            }
            syncState = 'ready';
            updateUIBadge();
            console.log('[HanziOffline] Core bundle tải thành công!');
            return cachedBundle;
        })().finally(() => {
            coreSyncPromise = null;
        });
        return coreSyncPromise;
    }

    // Tải mô-đun riêng của 1 Giáo trình (Curriculum)
    function syncCurriculum(curriculumId) {
        const cid = parseInt(curriculumId, 10);
        if (isNaN(cid)) return Promise.resolve(false);
        if (inFlightCurriculumPromises.has(cid)) return inFlightCurriculumPromises.get(cid);

        const p = (async () => {
            activeSyncs.add(cid);
            try {
                await whenReady();
                if (localStorage.getItem(OFFLINE_VER_KEY) === DATA_VERSION && isCurriculumDownloaded(cid)) {
                    return true;
                }

                console.log(`[HanziOffline] Đang tải mô-đun giáo trình #${cid}...`);
                const needCore = !cachedBundle || (typeof navigator !== 'undefined' && navigator.onLine !== false && cachedBundle.version !== DATA_VERSION);
                const corePromise = needCore
                    ? syncCore({ skipSave: true }).catch(() => null)
                    : Promise.resolve(cachedBundle);
                const cDataPromise = fetchBundleFile([
                    `data/offline_curriculum_${cid}.json`,
                    `/api/offline_bundle?curriculum_id=${cid}`,
                    `https://p.vql.vn/api/offline_bundle?curriculum_id=${cid}`
                ]);
                const [cData] = await Promise.all([cDataPromise, corePromise]);
                if (!cData) {
                    if (needCore && cachedBundle && cachedBundle.version === DATA_VERSION) {
                        await saveBundleToDB(cachedBundle);
                        localStorage.setItem(OFFLINE_VER_KEY, DATA_VERSION);
                    }
                    throw new Error(`Không thể tải giáo trình #${cid}`);
                }

                if (!cachedBundle) {
                    cachedBundle = {
                        version: DATA_VERSION,
                        lesson_vocab: {},
                        lesson_contents: {},
                        downloaded_curriculums: []
                    };
                }

                // Hợp nhất từ vựng và nội dung bài học
                cachedBundle.lesson_vocab = cachedBundle.lesson_vocab || {};
                cachedBundle.lesson_contents = cachedBundle.lesson_contents || {};
                cachedBundle.downloaded_curriculums = cachedBundle.downloaded_curriculums || [];

                if (cData.lesson_vocab) Object.assign(cachedBundle.lesson_vocab, cData.lesson_vocab);
                if (cData.lesson_contents) Object.assign(cachedBundle.lesson_contents, cData.lesson_contents);
                if (!cachedBundle.downloaded_curriculums.includes(cid)) {
                    cachedBundle.downloaded_curriculums.push(cid);
                }

                await saveBundleToDB(cachedBundle);
                localStorage.setItem(OFFLINE_VER_KEY, DATA_VERSION);

                console.log(`[HanziOffline] Đã tải xong giáo trình #${cid} (${cData.curriculum_name || ''})`);
                try {
                    window.dispatchEvent(new CustomEvent('hanzi-curriculum-synced', { detail: { curriculumId: cid } }));
                } catch(e) {}
                return true;
            } catch (err) {
                console.warn(`[HanziOffline] Lỗi tải giáo trình #${cid}:`, err);
                return false;
            } finally {
                activeSyncs.delete(cid);
                inFlightCurriculumPromises.delete(cid);
            }
        })();
        inFlightCurriculumPromises.set(cid, p);
        return p;
    }

    // Kiểm tra giáo trình đã tải offline chưa
    function isCurriculumDownloaded(curriculumId) {
        const cid = parseInt(curriculumId, 10);
        if (!cachedBundle || !cachedBundle.books || !cachedBundle.lessons) return false;
        if (typeof navigator !== 'undefined' && navigator.onLine !== false && cachedBundle.version && cachedBundle.version !== DATA_VERSION) {
            return false;
        }
        if (cachedBundle.downloaded_curriculums && cachedBundle.downloaded_curriculums.includes(cid)) return true;
        if (cachedBundle._staleCurriculums) return false;

        const cBooks = cachedBundle.books.filter(b => parseInt(b.curriculum_type_id, 10) === cid);
        if (cBooks.length === 0) return false;
        const cBids = new Set(cBooks.map(b => b.book_id));
        const cLessons = cachedBundle.lessons.filter(l => cBids.has(l.book_id));
        if (cLessons.length === 0) return false;

        const sampleLid = String(cLessons[0].lesson_id);
        return !!(cachedBundle.lesson_vocab && cachedBundle.lesson_vocab[sampleLid] && cachedBundle.lesson_vocab[sampleLid].length > 0);
    }

    // Tải tất cả giáo trình (dùng trực tiếp core + curriculum_1..3, không cần offline_bundle.json trùng lặp)
    async function syncAll() {
        if (syncState === 'syncing') return;
        syncState = 'syncing';
        updateUIBadge();

        try {
            console.log('[HanziOffline] Bắt đầu tải toàn bộ dữ liệu offline...');
            await syncCore();
            const curList = (cachedBundle && cachedBundle.curriculums && cachedBundle.curriculums.length)
                ? cachedBundle.curriculums.map(c => c.id)
                : [1, 2, 3];
            for (const cid of curList) {
                await syncCurriculum(cid);
            }
            localStorage.setItem(OFFLINE_VER_KEY, DATA_VERSION);
            syncState = 'ready';
            updateUIBadge();
            console.log('[HanziOffline] Đã đồng bộ offline 100% tất cả giáo trình.');
        } catch (err) {
            console.warn('[HanziOffline] Lỗi đồng bộ toàn bộ:', err);
            syncState = cachedBundle ? 'ready' : 'error';
            updateUIBadge();
        }
    }

    async function syncOfflineData(target) {
        if (typeof target === 'number' || (typeof target === 'string' && /^[0-9]+$/.test(target))) {
            return syncCurriculum(parseInt(target, 10));
        }
        if (target === 'all') return syncAll();
        // Mặc định: tải core trước
        return syncCore();
    }

    function handleOfflineApi(urlStr) {
        if (!cachedBundle) return null;
        try {
            const u = new URL(urlStr, window.location.origin);
            const action = u.searchParams.get('action') || '';
            const jsonResp = (obj) => new Response(JSON.stringify(obj), {
                headers: { 'Content-Type': 'application/json', 'X-Client-Offline': '1' }
            });

            if (action === 'get_curriculum_types' || (u.pathname === '/api/curriculums' || u.pathname.endsWith('/api/curriculums'))) {
                return jsonResp(cachedBundle.curriculums || []);
            }
            if (action === 'get_books' || (u.pathname === '/api/books' || u.pathname.endsWith('/api/books'))) {
                const cid = u.searchParams.get('curriculum_id');
                const b = cid ? (cachedBundle.books || []).filter(x => String(x.curriculum_type_id) === String(cid)) : (cachedBundle.books || []);
                return jsonResp(b);
            }
            if (action === 'get_lessons' || (u.pathname === '/api/lessons' || u.pathname.endsWith('/api/lessons'))) {
                const bid = u.searchParams.get('book_id');
                const ls = bid ? (cachedBundle.lessons || []).filter(x => String(x.book_id) === String(bid)) : (cachedBundle.lessons || []);
                return jsonResp(ls);
            }
            if (action === 'get_vocabularies' || (u.pathname === '/api/vocabularies' || u.pathname.endsWith('/api/vocabularies'))) {
                const lid = u.searchParams.get('lesson_id');
                const vocabs = (lid && cachedBundle.lesson_vocab) ? (cachedBundle.lesson_vocab[String(lid)] || []) : [];
                return jsonResp(vocabs);
            }
            if (action === 'get_lesson_contents' || (u.pathname === '/api/lesson_contents' || u.pathname.endsWith('/api/lesson_contents'))) {
                const lid = u.searchParams.get('lesson_id');
                const contents = (lid && cachedBundle.lesson_contents) ? (cachedBundle.lesson_contents[String(lid)] || []) : [];
                return jsonResp((u.pathname === '/api/lesson_contents' || u.pathname.endsWith('/api/lesson_contents')) ? contents : { success: true, data: contents });
            }
            if (action === 'get_lessons_by_topic') {
                const topic = u.searchParams.get('topic');
                const ls = (cachedBundle.lessons || []).filter(l => l.topic === topic);
                return jsonResp(ls);
            }
            if (action === 'get_grammar' || (u.pathname === '/api/grammar' || u.pathname.endsWith('/api/grammar'))) {
                return jsonResp((u.pathname === '/api/grammar' || u.pathname.endsWith('/api/grammar')) ? (cachedBundle.grammar || []) : { success: true, data: cachedBundle.grammar || [] });
            }
            if (action === 'get_grammar_tags') {
                const tagType = u.searchParams.get('tag_type') || 'curriculum';
                const tags = tagType === 'top_n'
                    ? [
                        { tag_id: 6, tag_type: 'top_n', tag_name: 'Top 10 hay dùng', sort_order: 1, grammar_count: 10 },
                        { tag_id: 7, tag_type: 'top_n', tag_name: 'Top 20 hay dùng', sort_order: 2, grammar_count: 20 },
                        { tag_id: 8, tag_type: 'top_n', tag_name: 'Top 50 hay dùng', sort_order: 3, grammar_count: 50 }
                    ]
                    : [
                        { tag_id: 9, tag_type: 'curriculum', tag_name: 'TBCL Chính thức (Đài Loan)', sort_order: 0, grammar_count: 495 },
                        { tag_id: 1, tag_type: 'curriculum', tag_name: 'Giáo trình Đương Đại 1', sort_order: 1, grammar_count: 3 },
                        { tag_id: 2, tag_type: 'curriculum', tag_name: 'Giáo trình Đương Đại 2', sort_order: 2, grammar_count: 2 },
                        { tag_id: 12, tag_type: 'curriculum', tag_name: 'Giáo trình Thời Đại 2', sort_order: 3, grammar_count: 48 },
                        { tag_id: 29, tag_type: 'curriculum', tag_name: 'Giáo trình Đương Đại 4', sort_order: 5, grammar_count: 43 },
                        { tag_id: 42, tag_type: 'curriculum', tag_name: 'Giáo trình Đương Đại 5', sort_order: 6, grammar_count: 34 }
                    ];
                return jsonResp({ success: true, data: tags });
            }
            if (action === 'get_grammar_list' || action === 'search_grammar') {
                let res = cachedBundle.grammar || [];
                const tid = parseInt(u.searchParams.get('tag_id') || '0', 10);
                if (tid === 6) res = res.slice(0, 10);
                else if (tid === 7) res = res.slice(0, 20);
                else if (tid === 8) res = res.slice(0, 50);
                const band = u.searchParams.get('band');
                if (band) {
                    const bVal = parseInt(band, 10);
                    if (!isNaN(bVal)) res = res.filter(g => g.tocfl_band === bVal);
                }
                const search = (u.searchParams.get('search') || u.searchParams.get('q') || '').trim().toLowerCase();
                if (search) {
                    res = res.filter(g =>
                        (g.pattern_zh || '').toLowerCase().includes(search) ||
                        (g.pattern_pinyin || '').toLowerCase().includes(search) ||
                        (g.title_vi || '').toLowerCase().includes(search)
                    );
                }
                const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10) || 1);
                const pageSize = Math.max(1, Math.min(100, parseInt(u.searchParams.get('page_size') || '10', 10) || 10));
                const start = (page - 1) * pageSize;
                return jsonResp({ success: true, data: res.slice(start, start + pageSize), total: res.length });
            }
            if (action === 'grammar_detail' || action === 'get_grammar_detail') {
                const gid = u.searchParams.get('grammar_id') || u.searchParams.get('id');
                const item = (cachedBundle.grammar || []).find(g => String(g.grammar_id || g.id) === String(gid)) || null;
                return jsonResp({ success: !!item, data: item });
            }
            if (action === 'get_grammar_contexts') {
                return jsonResp({ success: true, data: [] });
            }
            if (action === 'get_lesson_review') {
                const lid = u.searchParams.get('lesson_id');
                const vocabs = (lid && cachedBundle.lesson_vocab) ? (cachedBundle.lesson_vocab[String(lid)] || []) : [];
                return jsonResp({ success: true, data: { vocab: vocabs, grammar: [] } });
            }
            if (action === 'get_shadowing_topics') {
                return jsonResp({ success: true, data: cachedBundle.shadowing_topics || [] });
            }
            if (action === 'get_radicals' || (u.pathname === '/api/radicals' || u.pathname.endsWith('/api/radicals'))) {
                return jsonResp((u.pathname === '/api/radicals' || u.pathname.endsWith('/api/radicals')) ? (cachedBundle.radicals || []) : { success: true, data: cachedBundle.radicals || [] });
            }
            if (action === 'get_measure_words' || (u.pathname === '/api/measure_words' || u.pathname.endsWith('/api/measure_words'))) {
                return jsonResp((u.pathname === '/api/measure_words' || u.pathname.endsWith('/api/measure_words')) ? (cachedBundle.measure_words || {}) : { success: true, data: cachedBundle.measure_words || {} });
            }
            if (action === 'get_dict_tags') {
                const cat = u.searchParams.get('category');
                const dt = cat ? (cachedBundle.dict_tags || []).filter(t => t.category === cat) : (cachedBundle.dict_tags || []);
                return jsonResp({ success: true, data: dt });
            }
            if (action === 'get_tag_vocab' || action === 'get_vocab_by_tag') {
                const tid = u.searchParams.get('tag_id');
                return jsonResp({ success: true, data: (cachedBundle.tag_vocab && cachedBundle.tag_vocab[String(tid)]) || [] });
            }
            if (action === 'get_lesson_topics') {
                const topics = Array.from(new Set((cachedBundle.lessons || []).map(l => l.topic).filter(Boolean)));
                return jsonResp(topics);
            }
            if (action === 'get_char_meta') {
                const chars = u.searchParams.get('chars') || u.searchParams.get('char') || '';
                const res = {};
                if (cachedBundle.char_meta) {
                    for (const c of chars) {
                        if (cachedBundle.char_meta[c]) res[c] = cachedBundle.char_meta[c];
                    }
                }
                return jsonResp({ success: true, data: res });
            }
            if (action === 'get_vocab_by_tocfl_band' || action === 'get_tocfl_vocab') {
                const band = parseInt(u.searchParams.get('band') || u.searchParams.get('level') || '1', 10);
                const allV = [];
                if (cachedBundle.lesson_vocab) {
                    for (const lid in cachedBundle.lesson_vocab) {
                        for (const item of cachedBundle.lesson_vocab[lid]) {
                            if (item.tocfl_band === band) allV.push(item);
                        }
                    }
                }
                return jsonResp({ success: true, data: allV, total: allV.length, band: band });
            }
            if (action === 'notebook_group_list' || action === 'get_notebook_groups') {
                return jsonResp({ success: true, groups: [{ group_id: 1, name: 'Từ vựng yêu thích', word_count: 0, color: 'blue' }] });
            }
            if (action === 'notebook_group_words') {
                return jsonResp({ success: true, words: [] });
            }
            if (action === 'get_last_position') {
                return jsonResp({ success: true, data: { book_id: 1, lesson_id: 1, module: 'flashcard' } });
            }
            if (action.includes('notebook') || action.includes('save') || action.includes('srs')) {
                return jsonResp({ success: true, message: 'OK' });
            }
        } catch (e) {
            console.error('[HanziOffline] Fallback error:', e);
        }
        return null;
    }

    function updateUIBadge() {
        let parent = document.getElementById('hanzi-offline-parent');
        if (parent) {
            parent.style.display = 'none';
            parent.style.cssText = 'display: none !important;';
        }
    }

    const isGhHost = typeof window !== 'undefined' && window.location && window.location.hostname.includes('github.io');

    async function ensureOfflineDataForUrl(urlStr) {
        if (!cachedBundle) {
            try { await whenReady(); } catch (e) {}
        }
        if (isGhHost && (!cachedBundle || !cachedBundle.books || !cachedBundle.books.length)) {
            try { await syncCore(); } catch (e) {}
        }
        if (isGhHost && cachedBundle && cachedBundle.lessons && cachedBundle.books) {
            try {
                const u = new URL(urlStr, window.location.origin);
                const action = u.searchParams.get('action') || '';
                if (
                    action === 'get_vocabularies' || action === 'get_lesson_contents' || action === 'get_lesson_review' ||
                    u.pathname.endsWith('/api/vocabularies') || u.pathname.endsWith('/api/lesson_contents')
                ) {
                    const lid = u.searchParams.get('lesson_id');
                    const needVocab = !(cachedBundle.lesson_vocab && cachedBundle.lesson_vocab[String(lid)]);
                    const needContent = !(cachedBundle.lesson_contents && cachedBundle.lesson_contents[String(lid)]);
                    if (lid && (needVocab || needContent)) {
                        const lesson = cachedBundle.lessons.find(l => String(l.lesson_id) === String(lid));
                        const book = lesson && cachedBundle.books.find(b => String(b.book_id) === String(lesson.book_id));
                        const cid = book && parseInt(book.curriculum_type_id, 10);
                        if (cid && !isCurriculumDownloaded(cid)) {
                            await syncCurriculum(cid);
                        }
                    }
                }
            } catch (e) {}
        }
        return handleOfflineApi(urlStr);
    }

    function staticMirrorUnavailableJson() {
        return new Response(JSON.stringify({ success: false, offline: true, data: [] }), {
            status: 503,
            statusText: 'Static Mirror Offline Fallback',
            headers: { 'Content-Type': 'application/json', 'X-Client-Offline': '1' }
        });
    }

    // Intercept native fetch (GitHub Pages chạy trực tiếp offline bundle; server chính fallback khi mất mạng hoặc 5xx)
    const _origFetch = window.fetch;
    window.fetch = async function(input, init) {
        const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        const isApi = Boolean(urlStr && !urlStr.includes('offline_bundle') && (urlStr.includes('api.php') || urlStr.includes('/api/')));
        if (isGhHost && isApi) {
            const fb = await ensureOfflineDataForUrl(urlStr);
            return fb || staticMirrorUnavailableJson();
        }
        try {
            const res = await _origFetch.apply(this, arguments);
            if (isApi && res && res.status >= 500) {
                const fb = await ensureOfflineDataForUrl(urlStr);
                if (fb) return fb;
            }
            return res;
        } catch (err) {
            if (isApi) {
                const fb = await ensureOfflineDataForUrl(urlStr);
                if (fb) return fb;
            }
            throw err;
        }
    };

    // Public API
    window.HanziOffline = {
        sync: syncOfflineData,
        syncCore: syncCore,
        syncCurriculum: syncCurriculum,
        syncAll: syncAll,
        whenReady: whenReady,
        isCurriculumDownloaded: isCurriculumDownloaded,
        getBundle: () => cachedBundle,
        getState: () => syncState,
        version: CURRENT_VERSION,
        dataVersion: DATA_VERSION
    };

    function preloadActiveCurriculum() {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        try {
            let activeCid = parseInt(localStorage.getItem('hanzi_last_curriculum') || '1', 10);
            if (isNaN(activeCid) || activeCid < 1 || activeCid > 3) activeCid = 1;
            
            const scheduleSync = (cid, delayMs) => {
                setTimeout(async () => {
                    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
                    await whenReady();
                    if (window.HanziOffline && !window.HanziOffline.isCurriculumDownloaded(cid)) {
                        if ('requestIdleCallback' in window) {
                            requestIdleCallback(() => {
                                if (typeof navigator !== 'undefined' && !navigator.onLine) return;
                                window.HanziOffline.syncCurriculum(cid).catch(() => {});
                            }, { timeout: 6000 });
                        } else {
                            window.HanziOffline.syncCurriculum(cid).catch(() => {});
                        }
                    }
                }, delayMs);
            };

            // Đợi app mở mượt xong hẳn rồi mới tải ngầm giáo trình (~8MB+) khi rảnh
            scheduleSync(activeCid, 6000);
            if (activeCid !== 2) {
                scheduleSync(2, 14000);
            }
        } catch(e) {}
    }

    // Khởi tạo nhẹ, không chặn main thread lúc mở app
    async function init() {
        await whenReady();
        cleanupOldApiCaches();
        const storedVer = localStorage.getItem(OFFLINE_VER_KEY);
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

        if (!isOnline) {
            // Ngoại tuyến: TUYỆT ĐỐI không xoá IndexedDB dù lệch version — giữ bản cũ để người dùng vẫn học được
            if (cachedBundle) {
                syncState = 'ready';
                updateUIBadge();
            }
        } else if (storedVer === DATA_VERSION && cachedBundle && cachedBundle.version === DATA_VERSION) {
            syncState = 'ready';
            updateUIBadge();
            preloadActiveCurriculum();
        }

        // Tự tải Core Bundle ở nền khi có mạng và lệch data version hoặc IDB chưa có
        if (isOnline && (localStorage.getItem(OFFLINE_VER_KEY) !== DATA_VERSION || !cachedBundle || cachedBundle.version !== DATA_VERSION)) {
            const runSync = () => {
                if (localStorage.getItem(OFFLINE_VER_KEY) === DATA_VERSION && cachedBundle && cachedBundle.version === DATA_VERSION) {
                    preloadActiveCurriculum();
                    return;
                }
                syncCore().then(() => {
                    preloadActiveCurriculum();
                }).catch(() => {});
            };
            if ('requestIdleCallback' in window) {
                requestIdleCallback(runSync, { timeout: 5000 });
            } else {
                setTimeout(runSync, 2500);
            }
        }

        // Lắng nghe trạng thái mạng
        window.addEventListener('online', () => {
            updateUIBadge();
            if (localStorage.getItem(OFFLINE_VER_KEY) !== DATA_VERSION || !cachedBundle || cachedBundle.version !== DATA_VERSION) {
                syncCore().then(() => preloadActiveCurriculum()).catch(() => {});
            }
        });
        window.addEventListener('offline', async () => {
            if (!cachedBundle) {
                try { await whenReady(); } catch (e) {}
            }
            updateUIBadge();
        });
    }

    function scheduleInit() {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            init();
            return;
        }
        // Khi đang online, chờ trang load + splash kết thúc (~2.5s) để không tranh CPU/IO lúc mở app
        setTimeout(() => {
            if ('requestIdleCallback' in window) {
                requestIdleCallback(() => init(), { timeout: 3000 });
            } else {
                init();
            }
        }, 2500);
    }

    // Hydrate IndexedDB ngay lập tức (async non-blocking) để isCurriculumDownloaded / getBundle sẵn sàng sớm
    whenReady();

    if (document.readyState === 'complete') {
        scheduleInit();
    } else {
        window.addEventListener('load', scheduleInit, { once: true });
    }
})();
