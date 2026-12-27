(function () {
    'use strict';

    var vnhState = { currentGroupId: null, currentGroupName: '', currentGroupWords: [] };
    var vnhSaveModalCtx = { dictId: null, onDone: null };

    // Bảng pastel (đồng bộ tông với .pos-badge của vocab.php): [nền, chữ, viền]
    var PASTEL = [
        ['#EEF5FF', '#3B73C9', '#D6E4FA'], ['#FFF4E5', '#C05E10', '#FAE0C0'],
        ['#EEFAF3', '#2E8B57', '#CDEEDD'], ['#F3EEFF', '#7C4DDC', '#E0D4FB'],
        ['#FFEEF5', '#B83573', '#FAD3E4'], ['#EEFAFA', '#187A80', '#CCEBED'],
        ['#FFF0EE', '#D6503A', '#FBD8D2'], ['#FDFBEE', '#836C00', '#F0E9C2'],
        ['#F0F2F8', '#4A5580', '#DCE0EC'], ['#FFF7EE', '#C47818', '#F7E3C8']
    ];
    // Bảng màu "hub" đồng bộ với Learning Hub ở Trang chủ (gradient + shadow màu + icon watermark mờ)
    // — dùng cho mọi thẻ pastel kiểu mới: TOCFL theo Level, Từ vựng theo chủ đề, Sổ tay cá nhân.
    var HUB_THEMES = [
        { grad: 'from-sky-50 to-white',     ring: 'ring-sky-100/70',     iconBg: 'from-sky-400 to-sky-600',       iconShadow: 'shadow-sky-500/30',     text: 'text-sky-600',     wm: 'text-sky-500/10',     hover: 'rgba(14,165,233,.35)' },
        { grad: 'from-blue-50 to-white',    ring: 'ring-blue-100/70',    iconBg: 'from-blue-400 to-blue-500',     iconShadow: 'shadow-blue-500/30',    text: 'text-blue-600',    wm: 'text-blue-500/10',    hover: 'rgba(59,130,246,.35)' },
        { grad: 'from-purple-50 to-white',  ring: 'ring-purple-100/70',  iconBg: 'from-purple-400 to-purple-500', iconShadow: 'shadow-purple-500/30',  text: 'text-purple-600',  wm: 'text-purple-500/10',  hover: 'rgba(168,85,247,.35)' },
        { grad: 'from-amber-50 to-white',   ring: 'ring-amber-100/70',   iconBg: 'from-amber-400 to-amber-500',   iconShadow: 'shadow-amber-500/30',   text: 'text-amber-600',   wm: 'text-amber-500/10',   hover: 'rgba(245,158,11,.35)' },
        { grad: 'from-rose-50 to-white',    ring: 'ring-rose-100/70',    iconBg: 'from-rose-400 to-rose-500',     iconShadow: 'shadow-rose-500/30',    text: 'text-rose-600',    wm: 'text-rose-500/10',    hover: 'rgba(244,63,94,.35)' },
        { grad: 'from-emerald-50 to-white', ring: 'ring-emerald-100/70', iconBg: 'from-emerald-400 to-emerald-500', iconShadow: 'shadow-emerald-500/30', text: 'text-emerald-600', wm: 'text-emerald-500/10', hover: 'rgba(16,185,129,.35)' },
        { grad: 'from-cyan-50 to-white',    ring: 'ring-cyan-100/70',    iconBg: 'from-cyan-400 to-cyan-500',     iconShadow: 'shadow-cyan-500/30',    text: 'text-cyan-600',    wm: 'text-cyan-500/10',    hover: 'rgba(6,182,212,.35)' },
        { grad: 'from-teal-50 to-white',    ring: 'ring-teal-100/70',    iconBg: 'from-teal-400 to-teal-500',     iconShadow: 'shadow-teal-500/30',    text: 'text-teal-600',    wm: 'text-teal-500/10',    hover: 'rgba(20,184,166,.35)' },
        { grad: 'from-indigo-50 to-white',  ring: 'ring-indigo-100/70',  iconBg: 'from-indigo-400 to-indigo-500', iconShadow: 'shadow-indigo-500/30',  text: 'text-indigo-600',  wm: 'text-indigo-500/10',  hover: 'rgba(99,102,241,.35)' },
        { grad: 'from-fuchsia-50 to-white', ring: 'ring-fuchsia-100/70', iconBg: 'from-fuchsia-400 to-fuchsia-500', iconShadow: 'shadow-fuchsia-500/30', text: 'text-fuchsia-600', wm: 'text-fuchsia-500/10', hover: 'rgba(217,70,239,.35)' },
        { grad: 'from-orange-50 to-white',  ring: 'ring-orange-100/70',  iconBg: 'from-orange-400 to-orange-500', iconShadow: 'shadow-orange-500/30',  text: 'text-orange-600',  wm: 'text-orange-500/10',  hover: 'rgba(249,115,22,.35)' },
        { grad: 'from-violet-50 to-white',  ring: 'ring-violet-100/70',  iconBg: 'from-violet-400 to-violet-500', iconShadow: 'shadow-violet-500/30',  text: 'text-violet-600',  wm: 'text-violet-500/10',  hover: 'rgba(139,92,246,.35)' }
    ];
    // Đưa modal ra thẳng <body> (position:fixed không bị giới hạn bởi ancestor có transform,
    // và không bị ẩn theo khi #view-vocab-notebook-hub đang hidden).
    var saveModal = document.getElementById('vnh-save-modal-backdrop');
    if (saveModal && saveModal.parentElement !== document.body) document.body.appendChild(saveModal);

    var vnhStaticLoaded = false;
    window.vnhOnOpen = function () {
        vnhLoadGroups();
        if (!vnhStaticLoaded) {
            vnhStaticLoaded = true;
            vnhLoadRoadmap();
            vnhLoadTocflCounts();
            vnhLoadDictTags();
            vnhLoadDictTagsMajor();
        }
    };

    // ============ Modal chọn sổ tay khi bấm bookmark ============
    function vnhEscHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    var NB_STORAGE_KEY = 'hanzi_notebook_groups_v1';
    function nbLoadStore() {
        try {
            var raw = localStorage.getItem(NB_STORAGE_KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length) return parsed;
            }
        } catch (e) {}
        return [{ id: 1, group_id: 1, name: 'Từ vựng yêu thích', words: [] }];
    }
    function nbSaveStore(groups) {
        try { localStorage.setItem(NB_STORAGE_KEY, JSON.stringify(groups)); } catch (e) {}
    }
    function nbToast(msg) {
        if (typeof window.showToast === 'function') window.showToast(msg);
    }
    window.vnhOpenSaveModal = function (dictId, onDone) {
        vnhSaveModalCtx = { dictId: dictId, onDone: onDone };
        var modal = document.getElementById('vnh-save-modal-backdrop');
        if (modal) {
            if (typeof window.uiCancelCloseModal === 'function') window.uiCancelCloseModal(modal);
            modal.classList.remove('hidden', 'is-closing', 'ui-modal-closing');
        }
        var box = document.getElementById('vnh-save-modal-groups');
        var groups = nbLoadStore();
        if (!groups.length) {
            box.innerHTML = '<div class="text-center text-slate-400 text-xs py-2">Chưa có sổ tay riêng nào.</div>';
            return;
        }
        box.innerHTML = groups.map(function (g) {
            var gid = Number(g.group_id || g.id || 1) || 1;
            var cnt = Array.isArray(g.words) ? g.words.length : 0;
            return '<button onclick="vnhSaveModalPick(' + gid + ')" class="w-full text-left px-4 py-3 rounded-xl bg-slate-50 hover:bg-amber-50 font-bold text-sm text-slate-600 flex items-center justify-between transition-colors">' +
                '<span><i class="fa-solid fa-book-bookmark text-primary mr-2"></i>' + vnhEscHtml(g.name) + '</span>' +
                '<span class="text-xs text-slate-400">' + cnt + ' từ</span></button>';
        }).join('');
    };
    window.vnhCloseSaveModal = function () {
        var modal = document.getElementById('vnh-save-modal-backdrop');
        if (!modal) return;
        if (typeof window.uiCloseModal === 'function') window.uiCloseModal(modal);
        else modal.classList.add('hidden');
    };
    function nbResolveEntryById(dictId) {
        if (window.dictCurrentEntry && String(window.dictCurrentEntry.dict_id) === String(dictId)) {
            var e = window.dictCurrentEntry;
            return {
                dict_id: e.dict_id, vocab_id: e.dict_id, hanzi: e.hanzi, pinyin: e.pinyin,
                first_meaning_vi: e.first_meaning_vi || (e.senses && e.senses[0] ? e.senses[0].meaning_vi : '') || e.definition || '',
                definition: e.definition || (e.senses && e.senses[0] ? e.senses[0].meaning_vi : '') || '',
                part_of_speech: e.part_of_speech || 'Từ vựng'
            };
        }
        if (typeof dictOfflineDetailById === 'function') {
            var off = dictOfflineDetailById(Number(dictId));
            if (off) return {
                dict_id: off.dict_id, vocab_id: off.dict_id, hanzi: off.hanzi, pinyin: off.pinyin,
                first_meaning_vi: (off.senses && off.senses[0] ? off.senses[0].meaning_vi : '') || '',
                definition: (off.senses && off.senses[0] ? off.senses[0].meaning_vi : '') || '',
                part_of_speech: 'Từ vựng'
            };
        }
        return null;
    }
    window.vnhSaveModalPick = function (groupId) {
        var dictId = vnhSaveModalCtx.dictId;
        var groups = nbLoadStore();
        var g = groups.find(function (x) { return Number(x.group_id || x.id) === Number(groupId || 1); }) || groups[0];
        if (g) {
            g.words = Array.isArray(g.words) ? g.words : [];
            var exists = g.words.some(function (w) { return String(w.dict_id || w.vocab_id) === String(dictId); });
            if (!exists) {
                var entry = nbResolveEntryById(dictId) || { dict_id: Number(dictId) || dictId, vocab_id: Number(dictId) || dictId };
                g.words.unshift(entry);
                nbSaveStore(groups);
                if (!entry.hanzi) {
                    fetch('/api.php?action=dict_lookup_detail&dict_id=' + encodeURIComponent(dictId))
                        .then(function (r) { return r.json(); })
                        .then(function (res) {
                            if (res && res.success && res.data) {
                                var cur = nbLoadStore();
                                var cg = cur.find(function (x) { return Number(x.group_id || x.id) === Number(g.group_id || g.id); });
                                var w = cg && (cg.words || []).find(function (it) { return String(it.dict_id || it.vocab_id) === String(dictId); });
                                if (w) {
                                    w.hanzi = res.data.hanzi || '';
                                    w.pinyin = res.data.pinyin || '';
                                    w.first_meaning_vi = res.data.first_meaning_vi || res.data.definition || '';
                                    w.definition = res.data.definition || w.first_meaning_vi || '';
                                    nbSaveStore(cur);
                                }
                            }
                        }).catch(function () {});
                }
            }
            nbToast(exists ? 'Từ đã có trong "' + g.name + '"' : 'Đã lưu vào "' + g.name + '"');
        }
        vnhCloseSaveModal();
        if (typeof vnhSaveModalCtx.onDone === 'function') vnhSaveModalCtx.onDone();
    };
    window.vnhSaveModalCreateGroup = function () {
        var name = prompt('Đặt tên sổ tay mới (VD: Sổ tay du lịch):');
        if (!name || !name.trim()) return;
        var groups = nbLoadStore();
        var nextId = groups.reduce(function (m, g) { return Math.max(m, Number(g.group_id || g.id || 0)); }, 0) + 1;
        groups.push({ id: nextId, group_id: nextId, name: name.trim(), words: [] });
        nbSaveStore(groups);
        vnhSaveModalPick(nextId);
    };

    // ============ Danh sách bài học INLINE (không popup) ============
    function vnhShowLessonInline(title, lessons) {
        var wrap = document.getElementById('vnh-lesson-inline');
        var list = document.getElementById('vnh-lesson-inline-list');
        document.getElementById('vnh-lesson-inline-title').textContent = title;
        wrap.classList.remove('hidden');
        if (!lessons) { list.innerHTML = '<div class="col-span-full text-center text-slate-400 text-sm py-6"><i class="fa-solid fa-spinner fa-spin"></i></div>'; return; }
        if (!lessons.length) { list.innerHTML = '<div class="col-span-full text-center text-slate-400 text-sm py-6">Chưa có bài học nào.</div>'; return; }
        list.innerHTML = lessons.map(function (l) {
            var label = vnhEscHtml(l.lesson || ('Bài ' + l.lesson_id));
            return '<button type="button" class="vnh-lesson" onclick="vnhGoToVocab(' + l.lesson_id + ', ' + (l.book_id || 'null') + ')">' +
                '<span class="l-name truncate">' + label + '</span>' +
                '<span class="l-count">' + (l.vocab_count || 0) + ' từ</span>' +
            '</button>';
        }).join('');
        wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    window.vnhCloseLessonInline = function () {
        document.getElementById('vnh-lesson-inline').classList.add('hidden');
        document.querySelectorAll('.vnh-book').forEach(function (b) { b.classList.remove('active'); });
    };
    // Đi tới /vocab GỐC — tái dùng cơ chế "resume" của trang chính (đồng bộ dropdown
    // giáo trình + bài, tải từ vựng và render đúng theo thuật toán cũ).
    window.vnhGoToVocab = function (lessonId, bookId) {
        if (typeof switchTab === 'function') switchTab('vocab');
        window.__resume = { book_id: bookId, lesson_id: lessonId };
        var sb = document.getElementById('select-book');
        if (sb && sb.options && sb.options.length > 1 && bookId) {
            sb.value = bookId;
            if (typeof loadLessons === 'function') {
                loadLessons(bookId);
                return;
            }
        }
        if (bookId && typeof loadBooksAll === 'function') {
            loadBooksAll();
        } else if (typeof loadVocabulariesAndContent === 'function') {
            var sel = document.getElementById('select-lesson'); if (sel) sel.value = lessonId;
            var done = function () { if (typeof renderVocabList === 'function') renderVocabList(); };
            try { var p = loadVocabulariesAndContent(lessonId); if (p && p.then) p.then(done, done); else done(); }
            catch (e) { done(); }
        }
    };

    // ============ Giáo trình (có ảnh bìa) ============
    function vnhGetBookImage(book, typeLabel) {
        var numMatch = String((book && book.book) || '').match(/\d+/);
        var n = numMatch ? numMatch[0] : '';
        var t = (typeLabel || '') + ' ' + ((book && book.book) || '');
        if (!n) return null;
        var imgBase = window.location.hostname.includes('github.io') ? 'data/image_cache/' : '/image/';
        if (/TOCFL/i.test(t)) return { src: imgBase + 'tocfl-' + n + '.webp?v=3', alts: [] };
        if (/Đương\s*Đại|當代/i.test(t)) return { src: imgBase + 'Daidai' + n + '.webp?v=3', alts: [imgBase + 'Dangdai' + n + '.webp?v=3'] };
        if (/Thời\s*Đại|時代/i.test(t)) return { src: imgBase + 'Shidai' + n + '.webp?v=3', alts: [] };
        return null;
    }

    function vnhBookCover(book, typeLabel, idx) {
        var p = PASTEL[idx % PASTEL.length];
        var fb = '<div class="w-full h-full flex items-center justify-center" style="background:' + p[0] + '"><i class="fa-solid fa-book text-lg" style="color:' + p[1] + '"></i></div>';
        var s = vnhGetBookImage(book, typeLabel);
        if (s && s.src) {
            var alts = s.alts ? JSON.stringify(s.alts).replace(/"/g, '&quot;') : '[]';
            return '<img src="' + s.src + '" loading="lazy" decoding="async" data-alts=\'' + alts + '\' class="w-full h-full object-cover" onerror="vnhBookImgError(this)">' +
                '<div class="vnh-book-fb hidden absolute inset-0">' + fb + '</div>';
        }
        return fb;
    }
    window.vnhBookImgError = function (img) {
        var alts = [];
        try { alts = JSON.parse(img.getAttribute('data-alts') || '[]'); } catch (e) { alts = []; }
        if (alts.length) { var n = alts.shift(); img.setAttribute('data-alts', JSON.stringify(alts)); img.src = n; return; }
        img.style.display = 'none';
        var fb = img.parentElement ? img.parentElement.querySelector('.vnh-book-fb') : null;
        if (fb) fb.classList.remove('hidden');
    };

    function vnhLoadRoadmap() {
        var req = (typeof window.getCurriculumsCached === 'function')
            ? window.getCurriculumsCached()
            : Promise.resolve([]);
        req.then(function (types) {
            var dd = (types || []).find(function (t) { return /đương\s*đại/i.test(t.name || ''); });
            var sd = (types || []).find(function (t) { return /thời\s*đại/i.test(t.name || ''); });
            if (dd) vnhLoadBooks(dd, 'vnh-daidai-row', 'vnh-daidai-count', 'Đương Đại'); else document.getElementById('vnh-daidai-count').textContent = '0 cuốn';
            if (sd) vnhLoadBooks(sd, 'vnh-shidai-row', 'vnh-shidai-count', 'Thời Đại'); else document.getElementById('vnh-shidai-count').textContent = '0 cuốn';
        }).catch(function () {});
    }
    function vnhLoadBooks(type, rowId, countId, label) {
        fetch('/api.php?action=get_books&curriculum_id=' + type.id).then(function (r) { return r.json(); }).then(function (books) {
            books = (books || []).slice().sort(function (a, b) { return parseInt(a.book_id, 10) - parseInt(b.book_id, 10); });
            document.getElementById(countId).textContent = books.length + ' cuốn';
            var row = document.getElementById(rowId);
            if (!books.length) { row.innerHTML = '<div class="col-span-full text-slate-400 text-xs py-3 text-center">Chưa có dữ liệu.</div>'; return; }
            row.innerHTML = books.map(function (b, i) {
                var name = (b.book || ('Sách ' + b.book_id)).split('|')[0].trim();
                var escName = vnhEscHtml(name);
                return '<button type="button" class="vnh-book" data-book-id="' + b.book_id + '" data-bname="' + escName + '" onclick="vnhSelectBook(' + b.book_id + ', this.dataset.bname, this)">' +
                    '<div class="b-cover">' + vnhBookCover(b, label, i) + '<div class="b-play"><i class="fa-solid fa-play"></i></div></div>' +
                    '<div class="b-label">' + escName + '</div>' +
                '</button>';
            }).join('');
        }).catch(function () {});
    }
    window.vnhSelectBook = function (bookId, bookName, el) {
        document.querySelectorAll('.vnh-book').forEach(function (b) { b.classList.remove('active'); });
        if (el) el.classList.add('active');
        vnhShowLessonInline('Bài học — ' + bookName, null);
        fetch('/api.php?action=get_lessons&book_id=' + bookId).then(function (r) { return r.json(); }).then(function (ls) {
            vnhShowLessonInline('Bài học — ' + bookName, ls);
        }).catch(function () { vnhShowLessonInline('Bài học — ' + bookName, []); });
    };

    // ============ TOCFL theo Level ============
    function vnhLoadTocflCounts() {
        var row = document.getElementById('vnh-tocfl-row');
        var bandNames = ['Band A1', 'Band A2', 'Band B1', 'Band B2', 'Band C1', 'Band C2'];
        var render = function (counts) {
            var html = '';
            for (var lvl = 1; lvl <= 6; lvl++) {
                var th = HUB_THEMES[(lvl - 1) % HUB_THEMES.length];
                var cnt = counts[String(lvl)];
                var bandLabel = bandNames[lvl - 1];
                html += '<button type="button" class="vnh-hub-card group relative overflow-hidden text-left flex flex-col rounded-2xl p-3.5 sm:p-4 bg-gradient-to-br ' + th.grad + ' ring-1 ' + th.ring + ' shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:-translate-y-1.5 transition-all duration-300 cursor-pointer" style="--hub-shadow:' + th.hover + '" onclick="vnhSelectTocflLevel(' + lvl + ')">' +
                        '<i class="fa-solid fa-certificate absolute -right-2 -bottom-2 text-5xl ' + th.wm + ' group-hover:scale-110 group-hover:-rotate-6 transition-transform duration-500 pointer-events-none"></i>' +
                        '<span class="relative z-10 w-9 h-9 rounded-xl bg-gradient-to-br ' + th.iconBg + ' text-white flex items-center justify-center text-xs shadow-lg ' + th.iconShadow + ' mb-2.5 group-hover:scale-110 group-hover:-rotate-3 transition-transform"><i class="fa-solid fa-certificate"></i></span>' +
                        '<h4 class="relative z-10 font-black text-slate-800 text-[12.5px] sm:text-[13px] leading-tight">TOCFL ' + lvl + '</h4>' +
                        '<p class="relative z-10 text-slate-500 text-[11px] mt-1 font-medium">' + bandLabel + ' · ' + (cnt !== undefined ? cnt + ' từ' : '—') + '</p>' +
                        '<span class="hub-arrow relative z-10 mt-auto pt-1.5 inline-flex items-center gap-1 ' + th.text + ' text-[10.5px] font-black">Học từ vựng <i class="fa-solid fa-arrow-right text-[8px]"></i></span>' +
                    '</button>';
            }
            row.innerHTML = html;
        };
        fetch('/admin_content_api.php?action=get_dictionary_stats').then(function (r) { return r.json(); }).then(function (res) {
            var c = {};
            if (res && res.success && res.band_dist) res.band_dist.forEach(function (r2) { c[String(r2.tocfl_band)] = r2.cnt; });
            render(c);
        }).catch(function () { render({}); });
    }

    // Bấm thẻ TOCFL Level -> chuyển thẳng sang tab Từ vựng với giáo trình TOCFL tương ứng
    window.vnhSelectTocflLevel = function (level) {
        var map = {
            1: { book_id: 11, lesson_id: 139 },
            2: { book_id: 12, lesson_id: 140 },
            3: { book_id: 13, lesson_id: 141 },
            4: { book_id: 14, lesson_id: 142 },
            5: { book_id: 15, lesson_id: 143 },
            6: { book_id: 16, lesson_id: 144 }
        };
        var target = map[level];
        if (target && typeof vnhGoToVocab === 'function') {
            vnhGoToVocab(target.lesson_id, target.book_id);
        }
    };

    // ============ Từ vựng theo chủ đề (Dictionary tag) — thẻ "hub" pastel + icon chìm ============
    function vnhHubCard(t, i) {
        var th = HUB_THEMES[i % HUB_THEMES.length];
        var cnt = parseInt(t.word_count, 10) || 0;
        var icon = vnhEscHtml(t.icon_class || 'fa-solid fa-tag');
        var escName = vnhEscHtml(t.tag_name);
        var empty = cnt === 0;
        return '<button type="button" class="vnh-hub-card' + (empty ? ' is-empty' : '') + ' group relative overflow-hidden text-left flex flex-col rounded-2xl p-3.5 sm:p-4 bg-gradient-to-br ' + th.grad + ' ring-1 ' + th.ring + ' shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:-translate-y-1.5 transition-all duration-300" style="--hub-shadow:' + th.hover + '" data-tname="' + escName + '"' +
            (empty ? ' disabled' : ' onclick="vnhSelectDictTag(' + t.tag_id + ', this.dataset.tname)"') + '>' +
                '<i class="' + icon + ' absolute -right-2 -bottom-2 text-5xl ' + th.wm + ' group-hover:scale-110 group-hover:-rotate-6 transition-transform duration-500 pointer-events-none"></i>' +
                '<span class="relative z-10 w-9 h-9 rounded-xl bg-gradient-to-br ' + th.iconBg + ' text-white flex items-center justify-center text-xs shadow-lg ' + th.iconShadow + ' mb-2.5 group-hover:scale-110 group-hover:-rotate-3 transition-transform"><i class="' + icon + '"></i></span>' +
                '<h4 class="relative z-10 font-black text-slate-800 text-[12.5px] sm:text-[13px] leading-tight">' + escName + '</h4>' +
                '<p class="relative z-10 text-slate-500 text-[11px] mt-1 font-medium">' + (cnt > 0 ? cnt + ' từ' : 'Đang cập nhật') + '</p>' +
                (empty ? '' : '<span class="hub-arrow relative z-10 mt-auto pt-1.5 inline-flex items-center gap-1 ' + th.text + ' text-[10.5px] font-black">Xem <i class="fa-solid fa-arrow-right text-[8px]"></i></span>') +
            '</button>';
    }
    function vnhLoadDictTags() {
        fetch('/api.php?action=get_dict_tags&category=doi-song').then(function (r) { return r.json(); }).then(function (res) {
            var grid = document.getElementById('vnh-tag-grid');
            var tags = (res && res.success && Array.isArray(res.data)) ? res.data : [];
            grid.innerHTML = tags.map(vnhHubCard).join('');
        }).catch(function () { document.getElementById('vnh-tag-grid').innerHTML = ''; });
    }
    function vnhLoadDictTagsMajor() {
        fetch('/api.php?action=get_dict_tags&category=chuyen-nganh').then(function (r) { return r.json(); }).then(function (res) {
            var grid = document.getElementById('vnh-major-grid');
            var tags = (res && res.success && Array.isArray(res.data)) ? res.data : [];
            grid.innerHTML = tags.map(vnhHubCard).join('');
        }).catch(function () { document.getElementById('vnh-major-grid').innerHTML = ''; });
    }
    // Bấm thẻ chủ đề -> điều hướng thẳng sang tab /vocab với đúng danh sách từ của chủ đề đó
    // (tái dùng vocabData/filteredVocabData toàn cục của vocab.php + switchTab('vocab') tự gọi renderVocabList()).
    window.vnhSelectDictTag = function (tagId, tagName) {
        fetch('/api.php?action=get_vocab_by_tag&tag_id=' + tagId).then(function (r) { return r.json(); }).then(function (res) {
            var words = (res && res.success && Array.isArray(res.data)) ? res.data : [];
            if (!words.length) { alert('Chủ đề "' + tagName + '" chưa có từ vựng.'); return; }
            window.__isCustomVocabActive = true;
            window.__customVocabTitle = tagName;
            window.__lastLoadedLessonId = null;
            vocabData = words.map(function (w) {
                return Object.assign({}, w, {
                    vocab_id: w.dict_id || w.id || w.vocab_id,
                    dict_id: w.dict_id || w.id || w.vocab_id,
                    definition: w.definition || w.first_meaning_vi || w.meaning_vi || ''
                });
            });
            if (typeof filteredVocabData !== 'undefined') filteredVocabData = vocabData.slice();
            if (typeof selectedBand !== 'undefined') selectedBand = 0;
            switchTab('vocab');
        }).catch(function () { alert('Lỗi tải từ vựng theo chủ đề.'); });
    };

    // ============ Sổ tay cá nhân — cùng style thẻ "hub" pastel + icon chìm với khối chủ đề ============
    function vnhGroupCard(g, i) {
        var th = HUB_THEMES[i % HUB_THEMES.length];
        var icon = 'fa-solid fa-book-bookmark';
        var gid = Number(g.group_id || g.id || 1) || 1;
        var cnt = (typeof g.word_count !== 'undefined') ? g.word_count : (Array.isArray(g.words) ? g.words.length : 0);
        var escName = vnhEscHtml(g.name);
        return '<button type="button" class="vnh-hub-card group relative overflow-hidden text-left flex flex-col rounded-2xl p-3.5 sm:p-4 bg-gradient-to-br ' + th.grad + ' ring-1 ' + th.ring + ' shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:-translate-y-1.5 transition-all duration-300" style="--hub-shadow:' + th.hover + '" data-gname="' + escName + '" onclick="vnhOpenGroupDetail(' + gid + ', this.dataset.gname)">' +
                '<i class="' + icon + ' absolute -right-2 -bottom-2 text-5xl ' + th.wm + ' group-hover:scale-110 group-hover:-rotate-6 transition-transform duration-500 pointer-events-none"></i>' +
                '<span class="relative z-10 w-9 h-9 rounded-xl bg-gradient-to-br ' + th.iconBg + ' text-white flex items-center justify-center text-xs shadow-lg ' + th.iconShadow + ' mb-2.5 group-hover:scale-110 group-hover:-rotate-3 transition-transform"><i class="' + icon + '"></i></span>' +
                '<h4 class="relative z-10 font-black text-slate-800 text-[12.5px] sm:text-[13px] leading-tight truncate">' + escName + '</h4>' +
                '<p class="relative z-10 text-slate-500 text-[11px] mt-1 font-medium">' + cnt + ' từ</p>' +
                '<span class="hub-arrow relative z-10 mt-auto pt-1.5 inline-flex items-center gap-1 ' + th.text + ' text-[10.5px] font-black">Mở <i class="fa-solid fa-arrow-right text-[8px]"></i></span>' +
            '</button>';
    }
    function vnhLoadGroups() {
        var grid = document.getElementById('vnh-groups-grid');
        var empty = document.getElementById('vnh-groups-empty');
        var groups = nbLoadStore();
        if (!groups.length) { grid.innerHTML = ''; if (empty) empty.classList.remove('hidden'); return; }
        if (empty) empty.classList.add('hidden');
        grid.innerHTML = groups.map(vnhGroupCard).join('');
    }
    window.vnhCreateGroup = function () {
        var name = prompt('Đặt tên sổ tay mới (VD: Sổ tay du lịch):');
        if (!name || !name.trim()) return;
        var groups = nbLoadStore();
        var nextId = groups.reduce(function (m, g) { return Math.max(m, Number(g.group_id || g.id || 0)); }, 0) + 1;
        groups.push({ id: nextId, group_id: nextId, name: name.trim(), words: [] });
        nbSaveStore(groups);
        vnhLoadGroups();
        nbToast('Đã tạo sổ tay "' + name.trim() + '"');
    };
    window.vnhOpenGroupDetail = function (groupId, name) {
        vnhState.currentGroupId = groupId;
        vnhState.currentGroupName = name;
        document.getElementById('vnh-group-detail-name').textContent = name;
        document.getElementById('vnh-groups-view').classList.add('hidden');
        document.getElementById('vnh-group-detail').classList.remove('hidden');
        document.getElementById('vnh-add-word-input').value = '';
        document.getElementById('vnh-add-word-dropdown').classList.add('hidden');
        vnhLoadGroupWords();
    };
    window.vnhCloseGroupDetail = function () {
        vnhState.currentGroupId = null;
        document.getElementById('vnh-group-detail').classList.add('hidden');
        document.getElementById('vnh-groups-view').classList.remove('hidden');
        vnhLoadGroups();
    };
    var vnhWordsSeq = 0;
    function vnhLoadGroupWords() {
        var box = document.getElementById('vnh-group-words');
        var empty = document.getElementById('vnh-group-words-empty');
        ++vnhWordsSeq;
        var groups = nbLoadStore();
        var g = groups.find(function (x) { return Number(x.group_id || x.id) === Number(vnhState.currentGroupId); });
        vnhState.currentGroupWords = (g && Array.isArray(g.words)) ? g.words : [];
        if (!vnhState.currentGroupWords.length) { box.innerHTML = ''; empty.classList.remove('hidden'); return; }
        empty.classList.add('hidden');
        box.innerHTML = vnhState.currentGroupWords.map(function (v) {
            var hz = v.hanzi || ('#' + (v.dict_id || v.vocab_id));
            var simp = (typeof converterT2S === 'function' && v.hanzi) ? converterT2S(v.hanzi) : '';
            var dual = (simp && simp !== v.hanzi) ? (v.hanzi + '（' + simp + '）') : hz;
            var meaning = v.first_meaning_vi || v.definition || v.meaning_vi || '';
            var did = v.dict_id || v.vocab_id;
            return '<div class="vnh-word-row hover:border-primary/40 transition-colors" data-dict-id="' + vnhEscHtml(did) + '" data-hanzi="' + encodeURIComponent(v.hanzi || '') + '">' +
                '<div class="min-w-0 flex-1 cursor-pointer" onclick="vnhWordClick(this)">' +
                    '<div class="vnh-word-hanzi truncate font-tc text-slate-800">' + vnhEscHtml(dual) + '</div>' +
                    '<div class="text-[11px] text-slate-400 truncate mt-0.5">' + vnhEscHtml(v.pinyin || '') + (meaning ? ' · ' + vnhEscHtml(meaning) : '') + '</div>' +
                '</div>' +
                '<button type="button" class="w-8 h-8 rounded-full text-slate-400 hover:text-primary hover:bg-slate-100 flex items-center justify-center shrink-0 transition-colors" onclick="vnhWordAudio(this, event)" title="Phát âm"><i class="fa-solid fa-volume-high text-xs pointer-events-none"></i></button>' +
                '<button type="button" class="w-7 h-7 rounded-full text-slate-300 hover:text-td-red hover:bg-red-50 flex items-center justify-center shrink-0 transition-colors" onclick="vnhRemoveGroupWord(' + did + ')" title="Xóa khỏi sổ tay"><i class="fa-solid fa-trash-can text-xs pointer-events-none"></i></button>' +
            '</div>';
        }).join('');
    }
    window.vnhWordClick = function(el) {
        var row = el.closest('.vnh-word-row');
        var did = row ? row.dataset.dictId : null;
        if (did && typeof openDictDetailModal === 'function') openDictDetailModal(did);
    };
    window.vnhWordAudio = function(btn, ev) {
        if (ev) ev.stopPropagation();
        var row = btn.closest('.vnh-word-row');
        var hz = row ? decodeURIComponent(row.dataset.hanzi || '') : '';
        if (hz && typeof playTTS === 'function') playTTS(encodeURIComponent(hz), ev);
    };
    window.vnhRemoveGroupWord = function (dictId) {
        var groups = nbLoadStore();
        var g = groups.find(function (x) { return Number(x.group_id || x.id) === Number(vnhState.currentGroupId); });
        if (g && Array.isArray(g.words)) {
            g.words = g.words.filter(function (w) { return String(w.dict_id || w.vocab_id) !== String(dictId); });
            nbSaveStore(groups);
        }
        vnhLoadGroupWords();
        nbToast('Đã xóa khỏi sổ tay');
    };
    window.vnhDeleteGroup = function () {
        if (!confirm('Xóa sổ tay "' + vnhState.currentGroupName + '"? Toàn bộ từ đã lưu trong sổ tay này sẽ mất.')) return;
        var groups = nbLoadStore().filter(function (x) { return Number(x.group_id || x.id) !== Number(vnhState.currentGroupId); });
        nbSaveStore(groups);
        vnhCloseGroupDetail();
        nbToast('Đã xóa sổ tay');
    };
    var vnhAddWordTimer = null;
    var vnhLastSearchResults = [];
    window.vnhAddWordSearch = function () {
        clearTimeout(vnhAddWordTimer);
        vnhAddWordTimer = setTimeout(function () {
            var q = document.getElementById('vnh-add-word-input').value.trim();
            var dd = document.getElementById('vnh-add-word-dropdown');
            if (!q) { dd.classList.add('hidden'); dd.innerHTML = ''; return; }
            fetch('/api.php?action=dict_lookup_search&q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (res) {
                var entries = (res.success && res.data) ? res.data : [];
                vnhLastSearchResults = entries;
                if (!entries.length) { dd.innerHTML = '<div class="p-3 text-xs text-slate-400 font-medium">Không tìm thấy từ phù hợp.</div>'; dd.classList.remove('hidden'); return; }
                dd.innerHTML = entries.slice(0, 10).map(function (e) {
                    return '<button type="button" class="w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-slate-50 border-b border-slate-50 last:border-none text-xs" onclick="vnhAddWordToGroup(' + Number(e.dict_id) + ')">' +
                        '<span class="font-black text-slate-700 font-tc">' + vnhEscHtml(e.hanzi) + '</span>' +
                        '<span class="text-slate-400">' + vnhEscHtml(e.pinyin || '') + '</span>' +
                        '<span class="text-slate-500 truncate flex-1">' + vnhEscHtml(e.first_meaning_vi || e.definition || '') + '</span>' +
                    '</button>';
                }).join('');
                dd.classList.remove('hidden');
            }).catch(function () {});
        }, 150);
    };
    window.vnhAddWordToGroup = function (dictId) {
        var foundEntry = (vnhLastSearchResults || []).find(function (x) { return String(x.dict_id) === String(dictId); });
        var groups = nbLoadStore();
        var g = groups.find(function (x) { return Number(x.group_id || x.id) === Number(vnhState.currentGroupId); });
        if (!g) return;
        g.words = Array.isArray(g.words) ? g.words : [];
        var exists = g.words.some(function (w) { return String(w.dict_id || w.vocab_id) === String(dictId); });
        if (!exists) {
            var entry = foundEntry ? {
                dict_id: foundEntry.dict_id,
                vocab_id: foundEntry.dict_id,
                hanzi: foundEntry.hanzi,
                pinyin: foundEntry.pinyin,
                first_meaning_vi: foundEntry.first_meaning_vi || foundEntry.definition || '',
                definition: foundEntry.definition || foundEntry.first_meaning_vi || '',
                part_of_speech: foundEntry.part_of_speech || 'Từ vựng'
            } : (nbResolveEntryById(dictId) || { dict_id: dictId, vocab_id: dictId });
            g.words.unshift(entry);
            nbSaveStore(groups);
        }
        document.getElementById('vnh-add-word-input').value = '';
        document.getElementById('vnh-add-word-dropdown').classList.add('hidden');
        vnhLoadGroupWords();
        nbToast(exists ? 'Từ đã có trong sổ tay' : 'Đã thêm vào sổ tay');
    };
    window.vnhViewAsVocabList = function () {
        if (!vnhState.currentGroupWords || !vnhState.currentGroupWords.length) { alert('Sổ tay này chưa có từ nào.'); return; }
        window.__isCustomVocabActive = true;
        window.__customVocabTitle = vnhState.currentGroupName || 'Sổ tay cá nhân';
        window.__lastLoadedLessonId = null;
        vocabData = vnhState.currentGroupWords.map(function (it) {
            return Object.assign({}, it, {
                vocab_id: it.vocab_id || it.dict_id,
                dict_id: it.dict_id || it.vocab_id,
                definition: it.definition || it.first_meaning_vi || it.meaning_vi || ''
            });
        });
        if (typeof filteredVocabData !== 'undefined') filteredVocabData = vocabData.slice();
        if (typeof selectedBand !== 'undefined') selectedBand = 0;
        switchTab('vocab');
    };

    window.vnhReviewFlashcard = function () {
        if (!vnhState.currentGroupWords.length) { alert('Sổ tay này chưa có từ nào để ôn tập.'); return; }
        var customWords = vnhState.currentGroupWords.map(function (it) {
            return Object.assign({}, it, {
                vocab_id: it.vocab_id || it.dict_id,
                dict_id: it.dict_id || it.vocab_id,
                definition: it.definition || it.first_meaning_vi || it.meaning_vi || ''
            });
        });
        window.__isNotebookFlashcard = true;
        window.__customFlashcardList = (typeof expandFlashcardVocab === 'function') ? expandFlashcardVocab(customWords) : customWords.slice();
        flashcardList = window.__customFlashcardList.slice();
        currentFlashcardIdx = 0;
        currentExamplePlayIdx = 0;
        var inner = document.getElementById('flashcard-inner');
        if (inner) inner.classList.remove('rotate-y-180');
        if (typeof updateFlashcardUI === 'function') updateFlashcardUI();
        switchTab('flashcard');
    };
})();
