/* Hanzi Diary Core Application Logic (extracted from index.html for non-blocking parse & independent caching) */

let selectedBand = 0; // 0 = tất cả, 1-6 = band cụ thể, -1 = chưa phân loại

    function setBandFilter(band) {
        selectedBand = band;
        document.querySelectorAll('.band-filter-btn').forEach(btn => {
            const b = parseInt(btn.dataset.band);
            const active = b === band;
            btn.classList.toggle('bg-primary', active && b >= 0);
            btn.classList.toggle('text-white', active && b >= 0);
            btn.classList.toggle('bg-slate-500', active && b < 0);
            btn.classList.toggle('bg-slate-100', !active && b >= 1);
            btn.classList.toggle('text-slate-600', !active);
        });
        filterVocab();
    }

    function filterVocab() {
        filteredVocabData = vocabData.filter(v => {
            const matchBand = selectedBand === 0 ||
                (selectedBand === -1 ? !v.tocfl_band : v.tocfl_band == selectedBand);
            return matchBand;
        });
        renderVocabList();
    }

    function renderVocabList() {
        if (typeof preloadAudio === 'function' && Array.isArray(filteredVocabData)) {
            const initialUrls = filteredVocabData.slice(0, 12).map(v => ttsLocalPath(v.hanzi));
            // Nạp trước ví dụ của 4 từ đầu tiên để khi bấm nghe là phát ngay 0ms
            filteredVocabData.slice(0, 4).forEach(v => {
                if (v && v.examples && v.examples.length > 0) {
                    v.examples.slice(0, 2).forEach(ex => {
                        const parsed = parseExamplePattern(getChar(ex.examples_hanzi));
                        if (parsed && parsed.sentence) initialUrls.push(ttsLocalPath(parsed.sentence));
                    });
                }
            });
            preloadAudio(initialUrls);
        }
        const container = document.getElementById('vocab-list-container');
        if (filteredVocabData.length === 0) {
            container.innerHTML = `<div class="flex flex-col items-center justify-center py-10 sm:py-20 text-slate-400"><i class="fa-solid fa-folder-open text-3xl sm:text-4xl mb-3 sm:mb-4 text-slate-300"></i><p class="font-medium text-sm sm:text-lg">Không tìm thấy từ vựng nào.</p></div>`;
            window.__renderedVocabKey = null;
            return;
        }
        window.__renderedVocabKey = (window.__lastLoadedLessonId || '') + '|' + (document.documentElement.getAttribute('data-charmode') || 'traditional') + '|' + (window.__isCustomVocabActive ? 1 : 0) + '|' + filteredVocabData.length;

        if (typeof window.__getSavedNotebookIds !== 'function') {
            window.__getSavedNotebookIds = function() {
                const ids = new Set();
                try {
                    const raw = localStorage.getItem('tocfl_notebook');
                    if (raw) {
                        const nb = JSON.parse(raw);
                        if (nb && Array.isArray(nb.words)) nb.words.forEach(w => ids.add(String(w)));
                        if (nb && nb.group_words && typeof nb.group_words === 'object') {
                            Object.values(nb.group_words).forEach(arr => {
                                if (Array.isArray(arr)) arr.forEach(w => ids.add(String(w)));
                            });
                        }
                    }
                } catch (e) {}
                return ids;
            };
        }
        const savedWordIds = window.__getSavedNotebookIds();
        
        let html = '';
        if (window.__isCustomVocabActive) {
            const safeCustomTitle = String(window.__customVocabTitle || 'Chủ đề').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
            html += `
            <div class="mb-4 flex items-center justify-between gap-3 bg-gradient-to-r from-primary/10 to-amber-500/10 border border-primary/20 rounded-2xl p-3.5 sm:p-4 shadow-sm">
                <div class="flex items-center gap-2.5 min-w-0">
                    <span class="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center text-xs shrink-0 shadow-sm"><i class="fa-solid fa-book-bookmark"></i></span>
                    <div class="min-w-0">
                        <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Sổ tay từ vựng</div>
                        <div class="text-sm sm:text-base font-black text-slate-800 truncate">${safeCustomTitle} (${filteredVocabData.length} từ)</div>
                    </div>
                </div>
                <button type="button" onclick="switchTab('vocab-notebook-hub')" class="px-3.5 py-1.5 rounded-xl bg-white text-primary hover:bg-primary hover:text-white border border-primary/20 text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 shadow-sm">
                    <i class="fa-solid fa-arrow-left"></i> <span>Quay lại sổ tay</span>
                </button>
            </div>`;
        }
        // ── POS colour helper ──────────────────────────────────
        function getPosClass(posRaw) {
            if (!posRaw) return 'pos-default';
            const p = posRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            if (p.includes('dong tu') || p.includes('verb') || p.includes('v.'))         return 'pos-verb';
            if (p.includes('danh tu') || p.includes('noun') || p.includes('n.'))         return 'pos-noun';
            if (p.includes('tinh tu') || p.includes('adj'))                              return 'pos-adj';
            if (p.includes('trang tu') || p.includes('pho tu') || p.includes('adv'))    return 'pos-adv';
            if (p.includes('gioi tu') || p.includes('prep'))                             return 'pos-prep';
            if (p.includes('lien tu') || p.includes('conj'))                             return 'pos-conj';
            if (p.includes('dai tu') || p.includes('pron'))                              return 'pos-pron';
            if (p.includes('luong tu') || p.includes('measure') || p.includes('cl.'))   return 'pos-meas';
            if (p.includes('tro tu') || p.includes('hu tu') || p.includes('particle') || p.includes('aux')) return 'pos-aux';
            if (p.includes('than tu') || p.includes('interj') || p.includes('excl'))    return 'pos-interj';
            return 'pos-default';
        }
        function getPosIcon(posRaw) {
            if (!posRaw) return '📝';
            const p = posRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            if (p.includes('dong tu') || p.includes('verb'))   return '▶';
            if (p.includes('danh tu') || p.includes('noun'))   return '◆';
            if (p.includes('tinh tu') || p.includes('adj'))    return '✦';
            if (p.includes('trang tu') || p.includes('adv'))   return '◈';
            if (p.includes('gioi tu') || p.includes('prep'))   return '↗';
            if (p.includes('lien tu') || p.includes('conj'))   return '⟡';
            if (p.includes('dai tu') || p.includes('pron'))    return '◉';
            if (p.includes('luong tu') || p.includes('measure')) return '□';
            if (p.includes('tro tu') || p.includes('particle')) return '◌';
            if (p.includes('than tu') || p.includes('interj')) return '!';
            return '';
        }
        function buildVocabDetailsHtml(v) {
            if (!v) return '';
            let examplesHtml = '';
            if (v.examples && v.examples.length > 0) {
                const MAX_EX = 2;
                const buildExCard = (ex) => {
                    const parsedEx = parseExamplePattern(getChar(ex.examples_hanzi));
                    const rolePosClass = parsedEx.role ? getPosClass(parsedEx.role) : '';
                    const roleRow = parsedEx.role ? `<div class="mb-1.5"><span class="role-tag ${rolePosClass}">${parsedEx.role}</span></div>` : '';
                    const safeTextEx = String(parsedEx.sentence || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                    const hlSentence = typeof window.highlightVocabInExample === 'function'
                        ? window.highlightVocabInExample(parsedEx.sentence, v.hanzi)
                        : parsedEx.sentence;
                    const hlPinyin = typeof window.highlightPinyinInExample === 'function'
                        ? window.highlightPinyinInExample(ex.examples_pinyin, v.pinyin)
                        : ex.examples_pinyin;
                    return `<div class="flex items-start justify-between gap-3 sm:gap-4 bg-slate-50/60 p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-100 mb-2 sm:mb-3 last:mb-0">
                            <div class="min-w-0 flex-1">
                                ${roleRow}
                                <div class="text-lg sm:text-2xl font-black font-tc text-slate-800 mb-1.5 sm:mb-2 leading-snug tracking-wide">${hlSentence}</div>
                                <div class="text-xs sm:text-sm text-primary mt-1 sm:mt-1.5 mb-1 font-bold tracking-wide text-pretty">${hlPinyin}</div>
                                <div class="text-xs sm:text-sm text-slate-600 font-medium text-pretty">${ex.examples_translation}</div>
                            </div>
                            <button aria-label="Nghe câu ví dụ" class="bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 active:bg-primary active:text-white transition-colors w-8 h-8 sm:w-10 sm:h-10 rounded-full shrink-0 mt-0.5 sm:mt-1 flex items-center justify-center outline-none border-0 shadow-sm" data-text="${encodeURIComponent(safeTextEx)}" onpointerenter="if(typeof preloadAudio==='function')preloadAudio(ttsLocalPath(decodeURIComponent(this.getAttribute('data-text'))))" onclick="playTTS(this.getAttribute('data-text'), event)" title="Nghe câu ví dụ">
                                <i class="fa-solid fa-volume-high text-xs sm:text-sm pointer-events-none transition-transform"></i>
                            </button>
                        </div>`;
                };
                const visible = v.examples.slice(0, MAX_EX);
                const hidden  = v.examples.slice(MAX_EX);
                examplesHtml = visible.map(buildExCard).join('');
                if (hidden.length > 0) {
                    const hiddenId = `ex-more-${v.vocab_id}`;
                    examplesHtml += `
                        <div id="${hiddenId}" class="ui-accordion"><div class="ui-accordion-inner"><div class="pt-2 sm:pt-3">${hidden.map(buildExCard).join('')}</div></div></div>
                        <button onclick="(function(btn){var el=document.getElementById('${hiddenId}');var show=el.classList.toggle('is-open');btn.textContent=show?'Thu gọn':'Xem thêm ${hidden.length} ví dụ';})(this)"
                                class="w-full mt-1 py-2 text-xs text-primary font-semibold hover:bg-primary/5 rounded-xl transition-colors">
                            Xem thêm ${hidden.length} ví dụ
                        </button>`;
                }
            } else {
                examplesHtml = '<p class="text-xs sm:text-sm text-slate-400 italic bg-slate-50/60 p-3 sm:p-4 rounded-lg sm:rounded-xl border border-dashed border-slate-200">Chưa có ví dụ minh họa.</p>';
            }
            const posBadges = (v.part_of_speech || '').split(/[,/，／]/).map(s => s.trim()).filter(Boolean).map(seg => {
                const cls = getPosClass(seg);
                const icon = getPosIcon(seg);
                return `<span class="pos-badge ${cls}">${icon ? icon + ' ' : ''}${seg}</span>`;
            }).join('') || `<span class="pos-badge pos-default">Từ vựng</span>`;
            const tocflBadge = v.tocfl_band ? `<span class="pos-badge tocfl-band-badge" style="background:#fffbeb;color:#b45309;border-color:#fcd34d;">TOCFL ${v.tocfl_band}</span>` : '';
            return `<div class="p-4 sm:p-6">
                <div class="mb-3 sm:mb-4 flex flex-wrap items-center gap-1.5">${posBadges}${tocflBadge}</div>
                ${examplesHtml}
                <div class="vocab-contexts-box mt-3 sm:mt-4" data-vocab-id="${v.vocab_id || v.id}" data-lesson-id="${v.lesson_id || ''}" data-hanzi="${String(v.hanzi || '').replace(/"/g, '&quot;')}" data-loaded="0"></div>
            </div>`;
        }

        filteredVocabData.forEach((v, index) => {
            const displayVHanzi = getChar(v.hanzi);
            const safeTextV = String(displayVHanzi || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            
            html += `
            <div class="vocab-item bg-white border border-slate-100 rounded-[20px] sm:rounded-[24px] overflow-hidden shadow-[0_4px_20px_rgb(0,0,0,0.03)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.06)] transition-shadow duration-200" data-vocab-idx="${index}">
                <div class="vocab-card-header flex items-center justify-between p-4 sm:p-6 cursor-pointer active:bg-slate-50 md:hover:bg-slate-50 transition-colors" onclick="toggleVocabDetails(this, event)">
                    <div class="vocab-head-row flex items-center gap-3 sm:gap-6 flex-1 min-w-0">
                        <div class="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-[10px] sm:text-xs shrink-0">${index + 1}</div>
                        <span class="font-tc vocab-hanzi-main text-black shrink-0 leading-none">${displayVHanzi}</span>
                        <div class="vocab-head-text flex flex-col flex-1 min-w-0 justify-center">
                            <span class="vocab-pinyin-text text-sm sm:text-lg font-bold text-primary truncate">${v.pinyin}</span>
                            <span class="vocab-def-text text-xs sm:text-sm font-medium text-slate-600 truncate" title="${(v.definition || '').replace(/"/g, '&quot;')}">${v.definition}</span>
                        </div>
                    </div>
                    <div class="vocab-actions-row flex items-center gap-1.5 sm:gap-4 shrink-0 pl-2 sm:pl-3">
                        <div class="toggle-text hidden sm:flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-bold text-slate-400 px-2 py-1 sm:px-3 sm:py-1.5 rounded-full bg-slate-100 transition-colors">
                            <span class="hidden sm:inline">Chi tiết</span>
                            <i class="fa-solid fa-chevron-down toggle-icon transition-transform duration-300"></i>
                        </div>
                        <button class="bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 active:bg-primary active:text-white transition-colors w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-full shadow-sm outline-none border-0" data-text="${encodeURIComponent(safeTextV)}" onclick="playTTS(this.getAttribute('data-text'), event)" title="Phát âm">
                            <i class="fa-solid fa-volume-high text-sm sm:text-base pointer-events-none transition-transform"></i>
                        </button>
                        <button class="vocab-save-btn ${savedWordIds.has(String(v.dict_id || v.vocab_id)) ? 'text-[#EAB942] is-saved' : 'text-slate-400'} hover:text-white active:bg-[#EAB942] active:text-white transition-colors w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-full bg-slate-50 md:hover:bg-[#EAB942] shadow-sm outline-none" data-dict-id="${v.dict_id}" onclick="event.stopPropagation(); vocabSaveToggle(this)" title="Lưu vào sổ tay">
                            <i class="${savedWordIds.has(String(v.dict_id || v.vocab_id)) ? 'fa-solid text-[#EAB942]' : 'fa-regular'} fa-bookmark text-sm sm:text-base pointer-events-none"></i>
                        </button>
                    </div>
                </div>
                <div class="vocab-details bg-[#f8fbff] relative">
                    <div class="vocab-details-inner" data-built="0"></div>
                </div>
            </div>`;
        });
        container.innerHTML = html;
        window.__buildVocabDetailsHtml = buildVocabDetailsHtml;
    }

    function toggleVocabDetails(element, event) {
        if(event.target.closest('button')) return;
        const container = element.closest('.vocab-item');
        const details = container.querySelector('.vocab-details');
        const inner = details ? details.querySelector('.vocab-details-inner') : null;
        const toggleText = container.querySelector('.toggle-text span');
        const toggleIcon = container.querySelector('.toggle-icon');
        const toggleDiv = container.querySelector('.toggle-text');
        const defSpan = container.querySelector('.vocab-def-text');
        const pinyinSpan = container.querySelector('.vocab-pinyin-text');

        if (!container.classList.contains('is-expanded')) {
            let needsRaf = false;
            if (inner && inner.getAttribute('data-built') !== '1') {
                const idx = parseInt(container.getAttribute('data-vocab-idx'), 10);
                if (!Number.isNaN(idx) && Array.isArray(filteredVocabData) && filteredVocabData[idx] && typeof window.__buildVocabDetailsHtml === 'function') {
                    inner.innerHTML = window.__buildVocabDetailsHtml(filteredVocabData[idx]);
                }
                inner.setAttribute('data-built', '1');
                needsRaf = true;
            }
            const openNow = () => container.classList.add('is-expanded');
            if (needsRaf) requestAnimationFrame(openNow); else openNow();
            if (defSpan) {
                defSpan.classList.remove('truncate');
                defSpan.classList.add('whitespace-normal', 'break-words');
            }
            if (pinyinSpan) {
                pinyinSpan.classList.remove('truncate');
                pinyinSpan.classList.add('whitespace-normal', 'break-words');
            }
            toggleText.innerText = 'Đóng';
            toggleDiv.classList.remove('text-slate-400', 'bg-slate-100');
            toggleDiv.classList.add('text-primary', 'bg-td-lightBlue/20');
            toggleIcon.style.transform = 'rotate(180deg)';
            container.classList.remove('border-slate-200');
            container.classList.add('border-td-lightBlue', 'shadow-md');
            const ctxBox = container.querySelector('.vocab-contexts-box');
            if (ctxBox) loadVocabContextsInline(ctxBox);
            // Nạp trước âm thanh của các câu ví dụ trong thẻ này ngay khi mở chi tiết
            if (typeof preloadAudio === 'function') {
                const exAudioBtns = details.querySelectorAll('button[data-text]');
                if (exAudioBtns.length > 0) {
                    const exUrls = Array.from(exAudioBtns).map(btn => {
                        const raw = btn.getAttribute('data-text');
                        return raw ? ttsLocalPath(decodeURIComponent(raw)) : null;
                    }).filter(Boolean);
                    if (exUrls.length > 0) preloadAudio(exUrls);
                }
            }
        } else {
            container.classList.remove('is-expanded');
            if (defSpan) {
                defSpan.classList.add('truncate');
                defSpan.classList.remove('whitespace-normal', 'break-words');
            }
            if (pinyinSpan) {
                pinyinSpan.classList.add('truncate');
                pinyinSpan.classList.remove('whitespace-normal', 'break-words');
            }
            toggleText.innerText = 'Chi tiết';
            toggleDiv.classList.remove('text-primary', 'bg-td-lightBlue/20');
            toggleDiv.classList.add('text-slate-400', 'bg-slate-100');
            toggleIcon.style.transform = 'rotate(0deg)';
            container.classList.remove('border-td-lightBlue', 'shadow-md');
            container.classList.add('border-slate-200');
        }
    }

    function vocabSaveToggle(btn) {
        const dictId = btn.dataset.dictId;
        const icon = btn.querySelector('i');
        if (typeof vnhOpenSaveModal !== 'function') { alert('Không mở được sổ tay. Vui lòng tải lại trang.'); return; }
        vnhOpenSaveModal(dictId, () => {
            if (icon) {
                icon.classList.remove('fa-regular');
                icon.classList.add('fa-solid', 'text-[#EAB942]');
            }
            btn.classList.add('is-saved', 'text-[#EAB942]');
        });
    }

    // Lazy-load "Từ này trong hội thoại" khi user mở chi tiết 1 từ (auto-detect từ server).
    async function loadVocabContextsInline(box) {
        if (!box || box.getAttribute('data-loaded') === '1') return;
        box.setAttribute('data-loaded', '1');
        const vocabId = box.getAttribute('data-vocab-id');
        const lessonId = box.getAttribute('data-lesson-id');
        const rawHanzi = box.getAttribute('data-hanzi') || '';
        if (!vocabId) return;
        try {
            const qLesson = lessonId ? `&lesson_id=${encodeURIComponent(lessonId)}` : '';
            const res = await fetch(`/api.php?action=get_vocab_contexts&vocab_id=${encodeURIComponent(vocabId)}${qLesson}`);
            const json = await res.json();
            if (!json.success || !json.data || json.data.length === 0) return;
            const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            let itemsHtml = '';
            json.data.forEach(ctx => {
                const hz = rawHanzi || ctx.hanzi || '';
                const hlOpts = Array.isArray(ctx.hl_tokens) && ctx.hl_tokens.length ? { tokens: ctx.hl_tokens } : undefined;
                let linesHtml = '';
                (ctx.lines || []).forEach(l => {
                    const lineText = getChar(l.line || '');
                    const marked = typeof window.highlightVocabInExample === 'function'
                        ? window.highlightVocabInExample(lineText, hz, hlOpts)
                        : esc(lineText);
                    linesHtml += `<div class="text-sm sm:text-base text-slate-700 font-medium font-tc leading-relaxed">${marked}</div>`;
                    if (l.vi) linesHtml += `<div class="text-[11px] sm:text-sm text-slate-400 mb-1.5">${esc(l.vi)}</div>`;
                });
                const firstLine = (ctx.lines && ctx.lines[0]) ? ctx.lines[0].line : '';
                const canJump = ctx.book_id && ctx.lesson_id && typeof window.tdJumpToLesson === 'function';
                const attrEsc = (s) => esc(s).replace(/"/g, '&quot;');
                itemsHtml += `<div class="border border-amber-100 bg-white rounded-xl p-3 sm:p-4 mb-2 last:mb-0 ${canJump ? 'cursor-pointer hover:bg-amber-50/60 active:scale-[0.99] transition-all' : ''}"
                    ${canJump ? `data-book="${attrEsc(ctx.book_id)}" data-lesson="${attrEsc(ctx.lesson_id)}" data-content="${attrEsc(ctx.content_id || '')}" data-line="${attrEsc(firstLine)}" onclick="window.tdJumpFromEl ? window.tdJumpFromEl(this) : window.tdJumpToLesson(this.dataset.book, this.dataset.lesson, this.dataset.content, this.dataset.line)"` : ''}>
                    <div class="flex items-center justify-between gap-2 mb-1.5">
                        <div class="text-[10px] font-bold text-amber-600 uppercase tracking-widest">${esc(ctx.title || 'Hội thoại')}</div>
                        ${canJump ? '<i class="fa-solid fa-arrow-up-right-from-square text-amber-400 text-[10px]"></i>' : ''}
                    </div>
                    ${linesHtml}
                </div>`;
            });
            box.innerHTML = `<div class="vocab-ctx-wrap">
                <button type="button" onclick="this.parentElement.classList.toggle('is-open')" class="inline-flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100/80 text-amber-700 font-bold text-[10px] sm:text-xs px-3 py-1.5 rounded-lg uppercase tracking-wider border border-amber-200/80 transition-colors cursor-pointer active:scale-95">
                    <i class="fa-solid fa-comments"></i>
                    <span>Từ này trong hội thoại (${json.data.length})</span>
                    <i class="fa-solid fa-chevron-down vocab-ctx-chevron text-[10px] ml-0.5"></i>
                </button>
                <div class="vocab-ctx-collapse"><div class="vocab-ctx-inner"><div class="pt-2.5 sm:pt-3">${itemsHtml}</div></div></div>
            </div>`;
        } catch (e) { box.setAttribute('data-loaded', '0'); }
    }

;

// Tách các từ đồng nghĩa có dấu / hoặc ／ (ví dụ "相片/照片", "哪裡/哪兒", "這麼/那麼") thành các câu hỏi riêng biệt
    // Đồng thời tách nghĩa tương ứng và chuyển đổi ví dụ minh hoạ theo từ đang hỏi
    function expandQuizVocabQuestions(vocabList) {
        if (!Array.isArray(vocabList)) return [];
        const questions = [];
        vocabList.forEach((v) => {
            if (!v || v.is_proper_noun) return;
            questions.push(...splitVocabItemForLearning(v, 'quiz'));
        });
        return questions;
    }

    function openRestartQuizModal() {
        if (!quizQuestions || quizQuestions.length === 0) return;
        const modal = document.getElementById('quiz-restart-modal');
        if (modal) {
            if (typeof window.uiCancelCloseModal === 'function') window.uiCancelCloseModal(modal);
            modal.classList.remove('hidden');
        }
    }

    function closeRestartQuizModal() {
        const modal = document.getElementById('quiz-restart-modal');
        if (modal) {
            if (typeof window.uiCloseModal === 'function') window.uiCloseModal(modal);
            else modal.classList.add('hidden');
        }
    }

    function handleConfirmRestartQuiz() {
        closeRestartQuizModal();
        if (typeof initQuiz === 'function') {
            initQuiz(true);
        }
    }

    window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            const m = document.getElementById('quiz-restart-modal');
            if (m && !m.classList.contains('hidden')) closeRestartQuizModal();
        }
    });

    function initQuiz(forceReset = false) {
        if (typeof clearQuizTimers === 'function') clearQuizTimers();
        if (!vocabData || vocabData.length === 0) {
            const les = document.getElementById('select-lesson');
            const lid = les ? les.value : null;
            if (lid && typeof loadVocabulariesAndContent === 'function') {
                const qCont = document.getElementById('quiz-container');
                if (qCont) {
                    qCont.innerHTML = `<div class="flex flex-col items-center justify-center py-10 sm:py-20 text-slate-400"><i class="fa-solid fa-spinner fa-spin text-3xl mb-4 text-primary"></i><p class="font-medium text-sm sm:text-base">Đang tải từ vựng cho bài học...</p></div>`;
                }
                loadVocabulariesAndContent(lid).then(() => initQuiz(forceReset)).catch(() => initQuiz(forceReset));
                return;
            }
            const qCont = document.getElementById('quiz-container');
            if (qCont) {
                qCont.innerHTML = `<div class="flex flex-col items-center justify-center py-10 sm:py-20 text-slate-400"><i class="fa-solid fa-spinner fa-spin text-3xl mb-4 text-primary"></i><p class="font-medium text-sm sm:text-base">Đang chuẩn bị câu hỏi...</p></div>`;
            }
            setTimeout(() => {
                const retryLes = document.getElementById('select-lesson');
                if (retryLes && retryLes.value) {
                    if (typeof loadVocabulariesAndContent === 'function') {
                        loadVocabulariesAndContent(retryLes.value).then(() => initQuiz(forceReset));
                    } else {
                        initQuiz(forceReset);
                    }
                } else if (vocabData && vocabData.length > 0) {
                    initQuiz(forceReset);
                }
            }, 600);
            return;
        }
        const expandedPool = expandQuizVocabQuestions(vocabData);
        if(!expandedPool || expandedPool.length < 2) {
            document.getElementById('quiz-header').classList.add('hidden');
            document.getElementById('quiz-container').innerHTML = `<div class="flex flex-col items-center justify-center py-10 sm:py-20 text-slate-400"><i class="fa-solid fa-triangle-exclamation text-3xl sm:text-4xl mb-3 sm:mb-4 text-td-yellow"></i><p class="font-medium text-sm sm:text-lg">Cần ít nhất 2 từ vựng trong bài để tạo trắc nghiệm.</p></div>`;
            return;
        }
        document.getElementById('quiz-header').classList.remove('hidden');
        quizScore = 0; currentQuizIdx = 0;
        window.__quizLessonId = String(fcCurrentLessonId() || window.currentLessonId || '');
        window.__resetQuizSession = false;
        quizQuestions = [...expandedPool].sort(() => 0.5 - Math.random());
        if (forceReset) {
            clearQuizProgress();
            renderQuizQuestion();
        } else {
            restoreQuizProgress().finally(() => {
                renderQuizQuestion();
            });
        }
    }

    // ------- LƯU / KHÔI PHỤC TIẾN TRÌNH QUIZ (báo lỗi #260) -------
    // quizQuestions bị xáo trộn ngẫu nhiên mỗi lần initQuiz(), nên chỉ lưu index là vô nghĩa
    // (câu hỏi ở vị trí đó đã đổi) -> phải lưu luôn thứ tự vocab_id để khôi phục đúng bộ câu cũ.
    let __quizSaveTimer = null;
    function quizVocabId(v) { return v.vocab_id || v.id; }
    function saveQuizProgress() {
        if (isSrsMode) return;
        const lessonId = fcCurrentLessonId();
        if (!lessonId || quizQuestions.length === 0) return;
        clearTimeout(__quizSaveTimer);
        __quizSaveTimer = setTimeout(() => {
            try {
                const map = JSON.parse(localStorage.getItem('hanzi_quiz_progress_v1') || '{}');
                map[String(lessonId)] = {
                    order: quizQuestions.map(quizVocabId),
                    current_index: currentQuizIdx,
                    score: quizScore,
                    at: Date.now()
                };
                localStorage.setItem('hanzi_quiz_progress_v1', JSON.stringify(map));
            } catch (e) {}
        }, 350);
    }
    function clearQuizProgress() {
        const lessonId = fcCurrentLessonId();
        if (!lessonId) return;
        try {
            const map = JSON.parse(localStorage.getItem('hanzi_quiz_progress_v1') || '{}');
            delete map[String(lessonId)];
            localStorage.setItem('hanzi_quiz_progress_v1', JSON.stringify(map));
        } catch (e) {}
    }
    async function restoreQuizProgress() {
        if (isSrsMode) return;
        const lessonId = fcCurrentLessonId();
        if (!lessonId) return;
        try {
            const map = JSON.parse(localStorage.getItem('hanzi_quiz_progress_v1') || '{}');
            const data = map && map[String(lessonId)];
            if (!data || !Array.isArray(data.order) || data.order.length === 0) return;
            const currentIds = quizQuestions.map(v => String(quizVocabId(v))).sort();
            const savedIds = data.order.map(id => String(id)).sort();
            const sameSet = currentIds.length === savedIds.length && currentIds.every((id, i) => id === savedIds[i]);
            if (!sameSet) return;
            const idx = parseInt(data.current_index, 10) || 0;
            if (idx <= 0 || idx >= data.order.length) return;
            const byId = new Map(quizQuestions.map(v => [String(quizVocabId(v)), v]));
            const restored = data.order.map(id => byId.get(String(id))).filter(Boolean);
            if (restored.length !== data.order.length) return;
            quizQuestions = restored;
            currentQuizIdx = idx;
            quizScore = Math.max(0, parseInt(data.score, 10) || 0);
        } catch (e) {}
    }

    function cleanQuizDef(s) {
        if (!s) return '';
        let str = s.toString().toLowerCase();
        str = str.replace(/\([^\)]*\)|（[^）]*）|\[[^\]]*\]/g, ' ');
        str = str.replace(/^[\s.,;!?:，。！？；/、]+|[\s.,;!?:，。！？；/、]+$/g, '');
        return str.replace(/\s+/g, ' ').trim();
    }

    const __QUIZ_STOPWORDS = new Set(['là', 'có', 'của', 'ở', 'được', 'bị', 'cho', 'về', 'trong', 'ra', 'vào', 'lên', 'xuống', 'lại', 'thì', 'mà', 'với', 'một', 'những', 'các']);

    function getQuizDefKeywords(cleaned) {
        if (!cleaned) return [];
        const parts = cleaned.split(/[,;/，；/、\n\r]+/);
        const tokens = [];
        for (let p of parts) {
            p = p.trim();
            if (p.length >= 2 && !__QUIZ_STOPWORDS.has(p)) {
                tokens.push(p);
            }
        }
        return tokens;
    }

    function isQuizDefColliding(def1, def2) {
        const c1 = cleanQuizDef(def1);
        const c2 = cleanQuizDef(def2);
        if (!c1 || !c2) return false;
        if (c1 === c2) return true;
        if ((c1.length >= 4 && (` ${c2} `).includes(` ${c1} `)) || (c2.length >= 4 && (` ${c1} `).includes(` ${c2} `))) {
            return true;
        }
        const k1 = getQuizDefKeywords(c1);
        const k2 = getQuizDefKeywords(c2);
        for (const token of k1) {
            if (k2.includes(token)) return true;
        }
        return false;
    }

    function normalizeQuizDef(s) {
        return cleanQuizDef(s);
    }

    function renderQuizQuestion() {
        if (typeof preloadAudio === 'function' && typeof quizQuestions !== 'undefined' && Array.isArray(quizQuestions)) {
            const nextQ = quizQuestions.slice(currentQuizIdx + 1, currentQuizIdx + 5);
            preloadAudio(nextQ.map(q => typeof ttsLocalPath === 'function' ? ttsLocalPath(q.hanzi) : ''));
        }
        if(currentQuizIdx >= quizQuestions.length) {
            clearQuizProgress();
            document.getElementById('quiz-header').classList.add('hidden');
            const qProgTrack = document.getElementById('quiz-progress-track');
            if (qProgTrack) qProgTrack.classList.add('hidden');
            
            let btnAction = `onclick="initQuiz()"`;
            let btnText = "LÀM LẠI BÀI TEST";
            
            if (isSrsMode) {
                btnAction = `onclick="switchTab('srs'); loadSrsDashboard();"`;
                btnText = "HOÀN TẤT VÀ VỀ TRẠM ÔN TẬP";
            }

            document.getElementById('quiz-container').innerHTML = `
                <div class="text-center py-5 sm:py-12 animate-fade-in">
                    <div class="w-16 h-16 sm:w-32 sm:h-32 bg-td-yellow/10 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-6"><i class="fa-solid fa-trophy text-[36px] sm:text-[70px] text-td-yellow drop-shadow-md"></i></div>
                    <h2 class="text-xl sm:text-4xl font-black text-brandNavy mb-2 sm:mb-4 tracking-tight">Hoàn thành!</h2>
                    <p class="text-sm sm:text-lg text-slate-500 font-medium mb-4 sm:mb-8">Điểm của bạn: <span class="text-2xl sm:text-3xl text-td-green font-black ml-2">${quizScore}/${quizQuestions.length}</span></p>
                    <button ${btnAction} class="px-6 py-2.5 sm:px-10 sm:py-4 bg-primary text-white font-black text-xs sm:text-lg rounded-xl sm:rounded-2xl shadow-td hover:shadow-td-hover active:scale-95 hover:-translate-y-1 transition-all outline-none">${btnText}</button>
                </div>`;
            
            if (!isSrsMode) showCompletionModal('quiz', quizQuestions.length, quizScore);
            return;
        }

        document.getElementById('quiz-header').classList.remove('hidden');
        const qProgTrack = document.getElementById('quiz-progress-track');
        if (qProgTrack) qProgTrack.classList.remove('hidden');
        if (typeof applyQuizAutoNextUI === 'function') applyQuizAutoNextUI();
        if (typeof applyQuizAutoReadUI === 'function') applyQuizAutoReadUI();
        document.getElementById('quiz-counter').innerText = `${currentQuizIdx + 1} / ${quizQuestions.length}`;
        const scoreEl = document.getElementById('quiz-score-value');
        if (scoreEl) scoreEl.innerText = quizScore;
        const qProgressBar = document.getElementById('quiz-progress-bar');
        if (qProgressBar && quizQuestions.length > 0) {
            const pct = Math.min(100, Math.round(((currentQuizIdx + 1) / quizQuestions.length) * 100));
            qProgressBar.style.width = `${pct}%`;
        }

        const q = quizQuestions[currentQuizIdx];
        if (!q || !q.hanzi) {
            clearQuizProgress();
            initQuiz(true);
            return;
        }
        const currentVId = q.vocab_id || q.id;

        // Loại nhiễu trùng nghĩa / trùng từ:
        // 1. Chuẩn hóa chuỗi nghĩa (bỏ hoa-thường, bỏ chú thích trong ngoặc, dấu câu)
        // 2. Không chọn đáp án trùng nghĩa, đồng nghĩa, trùng từ khóa nghĩa, trùng chữ Hán hoặc trùng dict_id
        // 3. Khử trùng triệt để giữa câu hỏi và các đáp án nhiễu (kể cả giữa các đáp án nhiễu với nhau)
        // 4. Dự phòng nếu bài học có ít từ vựng thì lấy thêm từ pool fallback 25 từ độc nhất
        const qHanzi = (q.hanzi || '').split(/[/／]/)[0].trim();

        const sourcePool = (Array.isArray(vocabData) && vocabData.length > 0) ? vocabData : quizQuestions;
        const candidates = [...sourcePool].sort(() => 0.5 - Math.random());
        const wrongs = [];
        for (const v of candidates) {
            if (wrongs.length >= 3) break;
            const vId = v.vocab_id || v.id;
            const qOriginalId = q.original_vocab_id || q.vocab_id || q.id;
            if (String(vId) === String(qOriginalId) || String(vId) === String(currentVId)) continue;
            if (q.dict_id && v.dict_id && String(v.dict_id) === String(q.dict_id)) continue;
            const vHanzis = (v.hanzi || '').split(/[/／]/).map(s => s.trim());
            if (vHanzis.includes(qHanzi)) continue;
            if (!v.definition) continue;
            if (isQuizDefColliding(q.definition, v.definition)) continue;
            let collides = false;
            for (const w of wrongs) {
                if (isQuizDefColliding(w.definition, v.definition)) {
                    collides = true;
                    break;
                }
            }
            if (collides) continue;
            wrongs.push(v);
        }

        if (wrongs.length < 3) {
            const fallbackDefs = [
                { vocab_id: 'fb1', dict_id: 'fb1', definition: 'Đi' },
                { vocab_id: 'fb2', dict_id: 'fb2', definition: 'Xem; nhìn' },
                { vocab_id: 'fb3', dict_id: 'fb3', definition: 'Mua' },
                { vocab_id: 'fb4', dict_id: 'fb4', definition: 'Ăn' },
                { vocab_id: 'fb5', dict_id: 'fb5', definition: 'Uống' },
                { vocab_id: 'fb6', dict_id: 'fb6', definition: 'Nói' },
                { vocab_id: 'fb7', dict_id: 'fb7', definition: 'Nghe' },
                { vocab_id: 'fb8', dict_id: 'fb8', definition: 'Làm việc' },
                { vocab_id: 'fb9', dict_id: 'fb9', definition: 'Đến; tới nơi' },
                { vocab_id: 'fb10', dict_id: 'fb10', definition: 'Tốt; tuyệt vời' },
                { vocab_id: 'fb11', dict_id: 'fb11', definition: 'Bận rộn' },
                { vocab_id: 'fb12', dict_id: 'fb12', definition: 'Mới mẻ' },
                { vocab_id: 'fb13', dict_id: 'fb13', definition: 'Học tập' },
                { vocab_id: 'fb14', dict_id: 'fb14', definition: 'Nghỉ ngơi' },
                { vocab_id: 'fb15', dict_id: 'fb15', definition: 'Mở cửa' },
                { vocab_id: 'fb16', dict_id: 'fb16', definition: 'Đóng lại' },
                { vocab_id: 'fb17', dict_id: 'fb17', definition: 'Hỏi; thắc mắc' },
                { vocab_id: 'fb18', dict_id: 'fb18', definition: 'Trả lời' },
                { vocab_id: 'fb19', dict_id: 'fb19', definition: 'Yêu thích' },
                { vocab_id: 'fb20', dict_id: 'fb20', definition: 'Hy vọng' },
                { vocab_id: 'fb21', dict_id: 'fb21', definition: 'Chờ đợi' },
                { vocab_id: 'fb22', dict_id: 'fb22', definition: 'Tìm kiếm' },
                { vocab_id: 'fb23', dict_id: 'fb23', definition: 'Cảm ơn' },
                { vocab_id: 'fb24', dict_id: 'fb24', definition: 'Xin lỗi' },
                { vocab_id: 'fb25', dict_id: 'fb25', definition: 'Giúp đỡ' }
            ].sort(() => 0.5 - Math.random());
            for (const fb of fallbackDefs) {
                if (wrongs.length >= 3) break;
                if (isQuizDefColliding(q.definition, fb.definition)) continue;
                let collides = false;
                for (const w of wrongs) {
                    if (isQuizDefColliding(w.definition, fb.definition)) {
                        collides = true;
                        break;
                    }
                }
                if (collides) continue;
                wrongs.push(fb);
            }
        }
        let options = [q, ...wrongs].sort(() => 0.5 - Math.random());

        let optionsHtml = '';
        options.forEach((opt, idx) => {
            const optVId = opt.vocab_id || opt.id;
            const isCorrect = (opt === q) || (String(optVId) === String(currentVId));
            optionsHtml += `
                <button onclick="checkQuizAnswer(this, ${isCorrect})" data-correct="${isCorrect}" class="quiz-opt-btn px-3.5 py-2.5 sm:px-4 sm:py-3.5 rounded-xl sm:rounded-2xl border-2 border-slate-100 bg-white text-slate-700 font-bold hover:border-primary md:hover:text-primary md:hover:bg-td-lightBlue/10 active:bg-td-lightBlue/10 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 w-full text-left flex items-center gap-2.5 sm:gap-3.5 group outline-none select-none">
                    <span class="quiz-opt-badge w-8 h-8 sm:w-10 sm:h-10 aspect-square rounded-lg sm:rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0 text-xs sm:text-sm font-black group-hover:bg-primary group-hover:text-white transition-colors">${String.fromCharCode(65 + idx)}</span>
                    <span class="quiz-opt-def leading-snug sm:leading-relaxed flex-1">${opt.definition}</span>
                </button>`;
        });

        const displayQHanzi = getChar(q.hanzi);
        const ttsHanzi = (displayQHanzi || '').split(/[/／]/)[0].trim();
        const safeTextQ = String(ttsHanzi || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        
        const qCont = document.getElementById('quiz-container');
        if (!qCont) return;
        try {
            qCont.innerHTML = `
            <div class="text-center relative pt-0.5 sm:pt-1" style="margin-bottom: clamp(44px, 6.5vw, 68px);">
                <h3 class="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-widest mb-1 sm:mb-1.5 px-8">Chọn nghĩa đúng cho từ:</h3>
                <div class="h-5 sm:h-6 flex items-center justify-center mb-1">
                    ${q.tocfl_band ? `<span class="inline-block px-2 py-0.5 bg-amber-50 text-amber-500 text-[9px] font-black rounded-full border border-amber-200 uppercase tracking-widest leading-none">TOCFL ${q.tocfl_band}</span>` : ''}
                </div>
                <h2 class="quiz-hanzi-title font-tc font-black text-black break-words px-8 pb-1 sm:pb-2">${displayQHanzi}</h2>
                <div id="quiz-pinyin" class="absolute left-0 right-0 top-full pt-1 sm:pt-2 text-primary font-bold text-base sm:text-2xl tracking-wide opacity-0 transition-opacity duration-200 select-none pointer-events-none">${q.pinyin || ''}</div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3.5" id="quiz-options">${optionsHtml}</div>
            <div class="mt-4 sm:mt-6 flex items-center justify-between gap-3 min-h-[50px] sm:min-h-[56px]" id="quiz-bottom-bar">
                <button id="quiz-tts-btn" class="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 active:bg-primary active:text-white transition-all shadow-sm flex items-center justify-center shrink-0 outline-none border-0" data-text="${encodeURIComponent(safeTextQ)}" onclick="playTTS(this.getAttribute('data-text'), event)" title="Phát âm">
                    <i class="fa-solid fa-volume-high text-xl sm:text-2xl pointer-events-none transition-transform"></i>
                </button>
                <div class="hidden flex-1 animate-fade-in" id="quiz-next-btn">
                    <button onclick="nextQuiz()" class="w-full h-12 sm:h-14 bg-primary hover:bg-primaryDark text-white font-bold text-sm sm:text-base rounded-xl sm:rounded-2xl shadow-td hover:shadow-td-hover active:scale-[0.98] hover:-translate-y-0.5 transition-all outline-none flex items-center justify-center gap-2">
                        <span>CÂU TIẾP THEO</span> <i class="fa-solid fa-arrow-right text-xs sm:text-sm"></i>
                    </button>
                </div>
            </div>`;
            // Ép Safari/WebKit (iPadOS) reflow & paint lại khung câu hỏi sau khi thay innerHTML
            void qCont.offsetHeight;
            requestAnimationFrame(() => {
                if (qCont && !qCont.querySelector('#quiz-options') && Array.isArray(quizQuestions) && currentQuizIdx < quizQuestions.length) {
                    renderQuizQuestion();
                }
            });
        } catch (err) {
            console.error('[Quiz] renderQuizQuestion failed:', err);
            qCont.innerHTML = `<div class="text-center py-8 text-slate-500"><p class="font-bold mb-3">Không hiển thị được câu hỏi.</p><button onclick="renderQuizQuestion()" class="px-5 py-2.5 bg-primary text-white font-bold rounded-xl">Tải lại câu hỏi</button></div>`;
        }
    }

    let quizAutoRead = localStorage.getItem('td_quiz_autoread') === '1';
    function applyQuizAutoReadUI() {
        const btn = document.getElementById('quiz-autoread-toggle');
        const icon = document.getElementById('quiz-autoread-icon');
        if (!btn || !icon) return;
        if (quizAutoRead) {
            btn.classList.add('bg-primary', 'text-white');
            btn.classList.remove('bg-slate-100', 'text-slate-500');
            icon.classList.add('fa-volume-high'); icon.classList.remove('fa-volume-xmark');
        } else {
            btn.classList.remove('bg-primary', 'text-white');
            btn.classList.add('bg-slate-100', 'text-slate-500');
            icon.classList.add('fa-volume-xmark'); icon.classList.remove('fa-volume-high');
        }
    }
    function toggleQuizAutoRead(event) {
        if (event) event.stopPropagation();
        quizAutoRead = !quizAutoRead;
        localStorage.setItem('td_quiz_autoread', quizAutoRead ? '1' : '0');
        applyQuizAutoReadUI();
    }
    applyQuizAutoReadUI();

    let quizAutoNext = localStorage.getItem('td_quiz_autonext') !== null ? (localStorage.getItem('td_quiz_autonext') === '1') : true;
    function applyQuizAutoNextUI() {
        const el = document.getElementById('quiz-auto-next');
        if (el) el.checked = quizAutoNext;
    }
    function toggleQuizAutoNext(event) {
        if (event) event.stopPropagation();
        const el = document.getElementById('quiz-auto-next');
        quizAutoNext = el ? el.checked : !quizAutoNext;
        localStorage.setItem('td_quiz_autonext', quizAutoNext ? '1' : '0');
        applyQuizAutoNextUI();
    }
    applyQuizAutoNextUI();

    let quizTimeout = null;
    let __quizEndedHandler = null;
    function clearQuizTimers() {
        if (quizTimeout) { clearTimeout(quizTimeout); quizTimeout = null; }
        if (__quizEndedHandler && typeof globalAudioPlayer !== 'undefined') {
            globalAudioPlayer.removeEventListener('ended', __quizEndedHandler);
            __quizEndedHandler = null;
        }
    }
    function markQuizOption(el, isRight) {
        if (!el) return;
        el.classList.remove(
            'bg-white', 'border-slate-100', 'text-slate-700',
            'hover:border-primary', 'md:hover:text-primary', 'md:hover:bg-td-lightBlue/10', 'active:bg-td-lightBlue/10'
        );
        el.classList.add(
            isRight ? 'border-td-green' : 'border-td-red',
            isRight ? 'bg-emerald-50' : 'bg-red-50',
            isRight ? 'text-td-green' : 'text-td-red',
            'shadow-sm'
        );
        const badge = el.querySelector('span:first-child');
        if (badge) {
            badge.classList.remove('bg-slate-100', 'text-slate-400', 'group-hover:bg-primary');
            badge.classList.add(isRight ? 'bg-td-green' : 'bg-td-red', 'text-white');
        }
    }
    function checkQuizAnswer(btn, isCorrect) {
        clearQuizTimers();
        const buttons = document.getElementById('quiz-options').querySelectorAll('button');
        buttons.forEach(b => { b.disabled = true; b.classList.remove('hover:-translate-y-1', 'hover:shadow-md'); });
        const autoNextCheckbox = document.getElementById('quiz-auto-next');
        const isAutoNext = autoNextCheckbox ? autoNextCheckbox.checked : quizAutoNext;

        const currentQ = quizQuestions[currentQuizIdx];
        const vId = currentQ.original_vocab_id || currentQ.vocab_id || currentQ.id;

        // Hiện pinyin màu xanh dương bên dưới chữ Hán khi đã chọn xong đáp án
        const pinyinEl = document.getElementById('quiz-pinyin');
        if (pinyinEl) {
            pinyinEl.classList.remove('opacity-0');
        }

        // Cập nhật SRS: Đúng = Nhớ (3) -> 1 ngày | Sai = Quên (1) -> 10 phút
        if (currentUser) {
            const rating = isCorrect ? 3 : 1;
            fetch('/api.php?action=update_srs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: currentUser.id,
                    vocab_id: vId,
                    dict_id: currentQ.dict_id,
                    rating: rating
                })
            }).catch(e=>console.error(e));
        }

        if(isCorrect) {
            btn.classList.add('quiz-pop');
            markQuizOption(btn, true);
            quizScore++;
            const scoreEl = document.getElementById('quiz-score-value');
            if (scoreEl) scoreEl.innerText = quizScore;

            if (quizAutoRead) {
                const displayHanzi = getChar(currentQ.hanzi);
                const ttsHanzi = (displayHanzi || '').split(/[/／]/)[0].trim();
                playTTS(encodeURIComponent(ttsHanzi));
            }

            if (isAutoNext) {
                if (quizAutoRead) {
                    __quizEndedHandler = () => {
                        clearQuizTimers();
                        const chk = document.getElementById('quiz-auto-next');
                        if (chk && !chk.checked) return;
                        nextQuiz();
                    };
                    globalAudioPlayer.addEventListener('ended', __quizEndedHandler);
                    quizTimeout = setTimeout(() => {
                        clearQuizTimers();
                        const chk = document.getElementById('quiz-auto-next');
                        if (chk && !chk.checked) return;
                        nextQuiz();
                    }, 3500);
                } else {
                    quizTimeout = setTimeout(() => {
                        const chk = document.getElementById('quiz-auto-next');
                        if (chk && !chk.checked) return;
                        nextQuiz();
                    }, 900);
                }
            } else {
                clearTimeout(quizTimeout);
                const nextBtn = document.getElementById('quiz-next-btn');
                if (nextBtn) nextBtn.classList.remove('hidden');
            }
        } else {
            // TRẢ LỜI SAI: BẮT BUỘC DỪNG LẠI, KHÔNG AUTO-NEXT!
            clearTimeout(quizTimeout);
            btn.classList.add('quiz-shake');
            markQuizOption(btn, false);

            buttons.forEach(b => {
                if (b.dataset.correct === 'true') {
                    markQuizOption(b, true);
                }
            });

            // Luôn hiện nút CÂU TIẾP THEO để người học chủ động bấm
            const nextBtnWrap = document.getElementById('quiz-next-btn');
            if (nextBtnWrap) {
                nextBtnWrap.classList.remove('hidden');
                if (window.innerWidth < 768) {
                    setTimeout(() => nextBtnWrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
                }
            }
        }
    }
    let __quizAdvancing = false;
    function nextQuiz() {
        if (__quizAdvancing) return;
        __quizAdvancing = true;
        clearQuizTimers();
        // Gỡ focus khỏi nút bên trong #quiz-container trước khi thay DOM (tránh kẹt layout WebKit/iPadOS)
        try {
            const ae = document.activeElement;
            if (ae && typeof ae.blur === 'function' && ae.closest && ae.closest('#quiz-container')) ae.blur();
        } catch (e) {}
        currentQuizIdx++;
        saveQuizProgress();
        setTimeout(() => {
            __quizAdvancing = false;
            renderQuizQuestion();
        }, 0);
    }

    // Tự phục hồi nếu iPad/Safari mở lại từ nền làm mất nội dung #quiz-container
    document.addEventListener('visibilitychange', () => {
        if (document.hidden || window.currentTab !== 'quiz') return;
        const qc = document.getElementById('quiz-container');
        if (qc && !qc.querySelector('#quiz-options') && !qc.querySelector('.fa-trophy') && Array.isArray(quizQuestions) && quizQuestions.length > 0) {
            renderQuizQuestion();
        }
    });

;

// ---------------------------------------------------------
    // BẮT BUỘC SỬ DỤNG PINYIN-PRO VÀ CUSTOM TỪ ĐIỂN ĐÀI LOAN
    // ---------------------------------------------------------
    // Lớp 1 (nền): pinyin đã được kiểm chứng từ bảng Dictionary (TOCFL), sinh bởi
    // scripts/build_pinyin_overrides.php -> dict/pinyin_overrides.json. Bao phủ hàng
    // nghìn từ tự động, không cần đợi phát hiện lỗi thủ công.
    // Lớp 2 (đè lên): danh sách tay bên dưới, dùng cho case Dictionary chưa có hoặc
    // cũng sai — luôn thắng nếu trùng key.
    function initPinyinCustomDict() {
        if (window.__pinyinDictInited) return;
        if (typeof pinyinPro !== 'undefined' && pinyinPro.customPinyin) {
            window.__pinyinDictInited = true;
            var baseOverrides = (typeof window.__dbPinyinOverrides === 'object' && window.__dbPinyinOverrides) ? window.__dbPinyinOverrides : {};
            pinyinPro.customPinyin(Object.assign({}, baseOverrides, {
            '嗎': 'ma',
            '垃圾': 'lè sè',
            '倒垃圾': 'dào lè sè',
            '法國': 'fà guó',
            '法文': 'fà wén',
            '法語': 'fà yǔ',
            '蚵仔煎': 'é zǐ jiān',
            '蚵仔': 'é zǐ',
            '品質': 'pǐn zhí',
            '假期': 'jià qí',
            '亞洲': 'yǎ zhōu',
            '企業': 'qì yè',
            '主角': 'zhǔ jiǎo',
            '角色': 'jiǎo sè',
            '期待': 'qí dài',
            '期望': 'qí wàng',
            '微妙': 'wéi miào',
            '亞軍': 'yǎ jūn',
            '情誼': 'qíng yí',
            '發酵': 'fā jiào',
            '高麗菜': 'gāo lì cài',
            '下載': 'xià zǎi',
            '血淋淋': 'xiě līn līn',
            '混血': 'hùn xiě',
            '熟了': 'shóu le',
            '便宜': 'pián yí',
            '打棒球和游泳': 'dǎ bàng qiú hàn yóu yǒng',
            //妳 (đại từ "you" giống cái) bị pinyin-pro đọc nhầm sang nghĩa cổ/hiếm "nǎi" (biến thể của 奶)
            '妳': 'nǐ',
            // 麼 trong các từ nghi vấn/chỉ định là thanh nhẹ "me", không phải "mó"
            '什麼': 'shén me',
            '怎麼': 'zěn me',
            '這麼': 'zhè me',
            '那麼': 'nà me',
            '多麼': 'duō me',
            '什麼樣': 'shén me yàng',
            // 怎麼樣 là từ 3 ký tự — pinyin-pro match nguyên từ nên override 2 ký tự 怎麼 không ăn (report #74)
            '怎麼樣': 'zěn me yàng',
            '為什麼': 'wèi shén me',
            // 幾 đứng riêng/hỏi số lượng đọc "jǐ" (幾歲, mấy tuổi...), pinyin-pro mặc định nhầm sang "jī"
            // (chỉ đúng trong từ hiếm 幾乎) -> set fallback jǐ rồi override riêng 幾乎 về đúng jī hū
            '幾': 'jǐ',
            '幾乎': 'jī hū',
            '幾歲': 'jǐ suì',
            '幾點': 'jǐ diǎn',
            '幾個': 'jǐ gè',
            '幾天': 'jǐ tiān',
            '幾次': 'jǐ cì',
            '幾月': 'jǐ yuè',
            '幾號': 'jǐ hào',
            // 還 trong văn nói hiện đại (còn, vẫn) đọc "hái" — pinyin-pro mặc định nhầm sang
            // "huán" (trả lại, nghĩa hiếm gặp hơn nhiều trong hội thoại giáo trình) — report #139
            '還': 'hái'
        }));
        }
    }
    function schedulePinyinCustomDict() {
        var run = function() { initPinyinCustomDict(); };
        if ('requestIdleCallback' in window) {
            requestIdleCallback(run, { timeout: 1800 });
        } else {
            setTimeout(run, 800);
        }
    }
    if (document.readyState === 'complete') {
        schedulePinyinCustomDict();
    } else {
        window.addEventListener('load', schedulePinyinCustomDict, { once: true });
    }

    // ===================== VIDEO YOUTUBE (LUYỆN NGHE) =====================
    let isCurrentTypeVideo = false;
    let useYT = false; // true nếu item hiện tại phát qua YouTube (video thuần HOẶC dialogue/paragraph có youtube_id)
    let currentVideoStartOffset = 0; // giây bỏ qua đoạn giới thiệu của VIDEO (video_start_offset, đo theo timeline YouTube)
    let ytPlayer = null;
    let ytPollInterval = null;
    let krYtPendingSeek = null;

    // Player YouTube khởi tạo bất đồng bộ (tải iframe API + tạo instance mất 1-2s).
    // Nếu người dùng bấm vào 1 câu trong lúc player chưa sẵn sàng, seekTo() không tồn tại
    // -> lưu lại thời điểm muốn nghe, tự áp dụng ngay khi player báo onReady.
    function seekYtWhenReady(time, autoplay) {
        if (ytPlayer && typeof ytPlayer.seekTo === 'function') {
            ytPlayer.seekTo(time + 0.001, true);
            if (autoplay) ytPlayer.playVideo();
        } else {
            krYtPendingSeek = { time: time, autoplay: autoplay };
        }
    }

    let krAudioRafId = null;
    function startAudioPolling() {
        stopAudioPolling();
        isKaraokePlaying = true;
        function tick() {
            if (karaokeAudio.paused) {
                stopAudioPolling();
                return;
            }
            if (typeof updateKaraokeHighlight === 'function') {
                updateKaraokeHighlight(karaokeAudio.currentTime, karaokeAudio.duration || 1);
            }
            krAudioRafId = requestAnimationFrame(tick);
        }
        krAudioRafId = requestAnimationFrame(tick);
    }
    function stopAudioPolling() {
        if (krAudioRafId) {
            cancelAnimationFrame(krAudioRafId);
            krAudioRafId = null;
        }
    }

    // Nếu bấm vào 1 câu ngay khi vừa đổi bài (audio.src vừa gán, chưa kịp tải xong
    // metadata), gán .currentTime lúc readyState còn 0 sẽ bị trình duyệt âm thầm bỏ qua
    // -> lúc play() chạy từ giây 0 luôn, cảm giác như bấm câu nào cũng "đọc lại từ đầu".
    // Đợi loadedmetadata (nếu cần) rồi mới seek để đảm bảo tua đúng vị trí.
    function seekKaraokeAudioWhenReady(time) {
        function doSeek() {
            karaokeAudio.currentTime = time + 0.001;
            if (typeof updateKaraokeHighlight === 'function') {
                updateKaraokeHighlight(time + 0.001, karaokeAudio.duration || 1);
            }
            if (!isKaraokePlaying || karaokeAudio.paused) {
                globalAudioPlayer.pause();
                karaokeAudio.play().catch(e => console.log('play error:', e));
                document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-pause ml-0 text-sm sm:text-lg"></i>';
                isKaraokePlaying = true;
                startAudioPolling();
            }
        }
        if (karaokeAudio.readyState >= 1) {
            doSeek();
        } else {
            karaokeAudio.addEventListener('loadedmetadata', doSeek, { once: true });
        }
    }

    // Bấm nút Play/progress bar cũng có thể rơi vào lúc player chưa sẵn sàng —
    // dùng chung hàng đợi, chỉ khác là không ép seek nếu không cần (giữ vị trí hiện tại).
    function playYtWhenReady() {
        krStartYtWatchdog();
        if (ytPlayer && typeof ytPlayer.playVideo === 'function') {
            ytPlayer.playVideo();
        } else {
            krYtPendingSeek = { time: currentVideoStartOffset, autoplay: true };
        }
    }

    // Video ẩn đi khi bắt đầu phát (giao diện gốc) — chỉ hiện lại khi người dùng cuộn khung hội thoại
    // lên TỐI ĐA (scrollTop về 0), không phải khi tạm dừng. krVideoHiddenByPlay đánh dấu "đã từng phát
    // trong lượt xem item hiện tại" -> chỉ khi cờ này bật thì scroll mới có quyền ẩn video.
    let krVideoHiddenByPlay = false;
    function krUpdateVideoVisibility() {
        const c = document.getElementById('karaokeVideoContainer');
        if (!c || !useYT || isCurrentTypeVideo) return; // Video Luyện Nghe thuần: luôn giữ hiển thị full-size.
        if (!krVideoHiddenByPlay) { c.classList.remove('hidden'); return; }
        const area = document.getElementById('karaokeScrollArea');
        const atTop = !area || area.scrollTop <= 4;
        c.classList.toggle('hidden', !atTop);
    }

    // Loader dùng chung với shadowing.php (window.__ytCallbacks) để 2 nơi cùng dùng
    // YouTube IFrame API mà không đè onYouTubeIframeAPIReady của nhau.
    function ensureIframePermissions(wrapEl) {
        if (!wrapEl) return;
        try {
            var ifrs = wrapEl.tagName === 'IFRAME' ? [wrapEl] : wrapEl.querySelectorAll('iframe');
            ifrs.forEach(function (ifr) {
                ifr.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
                ifr.setAttribute('allowfullscreen', 'true');
                ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                ifr.setAttribute('playsinline', '1');
                ifr.setAttribute('webkit-playsinline', '1');
            });
        } catch (e) {}
    }
    window.ensureIframePermissions = ensureIframePermissions;

    function loadYouTubeApiOnce(cb) {
        if (!cb) return;
        if (window.YT && window.YT.Player) { cb(); return; }
        window.__ytCallbacks = window.__ytCallbacks || [];
        window.__ytCallbacks.push(cb);
        if (!window.__ytApiRequested) {
            window.__ytApiRequested = true;
            window.onYouTubeIframeAPIReady = function () {
                var cbs = window.__ytCallbacks || [];
                window.__ytCallbacks = [];
                cbs.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
            };
            const tag = document.createElement('script');
            tag.src = 'https://www.youtube.com/iframe_api';
            tag.async = true;
            document.head.appendChild(tag);
        }
        if (!window.__ytApiPollInterval) {
            var attempts = 0;
            window.__ytApiPollInterval = setInterval(function () {
                attempts++;
                if (window.YT && window.YT.Player) {
                    clearInterval(window.__ytApiPollInterval);
                    window.__ytApiPollInterval = null;
                    var cbs = window.__ytCallbacks || [];
                    window.__ytCallbacks = [];
                    cbs.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
                } else if (attempts > 50) {
                    clearInterval(window.__ytApiPollInterval);
                    window.__ytApiPollInterval = null;
                }
            }, 100);
        }
    }
    window.loadYouTubeApiOnce = loadYouTubeApiOnce;

    function onYtPlayerStateChange(e) {
        if (e.data === YT.PlayerState.PLAYING) {
            krClearYtWatchdog();
            isKaraokePlaying = true;
            document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-pause ml-0 text-sm sm:text-lg"></i>';
            startVideoPolling();
            // Video ẩn đi khi phát — chỉ hiện lại khi cuộn khung hội thoại lên tối đa (xem
            // krUpdateVideoVisibility), không tự hiện lại khi tạm dừng như trước.
            krVideoHiddenByPlay = true;
            krUpdateVideoVisibility();
        } else if (e.data === YT.PlayerState.PAUSED) {
            krClearYtWatchdog();
            isKaraokePlaying = false;
            document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-play ml-0.5 sm:ml-1 text-sm sm:text-lg"></i>';
            stopVideoPolling();
        } else if (e.data === YT.PlayerState.ENDED) {
            stopVideoPolling();
            if (typeof isKaraokeLooping !== 'undefined' && isKaraokeLooping) {
                ytPlayer.seekTo(currentVideoStartOffset, true);
                ytPlayer.playVideo();
            } else {
                // Nghe xong 1 lượt -> thưởng điểm, giống nhánh karaokeAudio.onended (1 lần/bài, server có trần ngày).
                if (typeof recordLearningActivity === 'function') {
                    const src = isCurrentTypeDialogue ? 'dialogue' : 'karaoke';
                    window._dialogueRewarded = window._dialogueRewarded || new Set();
                    const dkey = src + ':' + (typeof currentKaraokeIdx !== 'undefined' ? currentKaraokeIdx : 0);
                    if (!window._dialogueRewarded.has(dkey)) {
                        window._dialogueRewarded.add(dkey);
                        recordLearningActivity(src);
                    }
                }
                resetKaraokeUI();
                showKaraokeQAIfAny();
            }
        }
    }

    function setupYouTubePlayer(youtubeId, startOffset) {
        if (!youtubeId) return;
        krYtPendingSeek = null;
        loadYouTubeApiOnce(() => {
            if (!document.getElementById('ytPlayerTarget')) return;
            if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
                ytPlayer.loadVideoById({ videoId: youtubeId, startSeconds: startOffset || 0 });
            } else {
                const krOrigin = window.location.origin || (window.location.protocol + '//' + window.location.host);
                ytPlayer = new YT.Player('ytPlayerTarget', {
                    videoId: youtubeId,
                    playerVars: {
                        origin: krOrigin,
                        start: Math.floor(startOffset || 0),
                        rel: 0,
                        playsinline: 1,
                        'webkit-playsinline': 1
                    },
                    events: {
                        onStateChange: onYtPlayerStateChange,
                        onError: onYtPlayerError,
                        onReady: function(e) {
                            ensureIframePermissions(document.getElementById('ytPlayerTarget'));
                            onYtPlayerReady(e);
                        }
                    }
                });
            }
        });
    }

    function onYtPlayerReady() {
        if (krYtPendingSeek) {
            const p = krYtPendingSeek;
            krYtPendingSeek = null;
            seekYtWhenReady(p.time, p.autoplay);
        }
    }

    // Một số video NTNU MTC bị chủ kênh tắt tính năng nhúng (embed) trên site ngoài.
    // Mã lỗi 101/150 = chủ sở hữu cấm nhúng, 100/2 = video không tồn tại/id sai.
    // Gặp các lỗi này -> tự động chuyển về phát audio cũ (audio_url) thay vì im lặng không phát được gì.
    function onYtPlayerError(e) {
        if (![2, 5, 100, 101, 150].includes(e.data)) return;
        krFallbackToAudio(true);
    }

    // Dùng chung cho cả onYtPlayerError (YouTube báo lỗi rõ ràng) LẪN watchdog dưới đây
    // (report #147,#148,#150,#151: trên iPad Safari / trình duyệt CocCoc, iframe YouTube có thể
    // bị chặn hoàn toàn ở tầng mạng/thiết bị — KHÔNG bắn onError, chỉ đứng im mãi mãi. Nếu chỉ
    // trông chờ onError thì karaokePlayBtn kẹt ở nhánh "useYT" vĩnh viễn, audio dự phòng cũng
    // không bao giờ được kích hoạt dù file audio vẫn tồn tại bình thường).
    function krFallbackToAudio(autoplay) {
        krClearYtWatchdog();
        const data = rawKaraokeData && rawKaraokeData[currentKaraokeIdx];
        if (!data) return;
        useYT = false;
        stopVideoPolling();
        document.getElementById('karaokeVideoContainer').classList.add('hidden');
        karaokeAudio.src = data.audio_url ? (AUDIO_BASE_URL + data.audio_url + (data.audio_url.includes('?') ? '&' : '?') + 'v=3.1.41') : "";
        karaokeAudio.load();
        resetKaraokeUI();
        // Report #karaoke-stuck-video: sau khi lỗi, YouTube IFrame API giữ nguyên màn hình
        // "Video unavailable" bên trong iframe dù gọi loadVideoById() với id mới ở bài sau —
        // phải destroy hẳn player lỗi để setupYouTubePlayer() tạo lại instance sạch từ đầu,
        // nếu không thì chuyển sang bài khác vẫn thấy y nguyên video lỗi cũ.
        if (ytPlayer && typeof ytPlayer.destroy === 'function') {
            try { ytPlayer.destroy(); } catch (err) {}
        }
        ytPlayer = null;
        if (autoplay && data.audio_url) {
            karaokeAudio.currentTime = firstKaraokeValidStartTime || 0;
            karaokeAudio.play().catch(() => {});
            document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-pause ml-0 text-sm sm:text-lg"></i>';
            isKaraokePlaying = true;
        }
    }

    // Watchdog: bấm Play ở chế độ YouTube nhưng sau vài giây vẫn chưa vào trạng thái PLAYING
    // (không có onError chính thức nào bắn ra) -> coi như video không phát được, tự chuyển audio.
    let krYtWatchdogTimer = null;
    function krStartYtWatchdog() {
        krClearYtWatchdog();
        krYtWatchdogTimer = setTimeout(() => {
            if (!isKaraokePlaying) krFallbackToAudio(true);
        }, 6000);
    }
    function krClearYtWatchdog() {
        if (krYtWatchdogTimer) { clearTimeout(krYtWatchdogTimer); krYtWatchdogTimer = null; }
    }

    function stopYouTubePlayer() {
        stopVideoPolling();
        if (ytPlayer && typeof ytPlayer.pauseVideo === 'function') {
            try { ytPlayer.pauseVideo(); } catch (e) {}
        }
    }

    let krVideoRafId = null;
    function startVideoPolling() {
        stopVideoPolling();
        function tick() {
            if (!ytPlayer || typeof ytPlayer.getCurrentTime !== 'function') return;
            updateKaraokeHighlight(ytPlayer.getCurrentTime(), ytPlayer.getDuration() || 1);
            krVideoRafId = requestAnimationFrame(tick);
        }
        krVideoRafId = requestAnimationFrame(tick);
    }

    function stopVideoPolling() {
        if (krVideoRafId) {
            cancelAnimationFrame(krVideoRafId);
            krVideoRafId = null;
        }
        if (ytPollInterval) { clearInterval(ytPollInterval); ytPollInterval = null; }
    }
    // =================== HẾT VIDEO YOUTUBE (LUYỆN NGHE) ===================

    function toggleKaraokeModes() {
        const container = document.getElementById('dialogueContainer');
        const pinyinCheck = document.getElementById('globalPinyinToggle').checked;
        const transCheck = document.getElementById('globalTransToggle').checked;

        if (!pinyinCheck) container.classList.add('hide-global-pinyin');
        else container.classList.remove('hide-global-pinyin');

        if (transCheck) container.classList.add('show-global-trans');
        else container.classList.remove('show-global-trans');
    }

    // Report #146/#158: trước đây pinyin + dịch nghĩa luôn hiện sẵn trong bài, không cần bật gì.
    // Sau khi tách thành 2 toggle trong "Cài đặt", "Dịch nghĩa" mặc định TẮT và không nhớ lựa chọn
    // qua lần sau -> người dùng tưởng tính năng bị mất. Lưu lựa chọn vào localStorage + khôi phục
    // khi mở lại trang, đồng thời Dịch nghĩa mặc định BẬT giống Pinyin.
    function saveKaraokeModePrefs() {
        localStorage.setItem('td_karaoke_pinyin', document.getElementById('globalPinyinToggle').checked ? '1' : '0');
        localStorage.setItem('td_karaoke_trans', document.getElementById('globalTransToggle').checked ? '1' : '0');
    }
    function restoreKaraokeModePrefs() {
        const pinyinSaved = localStorage.getItem('td_karaoke_pinyin');
        const transSaved = localStorage.getItem('td_karaoke_trans');
        if (pinyinSaved !== null) document.getElementById('globalPinyinToggle').checked = pinyinSaved === '1';
        if (transSaved !== null) document.getElementById('globalTransToggle').checked = transSaved === '1';
    }
    restoreKaraokeModePrefs();

    // Chuẩn bị dữ liệu chép chính tả cho BÀI KHÓA (đoạn văn): tách thành câu + gán timing.
    // Dùng chung bởi dictation.php (trang Luyện viết chính tả) — không dùng ở view Hội thoại nữa.
    // Trả về mảng {speaker:'', text, vi:'', startTime, endTime} giống prepareDialogueData.
    function prepareDictationPassage(data) {
        let paras = String(data.content || '').split('\n').map(s => s.trim()).filter(Boolean);
        if (paras.length > 0) {
            paras[0] = paras[0].replace(/^[，,\s]*(第[一二三四五六七八九十\d]+[課刻][，,。.\s]*)?([^，,。.\n\r]+?(短文|課文)[一二12]?[，,。.\s]*)?/g, '');
            paras[0] = paras[0].replace(/^[，,\s]+/, '');
        }
        let sentences = [];
        paras.forEach(p => {
            // Tách theo câu: mỗi câu = chuỗi ký tự tới dấu kết câu 。！？!?, kèm theo dấu đóng
            // ngoặc/nháy 」』"'）) đi ngay sau nếu có — tránh tách đứt dấu đóng ngoặc khỏi câu
            // trong ngoặc kép (VD: 「...！」 bị bổ đôi thành "...！" + "」..." — report #87).
            const parts = (p.match(/[^。！？!?]*[。！？!?]?[」』"'）)]*/g) || []).map(s => s.trim()).filter(Boolean);
            if (parts.length) sentences = sentences.concat(parts); else sentences.push(p);
        });
        if (sentences.length === 0) return [];

        const script = Array.isArray(data.script_json) ? data.script_json : [];
        const fullContent = sentences.join('');
        const pureMap = alignHanziPure(fullContent, script);
        let globalHanziIdx = 0;

        return sentences.map(sent => {
            const text = getChar(sent);
            let startTime = -1, endTime = -1;
            const hanziChars = text.match(/[一-龥]/g) || [];
            for (let k = 0; k < hanziChars.length; k++) {
                const jIdx = pureMap[globalHanziIdx];
                if (jIdx !== undefined && script[jIdx]) {
                    const item = script[jIdx];
                    if (startTime === -1 || item.start_time < startTime) startTime = item.start_time;
                    if (endTime === -1 || item.end_time > endTime) endTime = item.end_time;
                }
                globalHanziIdx++;
            }
            return { speaker: '', text: text, vi: '', startTime: startTime !== -1 ? startTime : 0, endTime: endTime !== -1 ? endTime : 0 };
        });
    }

    function alignHanziPure(contentStr, jsonArray) {
        let map = {}; 
        let pureHanziArr = contentStr.match(/[\u4e00-\u9fa5]/g) || [];
        let jsonHanziList = [];
        for (let j = 0; j < jsonArray.length; j++) {
            let text = jsonArray[j].text.replace(/[^\u4e00-\u9fa5]/g, '');
            for (let k = 0; k < text.length; k++) {
                jsonHanziList.push({ char: text[k], jIdx: j });
            }
        }

        let cIdx = 0, jIdxFlat = 0;
        const isMatch = (c1, c2) => {
            if (c1 === c2) return true;
            const variants = {
                '為':'爲', '爲':'為', '了':'瞭', '瞭':'了',
                '才':'纔', '纔':'才', '裡':'裏', '裏':'裡',
                '台':'臺', '臺':'台', '哪':'那', '那':'哪',
                '誠':'程', '程':'誠', '妳':'你', '你':'妳',
                '她':'他', '他':'她', '怡':'宜', '宜':'怡',
                '念':'唸', '唸':'念', '得':'的', '的':'得',
                '麼':'樣', '樣':'麼', '飯':'餐', '餐':'飯',
                '做':'作', '作':'做', '份':'分', '分':'份',
                '隻':'只', '只':'隻', '曆':'歷', '歷':'曆',
                '秘':'祕', '祕':'秘', '拼':'拚', '拚':'拼',
                '國':'国', '国':'國', '學':'学', '学':'學',
                '誰':'谁', '谁':'誰', '們':'们', '们':'們',
                '這':'这', '这':'這', '點':'点', '点':'點',
                '話':'话', '话':'話', '車':'车', '车':'車',
                '書':'书', '书':'書', '開':'开', '开':'開',
                '會':'会', '会':'會', '電':'电', '电':'電',
                '視':'视', '视':'視', '見':'见', '见':'見',
                '進':'进', '进':'進', '遠':'远', '远':'遠',
                '過':'过', '过':'過', '時':'时', '时':'時',
                '樣':'样', '样':'樣', '機':'机', '机':'機',
                '間':'间', '间':'間', '問':'问', '问':'問',
                '請':'请', '请':'請', '熱':'热', '热':'熱',
                '鬧':'闹', '闹':'鬧', '計':'计', '计':'計',
                '劃':'划', '划':'劃', '網':'网', '网':'網',
                '兒':'儿', '儿':'兒', '嗎':'吗', '吗':'嗎',
                '現':'现', '现':'現', '醫':'医', '医':'醫',
                '藥':'药', '药':'藥', '溫':'温', '温':'溫',
                '還':'还', '还':'還', '帶':'带', '带':'帶',
                '邊':'边', '边':'邊', '體':'体', '体':'體',
                '動':'动', '动':'動', '圓':'圆', '圆':'圓',
                '條':'条', '条':'條', '聽':'听', '听':'聽',
                '說':'说', '说':'說', '經':'经', '经':'經',
                '險':'险', '险':'險', '錢':'钱', '钱':'錢',
                '買':'买', '买':'買', '賣':'卖', '卖':'賣'
            };
            return variants[c1] === c2 || variants[c2] === c1;
        };

        while (cIdx < pureHanziArr.length) {
            if (jIdxFlat >= jsonHanziList.length) {
                map[cIdx] = jsonArray.length - 1; cIdx++; continue;
            }
            let jItem = jsonHanziList[jIdxFlat];
            if (isMatch(pureHanziArr[cIdx], jItem.char)) {
                map[cIdx] = jItem.jIdx; cIdx++; jIdxFlat++;
            } else {
                let maxLookahead = 45, foundSync = false, bestCJump = 0, bestJJump = 0;
                for (let distance = 1; distance <= maxLookahead && !foundSync; distance++) {
                    for (let cDrop = 0; cDrop <= distance; cDrop++) {
                        let jDrop = distance - cDrop, peekC = cIdx + cDrop, peekJ = jIdxFlat + jDrop;
                        if (peekC < pureHanziArr.length && peekJ < jsonHanziList.length && isMatch(pureHanziArr[peekC], jsonHanziList[peekJ].char)) {
                            bestCJump = cDrop; bestJJump = jDrop; foundSync = true; break;
                        }
                    }
                }
                if (foundSync) {
                    for (let k = 0; k < bestCJump; k++) {
                        if (bestJJump > 0) {
                            let mappedJ = jsonHanziList[Math.min(jIdxFlat + k, jIdxFlat + bestJJump - 1)];
                            map[cIdx + k] = mappedJ ? mappedJ.jIdx : jsonHanziList[jIdxFlat].jIdx;
                        } else {
                            map[cIdx + k] = jIdxFlat > 0 ? jsonHanziList[jIdxFlat - 1].jIdx : jsonHanziList[0].jIdx;
                        }
                    }
                    cIdx += bestCJump; jIdxFlat += bestJJump;
                } else {
                    map[cIdx] = jItem.jIdx; cIdx++; jIdxFlat++;
                }
            }
        }
        return map;
    }

    function prepareDialogueData(data) {
        let rawLines = (data.content || '').split('\n').map(l => l.trim()).filter(Boolean);
        let rawViLines = (data.vietnamese || '').split('\n').map(l => l.trim()).filter(Boolean);

        // Chuẩn hóa & loại bỏ triệt để đoạn đọc giới thiệu/nhạc dạo ở câu mở đầu
        let lines = rawLines.map((l, idx) => {
            if (idx === 0) {
                if (l.includes('下星期六是可欣的生日') && (l.includes('我們去KTV') || l.includes('對話'))) {
                    return '良介：下星期六是可欣的生日。';
                }
                let cleaned = l.replace(/^[，,\s]*(第[一二三四五六七八九十\d]+[課刻][，,。.\s]*)?([^，,。.\n\r]+?(對話|短文)[一二12]?[，,。.\s]*)?/g, '');
                cleaned = cleaned.replace(/^[，,\s]+/, '');
                if (cleaned && !cleaned.includes('：') && !cleaned.includes(':') && l.includes('：')) {
                    const spk = l.split(/[:：]/)[0];
                    cleaned = spk + '：' + cleaned;
                }
                return cleaned || l;
            }
            return l;
        });

        let viLines = rawViLines.map((vl, idx) => {
            if (idx === 0) {
                if (vl.includes('thứ Bảy tới là sinh nhật') && (vl.includes('Bài 6') || vl.includes('KTV') || vl.includes('Đối thoại'))) {
                    return 'Ryousuke: Thứ Bảy tới là sinh nhật của Kexin.';
                }
                let cleaned = vl.replace(/^(Bài\s*\d+[^,.:]+[,.:]\s*)?(Đối thoại|đối thoại|Cuộc trò chuyện|Trong buổi trò chuyện)[,.:\s]*/i, '');
                cleaned = cleaned.replace(/^Bài 6, chúng ta hãy đến KTV và hát nhé[.,\s]*(Đối thoại[.,\s]*)?/i, '');
                if (cleaned && !cleaned.includes(':') && vl.includes(':')) {
                    const spk = vl.split(':')[0];
                    cleaned = spk + ': ' + cleaned;
                }
                return cleaned || vl;
            }
            return vl;
        });
        
        let fullContent = lines.map(l => {
            let colonIdx = l.search(/[:：]/);
            return (colonIdx !== -1 && colonIdx <= 15) ? l.slice(colonIdx + 1).trim() : l.trim();
        }).join('');
        let pureHanziMap = alignHanziPure(fullContent, data.script_json);

        let aligned = [];
        let pureHanziGlobalIdx = 0;
        let currentJsonIdx = 0;   

        lines.forEach((line, index) => {
            let colonIdx = line.search(/[:：]/);
            let speaker = '', text = '';
            if (colonIdx !== -1 && colonIdx <= 15) {
                speaker = line.slice(0, colonIdx).trim();
                text = getChar(line.slice(colonIdx + 1).trim());
            } else {
                speaker = (index === 0 && line.includes('下星期六是可欣的生日')) ? '良介' : '';
                text = getChar(line.trim());
            }
            let viText = '';
            if (viLines[index]) {
                let viColon = viLines[index].search(/[:：]/);
                viText = (viColon !== -1 && viColon <= 15) ? viLines[index].slice(viColon + 1).trim() : viLines[index].trim();
            }
            
            let chars = text.split('');
            // CHỈ SỬ DỤNG PINYIN-PRO ĐÃ ĐƯỢC CUSTOM, BỎ QUA CỘT DATA
            let pyArray = typeof pinyinPro !== 'undefined' ? pinyinPro.pinyin(text, { type: 'array', nonZh: 'removed' }) : [];
            let pyIndex = 0; 
            
            let startTime = -1, endTime = -1;
            let segIndices = [], segSet = new Set(), segCounts = {};
            let wordHtml = `<div class="flex flex-wrap items-end gap-y-2 sm:gap-y-3 leading-none">`;

            for (let i = 0; i < chars.length; i++) {
                let char = chars[i];
                if (/[^\u4e00-\u9fa5]/.test(char)) {
                    let segTime = data.script_json[currentJsonIdx] ? data.script_json[currentJsonIdx].start_time : 0;
                    let isLowerPunct = /^[，。、：；]$/.test(char);
                    let punctClass = isLowerPunct ? "prose-punct punct-lower" : "prose-punct";
                    
                    wordHtml += `
                        <div class="inline-flex flex-col items-center mx-[2px]" data-time="${segTime}">
                            <span class="py-text text-[14px] mb-1.5 opacity-0 select-none">&nbsp;</span>
                            <span class="${punctClass} text-[27px] sm:text-[32px] text-slate-700 font-semibold font-tc">${char}</span>
                        </div>`;
                } else {
                    let py = pyArray[pyIndex] || '';
                    pyIndex++; 
                    
                    let mappedIdx = pureHanziMap[pureHanziGlobalIdx];
                    if (mappedIdx !== undefined) currentJsonIdx = mappedIdx;
                    if (!segSet.has(currentJsonIdx)) { segSet.add(currentJsonIdx); segIndices.push(currentJsonIdx); }
                    segCounts[currentJsonIdx] = (segCounts[currentJsonIdx] || 0) + 1;

                    let t = 0;
                    if (data.script_json[currentJsonIdx]) {
                        let item = data.script_json[currentJsonIdx];
                        if (startTime === -1 || item.start_time < startTime) startTime = item.start_time;
                        if (endTime === -1 || item.end_time > endTime) endTime = item.end_time;
                        t = item.start_time;
                    }

                    wordHtml += `
                        <div class="inline-flex flex-col items-center mx-[2px]" data-time="${t}">
                            <span class="py-text text-[14px] text-td-blue font-medium font-sans mb-1.5 tracking-tighter">${py}</span>
                            <span class="char-hanzi text-[27px] sm:text-[32px] text-brandNavy font-semibold font-tc">${char}</span>
                        </div>`;
                    pureHanziGlobalIdx++;
                }
            }
            wordHtml += `</div>`;

            aligned.push({ speaker: speaker, text: text, vi: viText, startTime: startTime !== -1 ? startTime : 0, endTime: endTime !== -1 ? endTime : 0, wordHtml: wordHtml, _segIndices: segIndices, _segCounts: segCounts });
        });
        for (let i = 0; i < aligned.length - 1; i++) {
            let cur = aligned[i], nxt = aligned[i + 1];
            if (cur.endTime > nxt.startTime) {
                let cSegs = cur._segIndices, nSegs = nxt._segIndices;
                let sharedSegIdx = (cSegs.length && nSegs.length && cSegs[cSegs.length - 1] === nSegs[0]) ? cSegs[cSegs.length - 1] : -1;
                if (sharedSegIdx !== -1 && data.script_json[sharedSegIdx]) {
                    let seg = data.script_json[sharedSegIdx];
                    let c1 = cur._segCounts[sharedSegIdx] || 1, c2 = nxt._segCounts[sharedSegIdx] || 1;
                    let splitTime = Math.round((seg.start_time + (seg.end_time - seg.start_time) * (c1 / (c1 + c2))) * 100) / 100;
                    cur.endTime = Math.max(cur.startTime, Math.min(splitTime, cur.endTime));
                    nxt.startTime = Math.min(nxt.endTime, Math.max(splitTime, nxt.startTime));
                } else {
                    cur.endTime = Math.max(cur.startTime, nxt.startTime);
                }
            }
        }
        return aligned;
    }

    // Tải bài học có hội thoại (dùng khi bài hiện tại là chủ đề / không có hội thoại)
    async function loadDialogueLesson(lid) {
        lid = lid || 1;
        const selBook = document.getElementById('select-book');
        if (selBook && selBook.value === '__topics__') {
            const book1Opt = selBook.querySelector('option[value="1"]');
            if (book1Opt) {
                selBook.value = "1";
                if (typeof loadLessons === 'function') await loadLessons(1);
            }
        }
        const selLesson = document.getElementById('select-lesson');
        if (selLesson) selLesson.value = String(lid);
        if (typeof loadVocabulariesAndContent === 'function') {
            await loadVocabulariesAndContent(lid);
        }
        if (typeof renderKaraokeContent === 'function') {
            renderKaraokeContent(0);
        }
    }

    // Đảm bảo tab Hội thoại luôn có nội dung khi người dùng mở tab
    window._lessonContentsCache = window._lessonContentsCache || {};

    async function ensureKaraokeHasContent(forcedLid, forceReload = false) {
        const selLesson = document.getElementById('select-lesson');
        let targetLid = forcedLid || ((selLesson && selLesson.value && !selLesson.value.startsWith('topic:')) ? selLesson.value : 1);
        window._lessonContentsCache = window._lessonContentsCache || {};

        const lidNum = parseInt(targetLid, 10);
        const expectedCount = (lidNum >= 75 && lidNum <= 138) ? 3 : 1;

        // 1. Tức thì (0ms) từ bộ nhớ RAM cache
        if (!forceReload && window._lessonContentsCache[targetLid] && window._lessonContentsCache[targetLid].length >= expectedCount) {
            window.rawKaraokeData = window._lessonContentsCache[targetLid];
            try { rawKaraokeData = window.rawKaraokeData; } catch(e) {}
            window._karaokeLoadedLessonId = String(targetLid);
            renderKaraokeContent(currentKaraokeIdx || 0);
            return;
        }

        // 2. Tức thì (0ms) từ biến toàn cục hiện hành
        const curData = window.rawKaraokeData || (typeof rawKaraokeData !== 'undefined' ? rawKaraokeData : null);
        if (!forceReload && curData && curData.length >= expectedCount && String(window._karaokeLoadedLessonId) === String(targetLid)) {
            window._lessonContentsCache[targetLid] = curData;
            renderKaraokeContent(currentKaraokeIdx || 0);
            return;
        }

        // 3. Tức thì (0ms) từ gói dữ liệu ngoại tuyến HanziOffline (chờ IDB hydrate xong nếu mới boot)
        try {
            if (!forceReload && window.HanziOffline && typeof window.HanziOffline.getBundle === 'function') {
                if (!window.HanziOffline.getBundle() && typeof window.HanziOffline.whenReady === 'function') {
                    await window.HanziOffline.whenReady();
                }
                const bundle = window.HanziOffline.getBundle();
                if (bundle && bundle.lesson_contents && bundle.lesson_contents[targetLid] && bundle.lesson_contents[targetLid].length >= expectedCount) {
                    const offData = bundle.lesson_contents[targetLid];
                    window._lessonContentsCache[targetLid] = offData;
                    window.rawKaraokeData = offData;
                    try { rawKaraokeData = offData; } catch(e) {}
                    window._karaokeLoadedLessonId = String(targetLid);
                    renderKaraokeContent(currentKaraokeIdx || 0);
                    return;
                }
            }
        } catch(e) {}

        const container = document.getElementById('dialogueContainer');
        // Chỉ hiện biểu tượng tải khi khung chưa có sẵn nội dung
        if (container && (!container.children || container.children.length === 0)) {
            container.innerHTML = `
                <div class="text-center py-16 px-4 animate-fade-in">
                    <div class="inline-block w-8 h-8 border-[3px] border-primary border-t-transparent rounded-full animate-spin mb-3"></div>
                    <div class="text-sm font-bold text-slate-600">Đang nạp bài khóa...</div>
                </div>`;
        }
        try {
            let res = await fetch(`/api.php?action=get_lesson_contents&lesson_id=${targetLid}`);
            let json = await res.json();
            if (json.success && json.data && json.data.length > 0) {
                window._lessonContentsCache[targetLid] = json.data;
                window.rawKaraokeData = json.data;
                try { rawKaraokeData = json.data; } catch(e) {}
                window._karaokeLoadedLessonId = String(targetLid);
                currentKaraokeIdx = 0;
                renderKaraokeContent(0);
                return;
            } else {
                window.rawKaraokeData = [];
                try { rawKaraokeData = []; } catch(e) {}
                window._karaokeLoadedLessonId = String(targetLid);
                currentKaraokeIdx = 0;
                renderKaraokeContent(0);
                return;
            }
        } catch (e) {
            console.error('Error ensuring karaoke content:', e);
        }
        if (typeof renderKaraokeContent === 'function') renderKaraokeContent(0);
    }

    function renderKaraokeContent(index) {
        const kData = (window.rawKaraokeData && window.rawKaraokeData.length > 0) ? window.rawKaraokeData : ((typeof rawKaraokeData !== 'undefined' && Array.isArray(rawKaraokeData)) ? rawKaraokeData : []);
        index = parseInt(index, 10);
        if (isNaN(index) || index < 0 || (kData && index >= kData.length)) {
            index = 0;
        }
        currentKaraokeIdx = index;
        // Luôn dừng hẳn audio/video của nội dung trước đó trước khi build nội dung mới,
        // tránh trường hợp chuyển bài nhanh mà audio cũ vẫn còn phát ngầm phía sau.
        try { karaokeAudio.pause(); } catch (e) {}
        stopYouTubePlayer();
        krClearYtWatchdog();
        const container = document.getElementById('dialogueContainer');

        if (!kData || kData.length === 0) {
            const placeholder = document.getElementById('dialogue-selector-placeholder');
            if (placeholder) placeholder.innerHTML = '<span class="text-xs font-bold text-slate-400">Chọn bài có hội thoại</span>';
            container.innerHTML = `
                <div class="text-center py-12 px-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm max-w-lg mx-auto my-8 animate-fade-in">
                    <div class="w-16 h-16 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto mb-4 text-2xl shadow-sm">
                        <i class="fa-solid fa-comments"></i>
                    </div>
                    <h3 class="text-lg font-bold text-slate-800 mb-2">Chưa có bài khóa trong mục này</h3>
                    <p class="text-xs sm:text-sm text-slate-500 mb-6 leading-relaxed">Chủ đề từ vựng hiện tại không có bài khóa hội thoại tương tác. Hãy bấm nút bên dưới để chuyển ngay sang bài hội thoại mẫu của giáo trình.</p>
                    <button type="button" onclick="loadDialogueLesson(1)" class="w-full sm:w-auto px-6 py-3.5 bg-primary text-white font-bold text-sm sm:text-base rounded-xl shadow-td hover:shadow-td-hover active:scale-95 transition-all inline-flex items-center justify-center gap-2 outline-none">
                        <i class="fa-solid fa-play"></i> Mở Hội thoại Bài 1
                    </button>
                </div>`;
            karaokeAudio.src = "";
            const vContainer = document.getElementById('karaokeVideoContainer');
            if (vContainer) vContainer.classList.add('hidden');
            return;
        }

        let data = kData[index];
        window.__renderedKaraokeKey = (window._karaokeLoadedLessonId || '') + '|' + index + '|' + (document.documentElement.getAttribute('data-charmode') || 'traditional');

        // Áp dụng pinyin override riêng cho từng bài (nếu admin nhập JSON trong form)
        if (data.pinyin && data.pinyin.trim().startsWith('{') && typeof pinyinPro !== 'undefined') {
            try { pinyinPro.customPinyin(JSON.parse(data.pinyin)); } catch(e) {}
        }

        isCurrentTypeDialogue = data.type === 'dialogue';
        isCurrentTypeVideo = data.type === 'video';
        // Hội thoại/Bài khóa có gắn youtube_id (video chính thức NTNU MTC) cũng phát qua YouTube,
        // chỉ khác isCurrentTypeVideo (loại nội dung "Video Luyện Nghe" thuần, không có text karaoke).
        useYT = isCurrentTypeVideo || !!data.youtube_id;
        // script_json gốc canh theo audio TTS cũ, không khớp timeline video YouTube thật.
        // Khi phát video và đã đo timing riêng (video_script_json), dùng bộ timing đó thay thế
        // để karaoke highlight khớp đúng với video — không sửa data gốc trong rawKaraokeData.
        if (useYT && Array.isArray(data.video_script_json) && data.video_script_json.length > 0) {
            data = Object.assign({}, data, { script_json: data.video_script_json });
        }

        document.getElementById('headerIcon').className = isCurrentTypeVideo ? 'fa-solid fa-video text-sm sm:text-base' : (isCurrentTypeDialogue ? 'fa-solid fa-comments text-sm sm:text-base' : 'fa-solid fa-align-left text-sm sm:text-base');

        const headerTitleEl = document.getElementById('dialogue-selector-placeholder');
        if (headerTitleEl) {
            headerTitleEl.innerHTML = `
            <div class="relative w-full">
                <select onchange="renderKaraokeContent(this.value)" class="w-full appearance-none bg-white text-brandNavy font-bold border border-slate-200 rounded-lg px-3 py-1.5 sm:px-4 sm:py-2 pr-8 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 text-xs sm:text-sm truncate cursor-pointer shadow-sm transition-all hover:bg-slate-50">
                    ${kData.map((d, i) => {
                        const optTitle = d.dropdown_option || d.title || ('Nội dung ' + (i+1));
                        return `<option value="${i}" ${i == index ? 'selected' : ''}>${optTitle}</option>`;
                    }).join('')}
                </select>
                <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 sm:px-3 text-slate-500">
                    <i class="fa-solid fa-chevron-down text-[10px] sm:text-xs"></i>
                </div>
            </div>`;
        }

        let html = '';
        if (data.title && data.title.trim() !== '') {
            let tagText = isCurrentTypeVideo ? 'Video Luyện Nghe' : (isCurrentTypeDialogue ? 'Hội Thoại' : 'Bài Khóa');
            html += `
                <div class="flex flex-col items-center justify-center w-full mb-6 mt-2">
                    <span class="inline-block px-3 py-1 bg-td-lightBlue/30 text-primary text-[10px] font-bold uppercase tracking-widest rounded-md mb-2">${tagText}</span>
                    <h2 class="text-center text-xl sm:text-2xl font-black text-brandNavy px-4 font-tc">${getChar(data.title)}</h2>
                </div>
            `;
        }

        if (isCurrentTypeDialogue) {
            currentKaraokeLines = prepareDialogueData(data);
            firstKaraokeValidStartTime = currentKaraokeLines.length > 0 ? currentKaraokeLines[0].startTime : 0;
            let leftSpeaker = null;
            const speakerPalette = [
                { bg: '#027AB3', text: '#FFFFFF' }, // 0: Primary Blue
                { bg: '#FACC15', text: '#0F172A' }, // 1: Amber / Yellow
                { bg: '#10B981', text: '#FFFFFF' }, // 2: Emerald
                { bg: '#F43F5E', text: '#FFFFFF' }, // 3: Rose
                { bg: '#8B5CF6', text: '#FFFFFF' }, // 4: Violet
                { bg: '#EA580C', text: '#FFFFFF' }, // 5: Orange
                { bg: '#06B6D4', text: '#FFFFFF' }, // 6: Cyan
                { bg: '#4F46E5', text: '#FFFFFF' }, // 7: Indigo
                { bg: '#EC4899', text: '#FFFFFF' }, // 8: Pink
                { bg: '#65A30D', text: '#FFFFFF' }  // 9: Lime
            ];
            const speakerColors = new Map();

            currentKaraokeLines.forEach((line, idx) => {
                if (!leftSpeaker) leftSpeaker = line.speaker;
                if (!speakerColors.has(line.speaker)) {
                    speakerColors.set(line.speaker, speakerPalette[speakerColors.size % speakerPalette.length]);
                }
                const avatarStyle = speakerColors.get(line.speaker);
                const avatarInlineStyle = `background-color:${avatarStyle.bg};color:${avatarStyle.text};`;
                let isLeft = line.speaker === leftSpeaker;
                let safeT = line.startTime !== -1 ? line.startTime : 0;
                
                html += `
                    <div class="dialogue-row flex gap-3 sm:gap-4 w-full ${isLeft ? 'justify-start' : 'justify-end'}" id="karaoke-line-${idx}" data-time="${safeT}">
                        ${isLeft ? `<div class="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center font-bold font-tc shrink-0 text-xs sm:text-sm mt-5 shadow-sm border-2 border-white" style="${avatarInlineStyle}">${getChar(line.speaker[0])}</div>` : ''}
                        <div class="max-w-[85%] flex flex-col ${isLeft ? 'items-start' : 'items-end'}">
                            <span class="text-[10px] sm:text-xs font-bold font-tc text-slate-400 mb-1.5 px-2 uppercase tracking-widest">${getChar(line.speaker)}</span>
                            <div class="bubble-${isLeft ? 'left' : 'right'} ${isLeft ? 'rounded-[24px] rounded-tl-sm' : 'rounded-[24px] rounded-tr-sm'} p-3 sm:p-4">
                                ${line.wordHtml}
                                <div id="trans-${idx}" class="trans-text hidden mt-1.5 pt-2 border-t border-slate-200/70 text-[14px] sm:text-[15px] text-slate-700 font-medium leading-relaxed">${line.vi}</div>
                            </div>
                        </div>
                        ${!isLeft ? `<div class="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center font-bold font-tc shrink-0 text-xs sm:text-sm mt-5 shadow-sm border-2 border-white" style="${avatarInlineStyle}">${getChar(line.speaker[0])}</div>` : ''}
                    </div>
                `;
            });
        } else {
            currentKaraokeLines = data.script_json;
            firstKaraokeValidStartTime = data.script_json.length > 0 ? data.script_json[0].start_time : 0;
            let paragraphsText = data.content.split('\n').filter(l => l.trim());
            let paragraphsVi = data.vietnamese ? data.vietnamese.split('\n').filter(l => l.trim()) : [];
            
            let pureHanziMap = alignHanziPure(data.content, data.script_json);
            let pureHanziGlobalIdx = 0;
            let currentJsonIdx = 0; 

            html += `<div class="bg-white rounded-2xl sm:rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-7 md:p-9 max-w-4xl mx-auto w-full">`;
            
            paragraphsText.forEach((textRaw, pIdx) => {
                let text = getChar(textRaw); 
                let viStr = paragraphsVi[pIdx] || '';
                let chars = text.split('');
                
                // CHỈ DÙNG PINYIN-PRO ĐÃ ĐƯỢC CUSTOM THEO DATABASE
                let pyArray = typeof pinyinPro !== 'undefined' ? pinyinPro.pinyin(text, { type: 'array', nonZh: 'removed' }) : [];
                let pyIndex = 0;

                html += `<div class="prose-block mb-6 sm:mb-8 last:mb-0 pb-5 sm:pb-6 border-b border-slate-100 last:border-b-0">
                    <div class="prose-paragraph flex flex-wrap items-baseline text-left leading-[2.3] sm:leading-[2.5]">
                        <span class="inline-block w-6 sm:w-8 shrink-0 select-none"></span>`;

                for (let i = 0; i < chars.length; i++) {
                    let char = chars[i];
                    if (/[^一-龥]/.test(char)) {
                        let segTime = data.script_json[currentJsonIdx] ? data.script_json[currentJsonIdx].start_time : 0;
                        let isLowerPunct = /^[，。、：；]$/.test(char);
                        let punctClass = isLowerPunct ? "prose-punct punct-lower" : "prose-punct";
                        html += `<div class="prose-word prose-punct-wrap inline-flex items-baseline segment-char-${currentJsonIdx} align-bottom mr-1" data-time="${segTime}"><span class="${punctClass} text-[27px] sm:text-[30px] md:text-[32px] text-slate-700 font-semibold font-tc">${char}</span></div>`;
                    } else {
                        let py = pyArray[pyIndex] || '';
                        pyIndex++; 
                        
                        let mappedIdx = pureHanziMap[pureHanziGlobalIdx];
                        if (mappedIdx !== undefined) currentJsonIdx = mappedIdx;
                        let segTime = data.script_json[currentJsonIdx] ? data.script_json[currentJsonIdx].start_time : 0;
                        html += `<div class="prose-word inline-flex flex-col items-center mx-[0.5px] px-[0.5px] segment-char-${currentJsonIdx} align-bottom" data-time="${segTime}" style="line-height: 1.15;"><span class="py-text text-[13px] sm:text-[14px] md:text-[15px] text-slate-400 font-medium font-sans mb-0.5 tracking-tight">${py}</span><span class="char-hanzi text-[27px] sm:text-[30px] md:text-[32px] text-slate-800 font-semibold font-tc">${char}</span></div>`;
                        pureHanziGlobalIdx++;
                    }
                }
                html += `</div>`;
                if (viStr) {
                    html += `
                    <div id="trans-${pIdx}" class="trans-text hidden mt-3.5 p-3.5 sm:p-4 rounded-xl bg-slate-50 border-l-4 border-primary text-slate-700 text-[14px] sm:text-[15px] md:text-[16px] font-medium not-italic leading-relaxed shadow-sm">
                        ${viStr}
                    </div>`;
                }
                html += `</div>`;
            });
            if (paragraphsVi.length > 0) {
                html += `
                <div class="mt-4 pt-4 border-t border-slate-100 flex flex-col gap-2">
                    <button type="button" onclick="const b = document.getElementById('fullReadingTransBox'); b.classList.toggle('hidden');" class="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:text-primaryDark transition-colors w-fit">
                        <i class="fa-solid fa-language text-sm"></i> <span>Xem toàn bộ bản dịch tiếng Việt</span>
                    </button>
                    <div id="fullReadingTransBox" class="hidden mt-1 p-3.5 sm:p-4 bg-slate-50 rounded-xl border border-slate-200/70 text-xs sm:text-sm text-slate-600 leading-relaxed space-y-2">
                        ${paragraphsVi.map(p => `<p>${p}</p>`).join('')}
                    </div>
                </div>`;
            }
            html += `</div>`;
        }

        container.innerHTML = html;
        toggleKaraokeModes();

        krVideoHiddenByPlay = false;
        if (useYT) {
            currentVideoStartOffset = data.video_start_offset || 0;
            karaokeAudio.pause();
            karaokeAudio.src = "";
            document.getElementById('karaokeVideoContainer').classList.remove('hidden');
            setupYouTubePlayer(data.youtube_id, currentVideoStartOffset);
        } else {
            stopYouTubePlayer();
            document.getElementById('karaokeVideoContainer').classList.add('hidden');
            karaokeAudio.preload = "auto";
            const targetAudioSrc = data.audio_url ? (AUDIO_BASE_URL + data.audio_url + (data.audio_url.includes('?') ? '&' : '?') + 'v=3.1.41') : "";
            if (karaokeAudio.src !== targetAudioSrc) {
                karaokeAudio.src = targetAudioSrc;
                if (targetAudioSrc) {
                    karaokeAudio.load();
                }
            }
        }
        resetKaraokeUI();
        const scArea = document.getElementById('karaokeScrollArea');
        if (scArea) scArea.scrollTop = 0;
        krLastUserScrollTime = 0;
        buildKaraokeQA(data.qa_json);

        

        // Nếu vừa nhảy tới đây từ 1 liên kết ngoài (Từ vựng/Ngữ pháp -> "xem trong hội thoại"),
        // đảm bảo đúng content_id đang hiện (đổi dropdown nếu cần) rồi cuộn + flash đúng dòng.
        if (window.__tdJumpTarget) {
            const target = window.__tdJumpTarget;
            const wantIdx = rawKaraokeData.findIndex(d => d.id === target.contentId);
            if (wantIdx >= 0 && wantIdx !== index) {
                renderKaraokeContent(wantIdx);
                return;
            }
            window.__tdJumpTarget = null;
            if (target.matchText) setTimeout(() => highlightKaraokeLine(target.matchText), 150);
        }
    }

    // Cuộn tới + nháy sáng dòng hội thoại/đoạn văn khớp với 1 câu trong context ngoài
    // (từ vựng hoặc ngữ pháp). So khớp textContent (bỏ khoảng trắng) vì transcript bị
    // tách thành nhiều span theo từng ký tự cho hiệu ứng karaoke, không thể match nguyên chuỗi.
    function highlightKaraokeLine(matchText) {
        const target = String(matchText || '').replace(/\s+/g, '');
        if (!target) return;
        const candidates = document.querySelectorAll('#dialogueContainer .dialogue-row, #dialogueContainer .prose-block');
        for (const el of candidates) {
            const txt = (el.textContent || '').replace(/\s+/g, '');
            if (txt.includes(target)) {
                krLastUserScrollTime = 0; if (typeof smartScroll === 'function') smartScroll(el, true); else el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el.style.transition = 'background-color .4s';
                el.style.backgroundColor = document.documentElement.getAttribute('data-theme') === 'dark' ? 'rgba(99, 102, 241, 0.28)' : '#FEF3C7';
                setTimeout(() => { el.style.backgroundColor = ''; }, 2200);
                break;
            }
        }
    }

    // ---------------------------------------------------------
    // Q&A NGHE HIỂU — 5 câu trắc nghiệm song ngữ Việt/Trung, hiện ngay dưới Hội thoại
    // (không cần nghe hết audio mới thấy — kéo xuống là thấy luôn). Nghe xong audio
    // chỉ phát thêm tiếng "ting" + tự cuộn tới đây, không còn quyết định ẩn/hiện nữa.
    // ---------------------------------------------------------
    let karaokeTingSound = null;
    let karaokeQAData = [];
    let karaokeQALang = localStorage.getItem('karaokeQALang') || 'zh';

    function renderKaraokeQA() {
        const list = document.getElementById('karaokeQAList');
        const langBtn = document.getElementById('karaokeQALangBtn');
        if (langBtn) langBtn.innerText = karaokeQALang === 'vi' ? '中文' : 'Tiếng Việt';

        // Giữ lại đáp án đang chọn trước khi render lại, để đổi ngôn ngữ không làm mất lựa chọn
        const prevSelections = {};
        list.querySelectorAll('.qa-question').forEach(qEl => {
            const checked = qEl.querySelector('input:checked');
            if (checked) prevSelections[qEl.dataset.qi] = checked.value;
        });

        list.innerHTML = karaokeQAData.map((qa, qi) => `
            <div class="qa-question" data-qi="${qi}" data-correct="${qa.correct_index}">
                <p class="font-bold text-sm text-brandNavy mb-2 ${karaokeQALang === 'zh' ? 'font-tc' : ''}">${qi + 1}. ${qa.question[karaokeQALang]}</p>
                <div class="flex flex-col gap-2">
                    ${(qa.options || []).map((opt, oi) => `
                        <label class="qa-option flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50 transition-all text-sm ${karaokeQALang === 'zh' ? 'font-tc' : ''}">
                            <input type="radio" name="qa-${qi}" value="${oi}" class="accent-primary" ${prevSelections[qi] == oi ? 'checked' : ''}>
                            <span>${opt[karaokeQALang]}</span>
                        </label>
                    `).join('')}
                </div>
            </div>
        `).join('');
    }

    function toggleKaraokeQALang() {
        karaokeQALang = karaokeQALang === 'vi' ? 'zh' : 'vi';
        localStorage.setItem('karaokeQALang', karaokeQALang);
        renderKaraokeQA();
    }

    function buildKaraokeQA(qaJson) {
        const block = document.getElementById('karaokeQABlock');
        const resultEl = document.getElementById('karaokeQAResult');
        const submitBtn = document.getElementById('karaokeQASubmitBtn');
        resultEl.classList.add('hidden');
        resultEl.innerHTML = '';
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-50', 'pointer-events-none');
        document.getElementById('karaokeReviewBlock').classList.add('hidden');

        karaokeQAData = Array.isArray(qaJson) ? qaJson : [];
        if (karaokeQAData.length === 0) {
            block.classList.add('hidden');
            document.getElementById('karaokeQAList').innerHTML = '';
            return;
        }
        block.classList.remove('hidden'); // hiện ngay khi vào bài, không chờ nghe hết
        renderKaraokeQA();
    }

    function playKaraokeChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                if (!window.__karaokeAudioCtx) window.__karaokeAudioCtx = new AudioCtx();
                const ctx = window.__karaokeAudioCtx;
                if (ctx.state === 'suspended') ctx.resume();
                const now = ctx.currentTime;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(880, now);
                osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);
                gain.gain.setValueAtTime(0.12, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.35);
                return;
            }
        } catch (e) {}
        try {
            if (!karaokeTingSound) karaokeTingSound = new Audio('/pwa/sounds/ting.mp3');
            karaokeTingSound.currentTime = 0;
            karaokeTingSound.play().catch(() => {});
        } catch (e) {}
    }

    function showKaraokeQAIfAny() {
        // Nghe xong 1 lượt -> phát tiếng "ting" báo hiệu + cuộn xuống khối Q&A (nếu có).
        // Khối Q&A đã hiện sẵn từ đầu (buildKaraokeQA), ở đây chỉ còn việc nhắc + cuộn tới.
        if (karaokeQAData.length === 0) return;
        playKaraokeChime();
        const block = document.getElementById('karaokeQABlock');
        krLastUserScrollTime = 0;
        if (typeof smartScroll === 'function') smartScroll(block, true);
    }

    function submitKaraokeQA() {
        const list = document.getElementById('karaokeQAList');
        const resultEl = document.getElementById('karaokeQAResult');
        const submitBtn = document.getElementById('karaokeQASubmitBtn');
        const questions = list.querySelectorAll('.qa-question');
        let correctCount = 0;

        questions.forEach(qEl => {
            const qi = qEl.dataset.qi;
            const correctIdx = qEl.dataset.correct;
            const checked = qEl.querySelector(`input[name="qa-${qi}"]:checked`);
            const labels = qEl.querySelectorAll('.qa-option');
            labels.forEach(label => {
                const input = label.querySelector('input');
                label.classList.remove('border-emerald-400', 'bg-emerald-50', 'border-td-red', 'bg-red-50');
                if (input.value === correctIdx) {
                    label.classList.add('border-emerald-400', 'bg-emerald-50');
                } else if (checked && input.value === checked.value) {
                    label.classList.add('border-td-red', 'bg-red-50');
                }
            });
            if (checked && checked.value === correctIdx) correctCount++;
        });

        const total = questions.length;
        resultEl.classList.remove('hidden');
        if (correctCount === total) {
            resultEl.className = 'mt-4 text-center font-black text-sm text-emerald-600';
            resultEl.innerHTML = `🎉 Chính xác ${correctCount}/${total}! Bạn nghe rất tốt.`;
        } else {
            resultEl.className = 'mt-4 text-center font-black text-sm text-td-red';
            resultEl.innerHTML = `Đúng ${correctCount}/${total}. Đáp án đúng đã tô xanh, thử nghe lại nhé.`;
        }
        submitBtn.disabled = true;
        submitBtn.classList.add('opacity-50', 'pointer-events-none');

        loadKaraokeReview();
    }

    // Gọi sau khi làm xong Kiểm tra nghe hiểu — tải ngữ pháp + từ vựng đã xuất hiện
    // trong bài (LessonGrammarMap + Vocabularies.lesson_id) để ôn nhanh tại chỗ.
    // Chỉ hiện khối này nếu có ít nhất 1 điểm ngữ pháp hoặc từ vựng.
    function krReviewEsc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // Mở chi tiết 1 từ trong "Từ điển" (cùng cơ chế hzTipOpenDetail ở hanzi_popup.php:
    // switchTab sang dict-lookup rồi bắn event dict-lookup-open cho trang đó tự load).
    function krOpenVocabDetail(dictId) {
        if (!dictId) return;
        switchTab('dict-lookup');
        setTimeout(() => window.dispatchEvent(new CustomEvent('dict-lookup-open', { detail: { dict_id: dictId } })), 0);
    }

    function krOpenGrammarDetail(grammarId) {
        switchTab('grammar-hub');
        if (typeof gmhOnOpen === 'function') gmhOnOpen();
        setTimeout(() => { if (typeof window.gmhOpenDetail === 'function') window.gmhOpenDetail(grammarId); }, 0);
    }

    function loadKaraokeReview() {
        const item = rawKaraokeData && rawKaraokeData[currentKaraokeIdx];
        const lid = item && item.lesson_id;
        if (!lid) return;

        const block = document.getElementById('karaokeReviewBlock');
        const grammarSection = document.getElementById('karaokeReviewGrammarSection');
        const vocabSection = document.getElementById('karaokeReviewVocabSection');
        const grammarEl = document.getElementById('karaokeReviewGrammar');
        const vocabEl = document.getElementById('karaokeReviewVocab');
        const countEl = document.getElementById('karaokeReviewCount');
        grammarSection.classList.add('hidden');
        vocabSection.classList.add('hidden');
        grammarEl.innerHTML = '';
        vocabEl.innerHTML = '<div class="col-span-full text-center text-slate-400 text-xs py-4"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        vocabSection.classList.remove('hidden');
        if (countEl) countEl.textContent = '';
        block.classList.remove('hidden');

        // Bảng màu xoay vòng cho khung số thứ tự + viền trái mỗi thẻ ngữ pháp, giúp phân biệt
        // nhanh bằng mắt khi có từ 2 điểm ngữ pháp trở lên trong cùng 1 bài.
        const KR_GRAMMAR_COLORS = [
            { badge: 'bg-primary', border: 'border-l-primary', tint: 'from-primary/5' },
            { badge: 'bg-amber-500', border: 'border-l-amber-400', tint: 'from-amber-500/5' },
        ];

        fetch(`/api.php?action=get_lesson_review&lesson_id=${lid}`)
            .then(r => r.json())
            .then(res => {
                if (!res.success || !res.data) { block.classList.add('hidden'); return; }
                const { grammar, vocab } = res.data;

                if ((!grammar || grammar.length === 0) && (!vocab || vocab.length === 0)) {
                    block.classList.add('hidden');
                    return;
                }

                if (countEl) {
                    const parts = [];
                    if (grammar && grammar.length) parts.push(`${grammar.length} ngữ pháp`);
                    if (vocab && vocab.length) parts.push(`${vocab.length} từ vựng`);
                    countEl.textContent = parts.join(' · ');
                }

                if (grammar && grammar.length) {
                    grammarSection.classList.remove('hidden');
                    grammarEl.innerHTML = grammar.map((g, i) => {
                        const ex = g.example;
                        const c = KR_GRAMMAR_COLORS[i % KR_GRAMMAR_COLORS.length];
                        return `
                        <button onclick="krOpenGrammarDetail(${g.grammar_id})"
                            class="relative text-left w-full pl-5 pr-4 py-3.5 rounded-2xl bg-gradient-to-br ${c.tint} to-white border-l-4 ${c.border} border-y border-r border-slate-100 shadow-sm hover:shadow-md active:scale-[0.99] transition-all group">
                            <span class="absolute -left-3 -top-2.5 w-6 h-6 rounded-full ${c.badge} text-white text-[11px] font-black flex items-center justify-center shadow-sm">${i + 1}</span>
                            <div class="flex items-start justify-between gap-2">
                                <div class="min-w-0 flex-1">
                                    <div class="flex items-baseline gap-1.5 flex-wrap">
                                        <span class="font-black text-brandNavy text-lg font-tc">${krReviewEsc(g.pattern_zh)}</span>
                                        <span class="text-slate-400 text-xs font-bold">${krReviewEsc(g.pattern_pinyin || '')}</span>
                                    </div>
                                    <div class="text-slate-600 text-xs font-bold mt-0.5">${krReviewEsc(g.title_vi || '')}</div>
                                    ${ex ? `
                                    <div class="mt-2.5 bg-white/80 rounded-xl px-3 py-2 border border-slate-100">
                                        <div class="text-sm font-bold text-slate-700 font-tc"><i class="fa-solid fa-quote-left text-primary/30 text-[10px] mr-1"></i>${krReviewEsc(ex.example_zh)}</div>
                                        <div class="text-[11px] text-slate-400 mt-0.5">${krReviewEsc(ex.example_vi || '')}</div>
                                    </div>` : ''}
                                </div>
                                <i class="fa-solid fa-chevron-right text-primary/40 text-xs mt-1.5 shrink-0 group-hover:translate-x-0.5 transition-transform"></i>
                            </div>
                        </button>
                    `;
                    }).join('');
                }

                if (vocab && vocab.length) {
                    vocabSection.classList.remove('hidden');
                    vocabEl.innerHTML = vocab.map(v => `
                        <button onclick="krOpenVocabDetail(${v.dict_id || 0})"
                            class="flex flex-col items-center text-center gap-0.5 px-2 py-3 rounded-2xl bg-gradient-to-b from-white to-slate-50 border border-slate-100 hover:border-primary/30 hover:from-primary/5 hover:to-primary/10 shadow-sm hover:shadow-md active:scale-95 transition-all"
                            title="${krReviewEsc(v.definition || '')}">
                            <span class="font-black text-brandNavy text-lg font-tc leading-tight">${krReviewEsc(v.hanzi)}</span>
                            <span class="text-primary/70 text-[11px] font-bold">${krReviewEsc(v.pinyin || '')}</span>
                        </button>
                    `).join('');
                } else {
                    vocabSection.classList.add('hidden');
                }

                krLastUserScrollTime = 0;
                if (typeof smartScroll === 'function') smartScroll(block, true);
            })
            .catch(() => { block.classList.add('hidden'); });
    }

    let krLastUserScrollTime = 0;

    function smartScroll(element, force = false) {
        if (!element || !element.getBoundingClientRect) return;
        const scrollArea = document.getElementById('karaokeScrollArea');
        if (!scrollArea) return;

        // Nếu người dùng vừa chủ động cuộn tay trong 3.5s qua (đang lướt đọc bài), không ép cuộn trừ khi có cờ force
        if (!force && (Date.now() - krLastUserScrollTime < 3500)) return;

        const rect = element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        const areaRect = scrollArea.getBoundingClientRect();
        if (!areaRect.height) return;

        let targetScrollTop;
        if (rect.height > areaRect.height * 0.6) {
            // Khối lớn (như phần Q&A hoặc Ôn tập sau bài): cuộn để đỉnh khối cách mép trên 16px
            const diff = (rect.top - areaRect.top) - 16;
            targetScrollTop = scrollArea.scrollTop + diff;
        } else {
            // Dòng thoại hoặc câu đọc: định vị tâm điểm dòng thoại tại vị trí đọc mắt tự nhiên (~38% chiều cao khung nhìn)
            const elemCenterRel = (rect.top - areaRect.top) + (rect.height / 2);
            const targetOffset = areaRect.height * 0.38;
            const diff = elemCenterRel - targetOffset;
            if (Math.abs(diff) < 8) return;
            targetScrollTop = scrollArea.scrollTop + diff;
        }

        const maxScroll = scrollArea.scrollHeight - scrollArea.clientHeight;
        if (targetScrollTop < 0) targetScrollTop = 0;
        if (targetScrollTop > maxScroll) targetScrollTop = maxScroll;

        if (Math.abs(scrollArea.scrollTop - targetScrollTop) < 4) return;

        scrollArea.scrollTo({
            top: targetScrollTop,
            behavior: 'smooth'
        });
    }

    function cancelAutoScroll() { krLastUserScrollTime = Date.now(); }

    function setupKaraokeEvents() {
        const scrollArea = document.getElementById('karaokeScrollArea');
        if(scrollArea) {
            const onUserScroll = () => { krLastUserScrollTime = Date.now(); };
            scrollArea.addEventListener('wheel', onUserScroll, {passive: true});
            scrollArea.addEventListener('touchstart', onUserScroll, {passive: true});
            scrollArea.addEventListener('touchmove', onUserScroll, {passive: true});
            // Video ẩn khi phát chỉ hiện lại lúc cuộn lên tối đa -> theo dõi cuộn để cập nhật (rAF-throttled).
            let krScrollRaf = 0;
            scrollArea.addEventListener('scroll', () => {
                if (!krVideoHiddenByPlay || krScrollRaf) return;
                krScrollRaf = requestAnimationFrame(() => { krScrollRaf = 0; krUpdateVideoVisibility(); });
            }, {passive: true});
        }

        let ptrStartX = 0, ptrStartY = 0, isScrolling = false;
        const containerApp = document.getElementById('dialogueContainer');
        if(containerApp) {
            containerApp.addEventListener('pointerdown', (e) => { ptrStartX = e.clientX; ptrStartY = e.clientY; isScrolling = false; });
            containerApp.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - ptrStartX) > 10 || Math.abs(e.clientY - ptrStartY) > 10) isScrolling = true; });
            
            containerApp.addEventListener('click', (e) => {
                if (isScrolling) return;
                // Report #143: người dùng bôi đen chữ để tra từ (hanzi_popup.php) nhưng mouseup
                // xong vẫn kích hoạt tiếp click seek-audio bên dưới -> audio nhảy vị trí + màn hình
                // tự cuộn theo câu mới (smartScroll trong updateKaraokeHighlight), cảm giác "bị quay
                // ra ngoài" ngay lúc đang xem popup nghĩa. Bỏ qua click nếu đang có vùng bôi đen.
                const sel = window.getSelection && window.getSelection();
                if (sel && !sel.isCollapsed && sel.toString().trim()) return;
                let segment = e.target.closest('.dialogue-row') || e.target.closest('.prose-word') || e.target.closest('[data-time]');
                if (segment) {
                    krLastUserScrollTime = 0;
                    let row = segment.closest('.dialogue-row') || segment;
                    if (row && typeof smartScroll === 'function') smartScroll(row, true);
                    let time = parseFloat(segment.getAttribute('data-time'));
                    if (!isNaN(time) && time >= 0) {
                        if (useYT) {
                            if (!isKaraokePlaying) globalAudioPlayer.pause();
                            seekYtWhenReady(time, !isKaraokePlaying);
                        } else {
                            seekKaraokeAudioWhenReady(time);
                        }
                    }
                }
            });
        }

        document.getElementById('karaokePlayBtn').onclick = () => {
            if (useYT) {
                if (!ytPlayer || typeof ytPlayer.playVideo !== 'function') {
                    // Player còn đang khởi tạo -> xếp hàng, tự phát khi sẵn sàng thay vì im lặng bỏ qua.
                    globalAudioPlayer.pause();
                    playYtWhenReady();
                    return;
                }
                if (isKaraokePlaying) {
                    krClearYtWatchdog();
                    ytPlayer.pauseVideo();
                } else {
                    globalAudioPlayer.pause();
                    // Bỏ qua đoạn đầu (trước câu đầu tiên) hoặc phát lại từ đầu nếu đã nghe hết —
                    // giống hệt nhánh audio bên dưới, để bấm play luôn vào thẳng câu đầu tiên.
                    const cur = (typeof ytPlayer.getCurrentTime === 'function') ? ytPlayer.getCurrentTime() : 0;
                    const dur = (typeof ytPlayer.getDuration === 'function') ? ytPlayer.getDuration() : 0;
                    if (cur < currentVideoStartOffset || (dur && cur >= dur - 0.3)) {
                        ytPlayer.seekTo(currentVideoStartOffset, true);
                    }
                    krStartYtWatchdog();
                    ytPlayer.playVideo();
                }
                return;
            }
            if (isKaraokePlaying) {
                karaokeAudio.pause();
                document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-play ml-0.5 sm:ml-1 text-sm sm:text-lg"></i>';
                isKaraokePlaying = false;
            } else {
                globalAudioPlayer.pause();
                if (karaokeAudio.currentTime < firstKaraokeValidStartTime || karaokeAudio.currentTime === karaokeAudio.duration) {
                    karaokeAudio.currentTime = firstKaraokeValidStartTime;
                }
                karaokeAudio.play();
                document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-pause ml-0 text-sm sm:text-lg"></i>';
                isKaraokePlaying = true;
            }
        };

        document.getElementById('karaokeProgressContainer').onclick = function(e) {
            let width = this.clientWidth;
            if (!width) return;
            let clickX = e.offsetX;
            if (useYT) {
                if (!ytPlayer || typeof ytPlayer.getDuration !== 'function') return;
                ytPlayer.seekTo((clickX / width) * (ytPlayer.getDuration() || 0), true);
                return;
            }
            if (!Number.isFinite(karaokeAudio.duration) || karaokeAudio.duration <= 0) return;
            karaokeAudio.currentTime = (clickX / width) * karaokeAudio.duration;
        };

        // Logic highlight dùng chung cho cả audio (ontimeupdate/polling) và video (polling getCurrentTime)
        function updateKaraokeHighlight(t, d) {
            d = d || 1;
            document.getElementById('karaokeProgressBar').style.width = (t / d * 100) + '%';
            let m = Math.floor(t / 60);
            let s = Math.floor(t % 60);
            document.getElementById('karaokeCurrentTime').innerText = `${m}:${s.toString().padStart(2, '0')}`;

            // LEAD_IN: đón đầu nhẹ 80ms để chữ chuyển màu mượt ngay trước âm thanh,
            // nhưng luôn kẹp >= end của câu trước để không bao giờ cắt ngang khi người nói chưa dứt câu.
            const LEAD_IN = 0.08;
            let activeIdx = -1;
            const totalLines = Array.isArray(currentKaraokeLines) ? currentKaraokeLines.length : 0;

            for (let i = 0; i < totalLines; i++) {
                const line = currentKaraokeLines[i];
                const start = isCurrentTypeDialogue ? line.startTime : line.start_time;
                const end = isCurrentTypeDialogue ? line.endTime : line.end_time;
                if (start === undefined || start < 0) continue;

                const prevEnd = i > 0 ? Math.min(start, (isCurrentTypeDialogue ? currentKaraokeLines[i - 1].endTime : currentKaraokeLines[i - 1].end_time) || 0) : 0;
                const effectiveStart = Math.max(prevEnd, Math.max(0, start - LEAD_IN));
                let effectiveEnd;

                if (i < totalLines - 1) {
                    const nextLine = currentKaraokeLines[i + 1];
                    const realNextStart = isCurrentTypeDialogue ? nextLine.startTime : nextLine.start_time;
                    if (realNextStart !== undefined && realNextStart > 0) {
                        const nextEffectiveStart = Math.max(end, realNextStart - LEAD_IN);
                        if (isCurrentTypeDialogue) {
                            // Đối thoại: câu trước nhường ngay cho câu sau tại điểm đón đầu (không cắt sớm trước end)
                            effectiveEnd = Math.min(end + 0.35, nextEffectiveStart);
                        } else {
                            // Bài đọc đoạn văn: giữ chữ xanh liền mạch cho tới khi câu kế tiếp bắt đầu đón đầu
                            effectiveEnd = Math.max(effectiveStart + 0.05, nextEffectiveStart);
                        }
                    } else {
                        effectiveEnd = end + 0.35;
                    }
                } else {
                    effectiveEnd = end + 0.5;
                }

                if (t >= effectiveStart && t <= effectiveEnd) {
                    activeIdx = i;
                    break;
                }
            }

            if (activeIdx !== lastKaraokeActiveLineIdx) {
                if (isCurrentTypeDialogue) {
                    document.querySelectorAll('.dialogue-row').forEach(el => el.classList.remove('karaoke-active'));
                    if (activeIdx !== -1) {
                        let row = document.getElementById(`karaoke-line-${activeIdx}`);
                        if (row) {
                            row.classList.add('karaoke-active');
                            smartScroll(row);
                        }
                    }
                } else {
                    document.querySelectorAll('.segment-active').forEach(el => el.classList.remove('segment-active'));
                    if (activeIdx !== -1) {
                        let segments = document.querySelectorAll(`.segment-char-${activeIdx}`);
                        segments.forEach(el => el.classList.add('segment-active'));
                        if (segments.length > 0) smartScroll(segments[0]);
                    }
                }
                lastKaraokeActiveLineIdx = activeIdx;
            }
        }
        window.updateKaraokeHighlight = updateKaraokeHighlight;

        karaokeAudio.ontimeupdate = () => {
            if (!isKaraokePlaying && karaokeAudio.ended) return;
            updateKaraokeHighlight(karaokeAudio.currentTime, karaokeAudio.duration || 1);
        };
        karaokeAudio.onplay = startAudioPolling;
        karaokeAudio.onpause = stopAudioPolling;

        karaokeAudio.onended = () => {
            stopAudioPolling();
            // Nếu đang bật lặp lại: tua về đầu hội thoại và phát tiếp thay vì dừng.
            if (typeof isKaraokeLooping !== 'undefined' && isKaraokeLooping) {
                karaokeAudio.currentTime = firstKaraokeValidStartTime;
                karaokeAudio.play();
                isKaraokePlaying = true;
                startAudioPolling();
                document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-pause ml-0 text-sm sm:text-lg"></i>';
                return;
            }
            try { karaokeAudio.pause(); } catch(e) {}
            isKaraokePlaying = false;
            // Nghe xong 1 lượt Hội thoại ngữ cảnh -> thưởng điểm (1 lần/hội thoại, server có trần ngày)
            // Bài karaoke thường nghe hết cũng được thưởng (nguồn 'karaoke'), 1 lần/bài.
            if (typeof recordLearningActivity === 'function') {
                const src = isCurrentTypeDialogue ? 'dialogue' : 'karaoke';
                window._dialogueRewarded = window._dialogueRewarded || new Set();
                const dkey = src + ':' + (typeof currentKaraokeIdx !== 'undefined' ? currentKaraokeIdx : 0);
                if (!window._dialogueRewarded.has(dkey)) {
                    window._dialogueRewarded.add(dkey);
                    recordLearningActivity(src);
                }
            }
            resetKaraokeUI();
            showKaraokeQAIfAny();
        };
    }

    function toggleKaraokeLoop() {
        isKaraokeLooping = !isKaraokeLooping;
        const btn = document.getElementById('karaokeLoopBtn');
        if (!btn) return;
        if (isKaraokeLooping) {
            btn.classList.remove('bg-white', 'md:bg-slate-100', 'text-slate-600');
            btn.classList.add('bg-primary', 'text-white', 'shadow-md');
        } else {
            btn.classList.remove('bg-primary', 'text-white', 'shadow-md');
            btn.classList.add('bg-white', 'md:bg-slate-100', 'text-slate-600');
        }
    }

    function resetKaraokeUI() {
        stopVideoPolling();
        stopAudioPolling();
        isKaraokePlaying = false;
        try { karaokeAudio.pause(); } catch(e) {}
        document.getElementById('karaokePlayBtn').innerHTML = '<i class="fa-solid fa-play ml-0.5 sm:ml-1 text-sm sm:text-lg"></i>';
        document.getElementById('karaokeProgressBar').style.width = '0%';
        document.getElementById('karaokeCurrentTime').innerText = '0:00';
        lastKaraokeActiveLineIdx = -1;
        if (isCurrentTypeDialogue) document.querySelectorAll('.dialogue-row').forEach(el => el.classList.remove('karaoke-active'));
        else document.querySelectorAll('.segment-active').forEach(el => el.classList.remove('segment-active'));
    }

    function rewindAudio() {
        if (useYT) {
            if (!ytPlayer || typeof ytPlayer.getCurrentTime !== 'function') return;
            let newTime = ytPlayer.getCurrentTime() - 5;
            ytPlayer.seekTo(newTime < currentVideoStartOffset ? currentVideoStartOffset : newTime, true);
            return;
        }
        let newTime = karaokeAudio.currentTime - 5;
        karaokeAudio.currentTime = newTime < firstKaraokeValidStartTime ? firstKaraokeValidStartTime : newTime;
    }

    function forwardAudio() {
        if (useYT) {
            if (!ytPlayer || typeof ytPlayer.getCurrentTime !== 'function') return;
            let d = ytPlayer.getDuration() || 0;
            let newTime = ytPlayer.getCurrentTime() + 5;
            ytPlayer.seekTo(newTime > d ? d : newTime, true);
            return;
        }
        let newTime = karaokeAudio.currentTime + 5;
        karaokeAudio.currentTime = newTime > karaokeAudio.duration ? karaokeAudio.duration : newTime;
    }

    document.addEventListener('visibilitychange', () => {
        if (document.hidden && isKaraokePlaying) {
            if (useYT) {
                if (ytPlayer && typeof ytPlayer.pauseVideo === 'function') { try { ytPlayer.pauseVideo(); } catch (e) {} }
            } else {
                karaokeAudio.pause();
            }
            isKaraokePlaying = false;
            const btn = document.getElementById('karaokePlayBtn');
            if (btn) btn.innerHTML = '<i class="fa-solid fa-play ml-0.5 sm:ml-1 text-sm sm:text-lg"></i>';
        }
    });

    function toggleKaraokePlay() {
        const btn = document.getElementById('karaokePlayBtn');
        if (btn && typeof btn.onclick === 'function') {
            btn.onclick();
        }
    }

    function getCurrentKaraokeSentenceIdx() {
        if (!currentKaraokeLines || currentKaraokeLines.length === 0) return 0;
        let curTime = 0;
        if (useYT) {
            curTime = (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') ? ytPlayer.getCurrentTime() : 0;
        } else {
            curTime = (karaokeAudio && !isNaN(karaokeAudio.currentTime)) ? karaokeAudio.currentTime : 0;
        }

        if (lastKaraokeActiveLineIdx >= 0 && lastKaraokeActiveLineIdx < currentKaraokeLines.length) {
            let line = currentKaraokeLines[lastKaraokeActiveLineIdx];
            let s = isCurrentTypeDialogue ? line.startTime : line.start_time;
            let e = isCurrentTypeDialogue ? line.endTime : line.end_time;
            if (s !== undefined && curTime >= s - 0.2 && curTime <= (e + 0.4)) {
                return lastKaraokeActiveLineIdx;
            }
        }

        let candidate = -1;
        for (let i = 0; i < currentKaraokeLines.length; i++) {
            let line = currentKaraokeLines[i];
            let s = isCurrentTypeDialogue ? line.startTime : line.start_time;
            let e = isCurrentTypeDialogue ? line.endTime : line.end_time;
            if (s === undefined || s < 0) continue;
            if (curTime >= s && curTime <= (e + 0.3)) {
                return i;
            }
            if (curTime >= s) {
                candidate = i;
            }
        }
        return candidate !== -1 ? candidate : 0;
    }

    function seekKaraokeToSentence(idx) {
        if (!currentKaraokeLines || currentKaraokeLines.length === 0) return;
        idx = Math.max(0, Math.min(idx, currentKaraokeLines.length - 1));
        let line = currentKaraokeLines[idx];
        let time = isCurrentTypeDialogue ? line.startTime : line.start_time;
        if (time === undefined || time === null || isNaN(time) || time < 0) time = 0;

        if (useYT) {
            seekYtWhenReady(time, true);
        } else {
            seekKaraokeAudioWhenReady(time);
        }

        krLastUserScrollTime = 0;
        lastKaraokeActiveLineIdx = idx;
        if (isCurrentTypeDialogue) {
            document.querySelectorAll('.dialogue-row').forEach(el => el.classList.remove('karaoke-active'));
            let row = document.getElementById(`karaoke-line-${idx}`);
            if (row) {
                row.classList.add('karaoke-active');
                if (typeof smartScroll === 'function') smartScroll(row, true);
            }
        } else {
            let proseEl = document.querySelector(`.segment-char-${idx}`);
            if (proseEl && typeof smartScroll === 'function') smartScroll(proseEl, true);
        }
    }

    function karaokePrevSentence() {
        if (!currentKaraokeLines || currentKaraokeLines.length === 0) return;
        let curIdx = getCurrentKaraokeSentenceIdx();
        let curTime = 0;
        if (useYT) {
            curTime = (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') ? ytPlayer.getCurrentTime() : 0;
        } else {
            curTime = (karaokeAudio && !isNaN(karaokeAudio.currentTime)) ? karaokeAudio.currentTime : 0;
        }
        let curLine = currentKaraokeLines[curIdx];
        let start = curLine ? (isCurrentTypeDialogue ? curLine.startTime : curLine.start_time) : 0;

        let targetIdx = curIdx;
        if (curTime > start + 1.5) {
            targetIdx = curIdx;
        } else {
            targetIdx = Math.max(0, curIdx - 1);
        }
        seekKaraokeToSentence(targetIdx);
    }

    function karaokeNextSentence() {
        if (!currentKaraokeLines || currentKaraokeLines.length === 0) return;
        let curIdx = getCurrentKaraokeSentenceIdx();
        let targetIdx = Math.min(currentKaraokeLines.length - 1, curIdx + 1);
        seekKaraokeToSentence(targetIdx);
    }

    window.toggleKaraokePlay = toggleKaraokePlay;
    window.karaokePrevSentence = karaokePrevSentence;
    window.karaokeNextSentence = karaokeNextSentence;

    // Hotkeys bàn phím cho Hội thoại: Space (Phát/Dừng), ArrowLeft/Right (Câu trước/tiếp)
    window.addEventListener('keydown', (e) => {
        const view = document.getElementById('view-karaoke');
        if (!view || view.classList.contains('hidden')) return;

        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;

        if (e.code === 'Space' || e.key === ' ' || e.keyCode === 32) {
            e.preventDefault();
            toggleKaraokePlay();
        } else if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft') {
            e.preventDefault();
            karaokePrevSentence();
        } else if (e.code === 'ArrowRight' || e.key === 'ArrowRight') {
            e.preventDefault();
            karaokeNextSentence();
        }
    });

    // setupKaraokeEvents() gắn onclick cho nút Play, thanh tiến trình và các dòng hội thoại —
    // KHÔNG gọi ở đây: index.php đã tự gọi đúng 1 lần trong DOMContentLoaded (grep
    // "if(typeof setupKaraokeEvents === 'function') setupKaraokeEvents();"). Gọi thêm lần nữa ở
    // đây từng khiến listener bị đăng ký trùng, bấm 1 câu chạy 2 lần cùng lúc gây xung đột trạng thái.

;

function calculateTOCFL() {
        const listeningInput = document.getElementById('scoreListening').value;
        const readingInput = document.getElementById('scoreReading').value;
        if(listeningInput === "" || readingInput === "") {
            alert("Vui lòng nhập đầy đủ Điểm Nghe và Điểm Đọc!");
            return;
        }

        const l = parseInt(listeningInput), r = parseInt(readingInput);
        if (l < 0 || l > 700 || r < 0 || r > 700) {
            alert("Điểm nhập vào không hợp lệ! Vui lòng nhập điểm từ 0 đến 700 cho mỗi kỹ năng.");
            return;
        }

        const total = l + r;
        let resultInfo = { level: "Chưa đạt", name: "Cần cố gắng thêm nhé!" };

        // Đánh giá dựa trên yêu cầu của Bảng (cần thoả mãn cả Nghe, Đọc, và Tổng)
        if (l >= 620 && r >= 655 && total >= 1345) resultInfo = { level: "TOCFL 6 (C2)", name: "精通級" };
        else if (l >= 580 && r >= 585 && total >= 1210) resultInfo = { level: "TOCFL 5 (C1)", name: "流利級" };
        else if (l >= 515 && r >= 530 && total >= 1125) resultInfo = { level: "TOCFL 4 (B2)", name: "高階級" };
        else if (l >= 460 && r >= 470 && total >= 970) resultInfo = { level: "TOCFL 3 (B1)", name: "進階級" };
        else if (l >= 395 && r >= 415 && total >= 885) resultInfo = { level: "TOCFL 2 (A2)", name: "基礎級" };
        else if (l >= 335 && r >= 340 && total >= 710) resultInfo = { level: "TOCFL 1 (A1)", name: "入門級" };
        else if (total >= 600) resultInfo = { level: "NOVICE 2", name: "準備級二級" };
        else if (total >= 385) resultInfo = { level: "NOVICE 1", name: "準備級一級" };
        else resultInfo = { level: "Chưa đạt chuẩn", name: "Hãy tiếp tục ôn luyện!" };

        document.getElementById('resultLevel').innerText = resultInfo.level;
        document.getElementById('resultName').innerText = resultInfo.name;
        document.getElementById('resultTotal').innerText = total;
        document.getElementById('resultCard').classList.remove('hidden');
    }

    function resetCalculator() {
        document.getElementById('scoreListening').value = "";
        document.getElementById('scoreReading').value = "";
        document.getElementById('resultCard').classList.add('hidden');
    }

;

(function () {
  'use strict';
  if (window.__hzPopupInit) return;
  window.__hzPopupInit = true;

  // CJK Ext-A (3400-4DBF) + Unified (4E00-9FFF) + Compatibility (F900-FAFF)
  var HAN_RE  = /[㐀-鿿豈-﫿]/;
  var HAN_NEG = /[^㐀-鿿豈-﫿]/g;

  var tip        = document.getElementById('hz-tip');
  var elWord     = document.getElementById('hz-tip-word');
  var elPy       = document.getElementById('hz-tip-py');
  var elVi       = document.getElementById('hz-tip-vi');
  var elBadge    = document.getElementById('hz-tip-badge');
  var elPos      = document.getElementById('hz-tip-pos');
  var elExBox    = document.getElementById('hz-tip-ex-box');
  var elExHanzi  = document.getElementById('hz-tip-ex-hanzi');
  var elExVi     = document.getElementById('hz-tip-ex-vi');
  var elSrc      = document.getElementById('hz-tip-src');
  var elSave     = document.getElementById('hz-tip-save');
  var elDetail   = document.getElementById('hz-tip-detail');

  window.__hzTipCurrentWord = '';
  window.__hzTipCurrentEx = '';
  window.__hzTipDictId = null;

  if (!tip) return;
  // Đưa tooltip ra body để không bị SPA ghi đè innerHTML của #mainContent
  if (tip.parentNode !== document.body) document.body.appendChild(tip);

  // ---- Từ điển tĩnh (lazy-load lần hover chữ Hán đầu tiên) ----
  var dictCN = null, dictHV = null, dictLoading = false;
  function ensureDict() {
    if (dictCN || dictLoading) return;
    dictLoading = true;
    fetch('/dict/cn_vi.json?v=1.4.8').then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { dictCN = j || {}; }).catch(function () { dictCN = {}; });
    fetch('/dict/hanviet.json').then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { dictHV = j || {}; }).catch(function () { dictHV = {}; });
  }

  // ---- Chỉ mục từ vựng đang load (nguồn DB, bài học hiện tại) ----
  var vIndex = null, vIndexLen = -1;
  function vocabIndex() {
    var vd = (typeof vocabData !== 'undefined' && Array.isArray(vocabData)) ? vocabData : [];
    if (vIndex && vIndexLen === vd.length) return vIndex;
    vIndex = {};
    for (var i = 0; i < vd.length; i++) {
      var h = (vd[i].hanzi || '').trim();
      if (h) vIndex[h] = {
        dict_id: vd[i].dict_id || vd[i].vocab_id || vd[i].id || null,
        py: vd[i].pinyin || '',
        vi: vd[i].definition || '',
        tocfl_band: vd[i].tocfl_band,
        part_of_speech: vd[i].part_of_speech
      };
    }
    vIndexLen = vd.length;
    return vIndex;
  }

  function toTrad(w) {
    try { if (typeof converterS2T === 'function' && converterS2T) return converterS2T(w); } catch (e) {}
    return w;
  }
  function toDisplay(w) {
    try { if (typeof getChar === 'function') return getChar(w); } catch (e) {}
    return w;
  }
  function pp() { return (typeof pinyinPro !== 'undefined') ? pinyinPro : (window.pinyinPro || null); }
  function genPinyin(w) {
    try { var p = pp(); if (p && typeof p.pinyin === 'function') return p.pinyin(w); } catch (e) {}
    return '';
  }

  // Cụm chữ dài nhất ưu tiên: quét độ dài từ 5 xuống 2, nếu có trong từ điển thì chọn
  var MAX_WORD = 5;
  function isKnown(sub) {
    var vi = vocabIndex();
    if (vi[sub]) return true;
    var t = toTrad(sub);
    if (t !== sub && vi[t]) return true;
    if (dictCN && (dictCN[sub] || dictCN[t])) return true;
    return false;
  }
  function wordAt(text, off) {
    var s = off, e = off;
    while (s > 0 && HAN_RE.test(text.charAt(s - 1))) s--;
    while (e < text.length - 1 && HAN_RE.test(text.charAt(e + 1))) e++;
    for (var len = MAX_WORD; len >= 2; len--) {
      var from = Math.max(s, off - len + 1);
      for (var start = from; start <= off; start++) {
        if (start + len - 1 > e) break;
        var sub = text.substr(start, len);
        if (isKnown(sub)) return { w: sub, start: start };
      }
    }
    return { w: text.charAt(off), start: off };
  }

  function caretAt(x, y) {
    if (document.caretRangeFromPoint) {
      var r = document.caretRangeFromPoint(x, y);
      if (r && r.startContainer && r.startContainer.nodeType === 3)
        return { node: r.startContainer, offset: r.startOffset };
    }
    if (document.caretPositionFromPoint) {
      var p = document.caretPositionFromPoint(x, y);
      if (p && p.offsetNode && p.offsetNode.nodeType === 3)
        return { node: p.offsetNode, offset: p.offset };
    }
    return null;
  }

  function charIndexInNode(node, x, y) {
    var t = node.nodeValue; if (!t) return -1;
    var range = document.createRange();
    for (var i = 0; i < t.length; i++) {
      range.setStart(node, i); range.setEnd(node, i + 1);
      var rects = range.getClientRects();
      for (var r = 0; r < rects.length; r++) {
        var rc = rects[r];
        if (x >= rc.left && x <= rc.right && y >= rc.top && y <= rc.bottom) return i;
      }
    }
    return -1;
  }

  function scanAt(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || el.closest('input, textarea, [contenteditable="true"], #hz-tip')) return null;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var range = document.createRange();
    var n;
    while ((n = walker.nextNode())) {
      if (!HAN_RE.test(n.nodeValue || '')) continue;
      range.selectNodeContents(n);
      var b = range.getBoundingClientRect();
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) continue;
      var idx = charIndexInNode(n, x, y);
      if (idx >= 0) return { node: n, offset: idx };
    }
    return null;
  }

  function wordUnderCursor(x, y) {
    var c = caretAt(x, y);
    if (c && c.node && c.node.nodeType === 3) {
      var exact = charIndexInNode(c.node, x, y);
      c = (exact >= 0) ? { node: c.node, offset: exact } : null;
    } else {
      c = null;
    }
    if (!c) c = scanAt(x, y);
    if (!c || !c.node || c.node.nodeType !== 3) return null;

    var host = c.node.parentElement;
    if (host && host.closest('input, textarea, [contenteditable="true"], #hz-tip')) return null;
    var text = c.node.nodeValue || '';
    var off = c.offset;
    if (!text || off < 0 || off >= text.length) return null;
    if (!HAN_RE.test(text.charAt(off))) return null;
    var r = wordAt(text, off);
    return { word: r.w, node: c.node, start: r.start };
  }

  var resCache = {};
  function lookupInstant(word) {
    var trad = toTrad(word);
    if (resCache.hasOwnProperty(trad)) return resCache[trad];
    var out = null;
    var vi = vocabIndex();
    if (vi[word]) out = { dict_id: vi[word].dict_id, py: vi[word].py, vi: vi[word].vi, src: 'Từ bài học', tocfl_band: vi[word].tocfl_band, pos: vi[word].part_of_speech };
    else if (vi[trad]) out = { dict_id: vi[trad].dict_id, py: vi[trad].py, vi: vi[trad].vi, src: 'Từ bài học', tocfl_band: vi[trad].tocfl_band, pos: vi[trad].part_of_speech };
    else if (dictCN && (dictCN[word] || dictCN[trad])) {
      var d = dictCN[word] || dictCN[trad];
      out = { py: d.py, vi: d.vi, src: 'Từ điển' };
    } else if (dictHV) {
      var parts = [], ok = false;
      for (var i = 0; i < trad.length; i++) {
        var hv = dictHV[trad.charAt(i)];
        if (hv) { parts.push(hv); ok = true; } else parts.push('?');
      }
      if (ok) out = { py: '', vi: 'Âm Hán-Việt: ' + parts.join(' '), src: 'Âm Hán-Việt' };
    }
    if (out && !out.py) out.py = genPinyin(trad);
    if (dictCN && dictHV) resCache[trad] = out;
    return out;
  }

  var apiCache = {};
  function lookupAPI(word, cb) {
    var trad = toTrad(word);
    if (apiCache.hasOwnProperty(trad)) { cb(apiCache[trad]); return; }
    fetch('/api.php?action=lookup_hanzi&q=' + encodeURIComponent(trad))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var d = (j && (j.data || (j.success && j.data))) || (j && j.id ? j : null);
        if (Array.isArray(d)) {
          var match = d.find(function(it) {
            return (it.hanzi === word || it.hanzi === trad);
          }) || d[0] || null;
          d = match;
        }
        apiCache[trad] = d;
        cb(d);
      })
      .catch(function () { apiCache[trad] = null; cb(null); });
  }

  function render(word, py, vi, src, exObj, dictId, tocflBand, pos) {
    window.__hzTipCurrentWord = word;
    elWord.textContent = toDisplay(word);
    elPy.textContent = py || '';
    elVi.textContent = vi || '';
    elSrc.textContent = src || 'TỪ BÀI HỌC';

    if (tocflBand) {
      elBadge.textContent = 'TOCFL ' + tocflBand;
      elBadge.classList.remove('hidden');
    } else {
      elBadge.classList.add('hidden');
    }

    if (pos) {
      elPos.textContent = pos;
      elPos.classList.remove('hidden');
    } else {
      elPos.classList.add('hidden');
    }

    if (exObj && (exObj.hanzi || exObj.vi)) {
      elExHanzi.textContent = exObj.hanzi || '';
      elExVi.textContent = exObj.vi || '';
      window.__hzTipCurrentEx = exObj.hanzi || '';
      elExBox.classList.remove('hidden');
    } else {
      window.__hzTipCurrentEx = '';
      elExBox.classList.add('hidden');
    }

    if (typeof preloadAudioNow === 'function' && typeof ttsLocalPath === 'function') {
      var preloadList = [];
      if (word) preloadList.push(ttsLocalPath(word));
      if (exObj && exObj.hanzi) preloadList.push(ttsLocalPath(exObj.hanzi));
      if (preloadList.length) preloadAudioNow(preloadList);
    }

    window.__hzTipDictId = dictId || null;
    var hasTarget = Boolean(dictId || (word && HAN_RE.test(word)) || (window.__hzTipCurrentWord && HAN_RE.test(window.__hzTipCurrentWord)));
    if (elDetail) elDetail.classList.toggle('hidden', !hasTarget);
    if (elSave) {
      elSave.classList.toggle('hidden', !dictId);
      var icon = elSave.querySelector('i');
      if (icon) {
        icon.classList.remove('fa-solid'); icon.classList.add('fa-regular');
      }
      elSave.classList.remove('is-saved', 'text-amber-500');
      elSave.classList.add('text-slate-400');
    }
  }

  window.hzTipPlayAudio = function (ev) {
    if (ev) ev.stopPropagation();
    var w = window.__hzTipCurrentWord || (elWord ? elWord.textContent : '');
    if (w && typeof playTTS === 'function') {
      playTTS(encodeURIComponent(w), ev);
    }
  };

  window.hzTipPlayExAudio = function (ev) {
    if (ev) ev.stopPropagation();
    var ex = window.__hzTipCurrentEx || '';
    if (ex && typeof playTTS === 'function') {
      playTTS(encodeURIComponent(ex), ev);
    }
  };

  window.hzTipClose = function (ev) {
    if (ev) ev.stopPropagation();
    hide();
  };

  window.hzTipOpenDetail = function (ev) {
    if (ev) ev.stopPropagation();
    var dictId = window.__hzTipDictId;
    var currentWord = window.__hzTipCurrentWord || (elWord ? elWord.textContent.trim() : '');
    hide();
    if (typeof switchTab === 'function') {
      switchTab('dict-lookup');
    }
    setTimeout(function () {
      if (dictId && typeof dictLookupOpenDetail === 'function') {
        dictLookupOpenDetail(dictId);
      } else if (currentWord) {
        window.dispatchEvent(new CustomEvent('dict-lookup-open', { detail: { q: currentWord } }));
      }
    }, 50);
  };

  window.hzTipSaveToggle = function (ev) {
    if (ev) ev.stopPropagation();
    var dictId = window.__hzTipDictId;
    if (!dictId || typeof vnhOpenSaveModal !== 'function') return;
    var btn = document.getElementById('hz-tip-save');
    var icon = btn.querySelector('i');
    vnhOpenSaveModal(dictId, function () {
      if (icon) { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid'); }
      btn.classList.remove('text-slate-400'); btn.classList.add('text-amber-500', 'is-saved');
    });
  };

  var hlBoxes = [];
  function clearHighlight() {
    for (var i = 0; i < hlBoxes.length; i++) hlBoxes[i].style.display = 'none';
  }
  function highlight(node, start, len) {
    var range = document.createRange();
    range.setStart(node, start); range.setEnd(node, start + len);
    var rects = range.getClientRects();
    var i;
    for (i = 0; i < rects.length; i++) {
      var box = hlBoxes[i];
      if (!box) { box = document.createElement('div'); box.className = 'hz-hl-box'; document.body.appendChild(box); hlBoxes[i] = box; }
      var rc = rects[i];
      box.style.display = 'block';
      box.style.left = rc.left + 'px';
      box.style.top = rc.top + 'px';
      box.style.width = rc.width + 'px';
      box.style.height = rc.height + 'px';
    }
    for (; i < hlBoxes.length; i++) hlBoxes[i].style.display = 'none';
    return rects.length ? rects[0] : null;
  }

  function highlightElements(elements) {
    clearHighlight();
    if (!elements || !elements.length) return null;
    var allRects = [];
    var minLeft = Infinity, minTop = Infinity, maxRight = -Infinity, maxBottom = -Infinity;
    for (var i = 0; i < elements.length; i++) {
      var rc = elements[i].getBoundingClientRect();
      if (!rc || (!rc.width && !rc.height)) continue;
      allRects.push(rc);
      if (rc.left < minLeft) minLeft = rc.left;
      if (rc.top < minTop) minTop = rc.top;
      if (rc.right > maxRight) maxRight = rc.right;
      if (rc.bottom > maxBottom) maxBottom = rc.bottom;

      var box = hlBoxes[i];
      if (!box) { box = document.createElement('div'); box.className = 'hz-hl-box'; document.body.appendChild(box); hlBoxes[i] = box; }
      box.style.display = 'block';
      box.style.left = rc.left + 'px';
      box.style.top = rc.top + 'px';
      box.style.width = rc.width + 'px';
      box.style.height = rc.height + 'px';
    }
    for (var j = elements.length; j < hlBoxes.length; j++) {
      if (hlBoxes[j]) hlBoxes[j].style.display = 'none';
    }
    if (!allRects.length) return null;
    return {
      left: minLeft,
      top: minTop,
      right: maxRight,
      bottom: maxBottom,
      width: maxRight - minLeft,
      height: maxBottom - minTop
    };
  }

  function findHanziClusterAround(targetEl) {
    if (!targetEl) return null;
    var charEl = (targetEl.classList && targetEl.classList.contains('char-hanzi')) ? targetEl :
                 (targetEl.closest ? targetEl.closest('.char-hanzi') : null);
    if (!charEl && targetEl.closest) {
      var parentWord = targetEl.closest('.inline-flex, .prose-word');
      if (parentWord) charEl = parentWord.querySelector('.char-hanzi');
    }
    if (!charEl) return null;

    var container = (charEl.closest ? charEl.closest('.flex-wrap, .text-justify, .bubble-left, .bubble-right, .dialogue-row') : null) ||
                    (charEl.parentElement ? charEl.parentElement.parentElement : null);
    if (!container) return null;

    var allTokens = Array.from(container.querySelectorAll('.char-hanzi, .prose-punct'));
    var targetTokenIdx = allTokens.indexOf(charEl);
    if (targetTokenIdx === -1) return null;

    var startTokenIdx = targetTokenIdx;
    while (startTokenIdx > 0 && allTokens[startTokenIdx - 1].classList.contains('char-hanzi')) {
      startTokenIdx--;
    }
    var endTokenIdx = targetTokenIdx;
    while (endTokenIdx < allTokens.length - 1 && allTokens[endTokenIdx + 1].classList.contains('char-hanzi')) {
      endTokenIdx++;
    }

    var clusterSpans = allTokens.slice(startTokenIdx, endTokenIdx + 1);
    var clusterText = clusterSpans.map(function (s) { return (s.textContent || '').trim(); }).join('');
    var clickedOffset = targetTokenIdx - startTokenIdx;

    return {
      spans: clusterSpans,
      text: clusterText,
      offset: clickedOffset
    };
  }

  function positionTipAt(rect) {
    tip.classList.remove('hidden');
    tip.style.opacity = '0';
    tip.style.transform = 'translateY(4px)';
    var w = tip.offsetWidth || 320, h = tip.offsetHeight || 160;
    var vw = window.innerWidth, vh = window.innerHeight;
    var left = rect.left;
    var top = rect.bottom + 8;
    if (left + w + 8 > vw) left = vw - w - 8;
    if (left < 8) left = 8;
    if (top + h + 8 > vh) top = rect.top - h - 8;
    if (top < 8) top = 8;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
    requestAnimationFrame(function () {
      tip.style.opacity = '1';
      tip.style.transform = 'translateY(0)';
      tip.classList.add('hz-in');
    });
  }

  function hide() {
    tip.classList.add('hidden');
    tip.classList.remove('hz-in');
    tip.style.opacity = '0';
    clearHighlight();
    currentWord = '';
  }

  var currentWord = '', apiTimer = null;

  function selectAt(x, y, targetEl) {
    ensureDict();
    var word = null, rect = null;

    var el = targetEl || (document.elementFromPoint ? document.elementFromPoint(x, y) : null);
    if (el && el.closest) {
      // Nếu click vào một câu thoại nhưng không phải click trực tiếp vào chữ Hán/từ vựng:
      // Không mở popup tra từ, đóng popup cũ nếu có và trả về false để sự kiện click câu phát âm thoại.
      if (el.closest('.dialogue-row') && !el.closest('.char-hanzi, .inline-flex, .prose-word')) {
        hide();
        return false;
      }
    }
    if (el) {
      var cluster = findHanziClusterAround(el);
      if (cluster && cluster.text && cluster.offset >= 0 && cluster.offset < cluster.text.length) {
        var r = wordAt(cluster.text, cluster.offset);
        if (r && r.w) {
          word = r.w;
          var matchedSpans = cluster.spans.slice(r.start, r.start + r.w.length);
          rect = highlightElements(matchedSpans);
        }
      }
    }

    if (!word || !rect) {
      var info = wordUnderCursor(x, y);
      if (!info) { hide(); return false; }
      word = info.word;
      rect = highlight(info.node, info.start, word.length);
      if (!rect) { hide(); return false; }
    }
    currentWord = word;

    var inst = lookupInstant(word);
    if (inst) render(word, inst.py, inst.vi, inst.src, null, inst.dict_id || null, inst.tocfl_band, inst.pos);
    else render(word, genPinyin(toTrad(word)), 'Đang tra…', '', null, null, null, null);
    positionTipAt(rect);

    if (apiTimer) clearTimeout(apiTimer);
    var snap = word;
    apiTimer = setTimeout(function () {
      lookupAPI(snap, function (data) {
        if (currentWord !== snap || !data) return;
        var exObj = null;
        if (data.examples && data.examples.length) {
          var e = data.examples[0];
          var rawHz = e.examples_hanzi || e.example_zh || '';
          var cleanHz = rawHz.replace(/^\[[^\]]+\]\s*/, '');
          exObj = {
            hanzi: cleanHz || rawHz,
            vi: e.examples_translation || e.example_vi || ''
          };
        }
        var band = data.tocfl_band || (data.tocfl_level ? data.tocfl_level : null);
        var defn = data.definition || data.first_meaning_vi || data.meaning_vi || '';
        render(
          snap,
          data.pinyin || genPinyin(toTrad(snap)),
          defn,
          data.src || 'Từ bài học',
          exObj,
          data.dict_id || data.vocab_id || data.id,
          band,
          data.part_of_speech
        );
      });
    }, 120);
    return true;
  }

  var SEL_TAG = '\u0001SEL:';
  var transCache = {};
  function showTrans(text, vi, rect, meta) {
    if (currentWord !== SEL_TAG + text) return;
    var disp = text.length > 24 ? text.slice(0, 24) + '…' : text;
    var cleanText = text.replace(/[\s\r\n]+/g, '');
    var inst = (cleanText.length <= 6) ? lookupInstant(cleanText) : null;
    var finalVi = vi;
    var finalSrc = 'Đoạn đã chọn';
    var finalBand = (meta && meta.tocfl_band) ? meta.tocfl_band : (inst ? inst.tocfl_band : null);
    var finalPos = (meta && meta.part_of_speech) ? meta.part_of_speech : (inst ? inst.pos : null);
    var finalPy = (meta && meta.pinyin) ? meta.pinyin : ((inst && inst.py) ? inst.py : genPinyin(toTrad(cleanText)));

    if (vi) {
      finalVi = vi;
      if (meta && meta.source === 'dict_lesson') finalSrc = 'Từ bài học';
      else if (meta && meta.source === 'dict_cn_vi') finalSrc = 'Từ điển';
      else finalSrc = 'Bản dịch';
    } else if (inst && inst.vi) {
      finalVi = inst.vi;
      finalSrc = inst.src || 'Từ bài học';
    } else {
      finalVi = '(không dịch được)';
    }

    render(disp, finalPy, finalVi, finalSrc, null, null, finalBand, finalPos);
    if (rect) positionTipAt(rect);
  }

  function fallbackClientTranslate(text, rect) {
    if (typeof translateToVi === 'function') {
      translateToVi(text).then(function (v) {
        var vi = v || null;
        transCache[text] = vi ? { vi: vi } : null;
        showTrans(text, vi, rect, { source: 'client_fallback' });
      }).catch(function () {
        transCache[text] = null;
        showTrans(text, null, rect, null);
      });
    } else {
      transCache[text] = null;
      showTrans(text, null, rect, null);
    }
  }

  function translateSel(text, rect) {
    if (transCache.hasOwnProperty(text)) {
      var cached = transCache[text];
      if (cached && typeof cached === 'object') showTrans(text, cached.vi, rect, cached);
      else showTrans(text, cached, rect, null);
      return;
    }
    fetch('/api.php?action=translate_zh&q=' + encodeURIComponent(text))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var d = (j && j.success && j.data) ? j.data : null;
        var vi = d ? (d.vi || null) : null;
        if (vi) {
          transCache[text] = d;
          showTrans(text, vi, rect, d);
          return;
        }
        fallbackClientTranslate(text, rect);
      })
      .catch(function () {
        fallbackClientTranslate(text, rect);
      });
  }

  function handleSelection() {
    ensureDict();
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
    var text = sel.toString().trim();
    if (!text || !HAN_RE.test(text)) return false;
    var host = sel.anchorNode && (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode);
    if (host && host.closest && host.closest('input, textarea, [contenteditable="true"], #hz-tip')) return false;
    var rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) return false;
    clearHighlight();
    currentWord = SEL_TAG + text;
    var disp = text.length > 24 ? text.slice(0, 24) + '…' : text;
    var cleanText = text.replace(/[\s\r\n]+/g, '');
    var inst = (cleanText.length <= 6) ? lookupInstant(cleanText) : null;
    if (inst && inst.vi) {
      render(disp, inst.py, inst.vi, inst.src, null, null, inst.tocfl_band, inst.pos);
    } else {
      render(disp, genPinyin(toTrad(cleanText)), 'Đang dịch…', 'Đoạn đã chọn', null, null, null, null);
    }
    positionTipAt(rect);
    translateSel(text, rect);
    return true;
  }

  document.addEventListener('mouseup', function (e) {
    if (e.target && e.target.closest && e.target.closest('#hz-tip')) return;
    setTimeout(handleSelection, 10);
  });
  document.addEventListener('touchend', function (e) {
    if (e.target && e.target.closest && e.target.closest('#hz-tip')) return;
    setTimeout(handleSelection, 120);
  });

  var INTERACTIVE_CONTROLS = 'a, button, [role="button"], [role="tab"], input, select, textarea, label, summary, [onclick]';
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#hz-tip')) return;
    var inFcExample = t.closest('.fc-example-item, #fc-examples');
    if (!inFcExample && t.closest(INTERACTIVE_CONTROLS)) { hide(); return; }
    if (inFcExample && t.closest('button, a')) { hide(); return; }
    var sel = window.getSelection && window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim()) return;
    if (selectAt(e.clientX, e.clientY, t)) e.stopPropagation();
  }, true);

  document.addEventListener('scroll', hide, { passive: true, capture: true });
  window.addEventListener('blur', hide);
  window.addEventListener('resize', hide);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
})();

;

// HÀM QUAN TRỌNG ĐỂ RENDER VÍ DỤ TRONG VOCAB & FLASHCARD

        function parseExamplePattern(text) {

            if (!text) return { role: '', sentence: '' };

            const match = text.match(/^\[(.*?)\]\s*(.*)$/);

            if (match) {

                return { 

                    role: match[1],

                    sentence: match[2]

                };

            }

            return { role: '', sentence: text };

        }

        window.highlightVocabInExample = function highlightVocabInExample(sentence, targetHanzi, opts) {
            if (!sentence) return '';
            const src = String(sentence);
            const interactive = !!(opts && opts.interactiveChars);
            const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const renderSeg = (seg) => {
                if (!interactive) return escHtml(seg);
                let out = '';
                for (const ch of seg) {
                    if (/[\u4e00-\u9fff]/.test(ch)) {
                        out += `<span class="char-hanzi hover:text-primary transition-colors cursor-pointer select-text">${ch}</span>`;
                    } else {
                        out += `<span class="prose-punct select-text">${escHtml(ch)}</span>`;
                    }
                }
                return out;
            };
            const rawTokens = [];
            const pushTok = (t) => {
                if (!t) return;
                const s = String(t).trim();
                if (!s) return;
                if (typeof getChar === 'function') {
                    const conv = getChar(s);
                    if (conv) rawTokens.push(conv);
                }
                rawTokens.push(s);
            };
            if (opts && Array.isArray(opts.tokens) && opts.tokens.length) {
                opts.tokens.forEach(pushTok);
            } else if (targetHanzi) {
                String(targetHanzi).trim().split(/[\/／,，、|\s()（）【】\[\]….~～—\-]+/).forEach(part => {
                    const clean = part.trim();
                    if (clean && /[\u4e00-\u9fff]/.test(clean)) pushTok(clean);
                });
            }
            const tokens = Array.from(new Set(rawTokens.filter(t => /[\u4e00-\u9fff]/.test(t)))).sort((a, b) => b.length - a.length);
            if (!tokens.length) return renderSeg(src);
            const re = new RegExp('(' + tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g');
            let out = '', last = 0, m;
            while ((m = re.exec(src)) !== null) {
                if (m.index > last) out += renderSeg(src.slice(last, m.index));
                out += `<mark class="ex-kw-hl">${renderSeg(m[0])}</mark>`;
                last = m.index + m[0].length;
                if (m.index === re.lastIndex) re.lastIndex++;
            }
            if (last < src.length) out += renderSeg(src.slice(last));
            return out;
        };

        window.highlightPinyinInExample = function highlightPinyinInExample(exPinyin, targetPinyin) {
            if (!exPinyin) return '';
            const src = String(exPinyin);
            const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            if (!targetPinyin) return escHtml(src);
            const V = 'aeiouüvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
            const sylRe = new RegExp(`(?:ch|sh|zh|[bpmfdtnlgkhjqxrzcsyw])?[${V}]+(?:ng(?![${V}])|n(?![${V}]|g)|r(?![${V}]))?`, 'gi');
            const wordRe = new RegExp(`[a-zA-Z${V}]+`, 'g');
            const stripTone = (s) => s.toLowerCase().replace(/ü/g, 'v').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const splitSyls = (s) => {
                const out = [];
                sylRe.lastIndex = 0;
                let m, joined = '';
                while ((m = sylRe.exec(s)) !== null) {
                    out.push({ start: m.index, end: m.index + m[0].length, exact: m[0].toLowerCase().replace(/ü/g, 'v'), nt: stripTone(m[0]) });
                    joined += m[0];
                }
                return joined === s && out.length ? out : null;
            };
            const variants = [];
            String(targetPinyin).split(/[,/／|()（）\[\]….~～—]+/).forEach(part => {
                const clean = part.trim();
                if (!clean) return;
                const syls = [];
                let ok = true, wm;
                wordRe.lastIndex = 0;
                while ((wm = wordRe.exec(clean)) !== null) {
                    const parts = splitSyls(wm[0]);
                    if (!parts) { ok = false; break; }
                    syls.push(...parts);
                }
                if (ok && syls.length) {
                    variants.push({ exact: syls.map(x => x.exact), nt: syls.map(x => x.nt) });
                }
            });
            variants.sort((a, b) => b.exact.length - a.exact.length);
            if (!variants.length) return escHtml(src);

            const toks = [];
            wordRe.lastIndex = 0;
            let wm;
            while ((wm = wordRe.exec(src)) !== null) {
                const w = wm[0], w0 = wm.index;
                const subs = splitSyls(w);
                if (!subs) {
                    toks.push({ start: w0, end: w0 + w.length, exact: w.toLowerCase().replace(/ü/g, 'v'), nt: stripTone(w), ws: true, we: true });
                } else {
                    subs.forEach((s, idx) => {
                        toks.push({ start: w0 + s.start, end: w0 + s.end, exact: s.exact, nt: s.nt, ws: idx === 0, we: idx === subs.length - 1 });
                    });
                }
            }
            if (!toks.length) return escHtml(src);

            const findRanges = (key, requireWordBound) => {
                const ranges = [];
                const used = new Array(toks.length).fill(false);
                for (const v of variants) {
                    const arr = v[key], k = arr.length;
                    if (key === 'nt' && k < 2 && arr[0] !== 'yi' && arr[0] !== 'bu') continue;
                    for (let i = 0; i <= toks.length - k; i++) {
                        if (used.slice(i, i + k).some(Boolean)) continue;
                        if (requireWordBound && (!toks[i].ws || !toks[i + k - 1].we)) continue;
                        let eq = true;
                        for (let j = 0; j < k; j++) {
                            if (toks[i + j][key] !== arr[j]) { eq = false; break; }
                        }
                        if (eq) {
                            for (let j = 0; j < k; j++) used[i + j] = true;
                            ranges.push([toks[i].start, toks[i + k - 1].end]);
                            i += k - 1;
                        }
                    }
                }
                return ranges;
            };

            let ranges = findRanges('exact', true);
            if (!ranges.length) ranges = findRanges('exact', false);
            if (!ranges.length) ranges = findRanges('nt', true);
            if (!ranges.length) ranges = findRanges('nt', false);
            if (!ranges.length) return escHtml(src);

            ranges.sort((a, b) => a[0] - b[0]);
            let out = '', last = 0;
            for (const [s, e] of ranges) {
                if (s < last) continue;
                if (s > last) out += escHtml(src.slice(last, s));
                out += `<mark class="ex-kw-hl">${escHtml(src.slice(s, e))}</mark>`;
                last = e;
            }
            if (last < src.length) out += escHtml(src.slice(last));
            return out;
        };



        var currentUser = window.currentUser || { id: 1, full_name: "Người học", role: "user", vip: 1 };

        var vocabData = [];

        var filteredVocabData = [];

        var currentFlashcardIdx = 0;

        var currentWriteIdx = 0;

        var currentExamplePlayIdx = 0;

        var quizScore = 0;

        var currentQuizIdx = 0;

        var quizQuestions = [];

        var rawKaraokeData = window.rawKaraokeData || []; 
        window.rawKaraokeData = rawKaraokeData; 

        var currentKaraokeLines = []; 

        var karaokeAudio = new Audio();

        var isKaraokePlaying = false;

        var isKaraokeLooping = false;

        var currentKaraokeIdx = 0;

        var lastKaraokeActiveLineIdx = -1;

        var firstKaraokeValidStartTime = 0;

        var isCurrentTypeDialogue = true;

        const AUDIO_BASE_URL = "/";

        // Nguồn sự thật DUY NHẤT cho chế độ chữ Hán là localStorage — áp dụng NGAY lúc load script,
        // không chờ đăng nhập hay bất kỳ gọi API nào. Trước đây charMode chỉ được lưu vào tài khoản
        // (fetch update_profile, fire-and-forget) — khách chưa đăng nhập hoặc request lưu bị lỗi mạng
        // thì mất lựa chọn mỗi lần tải lại trang, y hệt phản ánh "nhiều sinh viên đổi không được sang
        // giản thể" (bấm đổi được nhưng load lại/chuyển trang là quay về phồn thể).
        let charMode = (localStorage.getItem('td_char_mode') === 'simplified') ? 'simplified' : 'traditional';

        // Chọn đúng font theo chế độ chữ (xem rule html[data-charmode="simplified"] ở <style> đầu
        // trang) — đặt càng sớm càng tốt để tránh flash font sai lúc mới tải trang.
        document.documentElement.setAttribute('data-charmode', charMode);

        /* ===== Quản lý chế độ Font chữ Hán (Chuẩn / Khải - DFKai-SB) ===== */
        function loadKaiWebFont() {
            if (navigator.onLine && !document.getElementById('kai-webfont-link')) {
                const link = document.createElement('link');
                link.id = 'kai-webfont-link';
                link.rel = 'stylesheet';
                link.href = 'https://fonts.googleapis.com/css2?family=LXGW+WenKai+TC:wght@400;700&display=swap';
                document.head.appendChild(link);
            }
        }

        function setChineseFontMode(mode) {
            const isKai = (mode === 'kai');
            const finalMode = isKai ? 'kai' : 'standard';
            const prevMode = document.documentElement.getAttribute('data-fontmode') === 'kai' ? 'kai' : 'standard';
            try {
                localStorage.setItem('hanzi_font_mode', finalMode);
            } catch (e) {}

            if (isKai) {
                document.documentElement.setAttribute('data-fontmode', 'kai');
                loadKaiWebFont();
            } else {
                document.documentElement.removeAttribute('data-fontmode');
            }
            syncChineseFontUI(finalMode);
            if (prevMode !== finalMode && typeof window.showToast === 'function') {
                window.showToast(
                    isKai ? 'Đã đổi sang Font Khải (楷體)' : 'Đã đổi sang Font Chuẩn',
                    { badge: isKai ? '楷' : '字' }
                );
            }
        }

        function syncChineseFontUI(mode) {
            const currentMode = mode || (document.documentElement.getAttribute('data-fontmode') === 'kai' ? 'kai' : 'standard');
            const group = document.getElementById('sidebar-font-mode-group');
            if (group) { group.setAttribute('data-active', currentMode); }
            const btnStd = document.getElementById('sidebar-font-btn-standard');
            const btnKai = document.getElementById('sidebar-font-btn-kai');
            if (btnStd && btnKai) {
                if (currentMode === 'kai') {
                    btnKai.classList.add('active');
                    btnStd.classList.remove('active');
                } else {
                    btnStd.classList.add('active');
                    btnKai.classList.remove('active');
                }
            }
        }

        // Đồng bộ trạng thái UI nút font từ data-fontmode / localStorage lúc khởi động
        try {
            if (localStorage.getItem('hanzi_font_mode') === 'kai') {
                document.documentElement.setAttribute('data-fontmode', 'kai');
                loadKaiWebFont();
            }
        } catch (e) {}
        syncChineseFontUI();

        let converterT2S = null;

        let converterS2T = null;

        // Áp dụng tuỳ chọn cá nhân (chữ đang học + kiểu font) khi user đăng nhập.
        // localStorage luôn là nguồn sự thật; chỉ lấy char_mode từ tài khoản để làm giá trị khởi tạo
        // lần đầu duy nhất khi máy này CHƯA từng lưu lựa chọn cục bộ (vd đăng nhập máy mới).
        function applyUserPreferencesToDocument(user) {
            if (localStorage.getItem('td_char_mode') === null && user && (user.char_mode === 'simplified' || user.char_mode === 'traditional')) {
                charMode = user.char_mode;
                localStorage.setItem('td_char_mode', charMode);
            }
            document.documentElement.setAttribute('data-charmode', charMode);
            syncCharModeButtons(charMode);
            syncGlobalCharModeBtn();
        }

        /* ===== Ô tra từ điển gọn trong header (mobile + desktop): bấm icon mới bung panel =====
           Trước đây các nút search trong header gọi hàm này nhưng hàm chưa từng được định nghĩa
           (dead reference) — search trong header không hoạt động. Bổ sung tại đây. */
        function openSearchBackdrop() {
            if (window._searchBackdropTimer) {
                clearTimeout(window._searchBackdropTimer);
                window._searchBackdropTimer = null;
            }
            const sb = document.getElementById('searchBackdrop');
            if (sb) sb.classList.add('is-open');
            const mc = document.getElementById('mainContent');
            if (mc) {
                mc.style.setProperty('overflow-y', 'hidden', 'important');
                mc.style.setProperty('touch-action', 'none', 'important');
            }
            document.body.classList.add('search-open');
        }

        function closeSearchBackdrop() {
            if (window._searchBackdropTimer) clearTimeout(window._searchBackdropTimer);
            const sb = document.getElementById('searchBackdrop');
            if (sb) sb.classList.remove('is-open');
            const mc = document.getElementById('mainContent');
            if (mc) {
                mc.style.removeProperty('overflow-y');
                mc.style.removeProperty('touch-action');
            }
            document.body.classList.remove('search-open');
            const dashSec = document.getElementById('dash-section-search');
            if (dashSec) dashSec.classList.remove('search-active');
            const gmhWrap = document.getElementById('gmh-search-wrap');
            if (gmhWrap) gmhWrap.classList.remove('search-active');

            const releaseHeader = () => {
                if (sb && sb.classList.contains('is-open')) return;
                const appHeader = document.getElementById('main-app-header');
                if (appHeader) {
                    appHeader.style.zIndex = '';
                    appHeader.classList.remove('header-search-active');
                }
            };
            if (sb) {
                window._searchBackdropTimer = setTimeout(() => {
                    window._searchBackdropTimer = null;
                    releaseHeader();
                }, 220);
            } else {
                releaseHeader();
            }
        }

        function hideHeaderDictPanel(panel) {
            if (!panel || panel.classList.contains('hidden') || panel.classList.contains('is-closing')) return;
            if (panel._closeTimer) clearTimeout(panel._closeTimer);
            panel.classList.add('is-closing');
            const finishClose = () => {
                if (panel._closeTimer) {
                    clearTimeout(panel._closeTimer);
                    panel._closeTimer = null;
                }
                if (panel.classList.contains('is-closing')) {
                    panel.classList.add('hidden');
                    panel.classList.remove('is-closing');
                    const dd = panel.querySelector('[id$="-dropdown"]');
                    if (dd) dd.classList.add('hidden');
                }
            };
            const onAnimEnd = (e) => {
                if (e.target !== panel) return;
                panel.removeEventListener('animationend', onAnimEnd);
                finishClose();
            };
            panel.addEventListener('animationend', onAnimEnd);
            panel._closeTimer = setTimeout(() => {
                panel.removeEventListener('animationend', onAnimEnd);
                finishClose();
            }, 200);
        }

        function closeAllSearch() {
            // 1. Đóng header panels mượt mà
            document.querySelectorAll('.header-dict-panel').forEach(p => hideHeaderDictPanel(p));

            // 2. Đóng dashboard search
            const dashInp = document.getElementById('dash-dict-search');
            if (dashInp) dashInp.blur();
            if (typeof dashDictSearchClose === 'function') dashDictSearchClose('dash-dict-dropdown');

            // 3. Đóng grammar search
            const gmhInp = document.getElementById('gmh-search-input');
            if (gmhInp) gmhInp.blur();
            if (typeof gmhSearchClose === 'function') gmhSearchClose();

            // 4. Đóng backdrop làm mờ & gỡ khóa cuộn (header-search-active giữ tới khi backdrop fade-out xong)
            closeSearchBackdrop();
        }

        function toggleHeaderDictSearch(panelId, inputId) {
            const panel = document.getElementById(panelId);
            if (!panel) return;
            const willOpen = panel.classList.contains('hidden') || panel.classList.contains('is-closing');
            // Đóng mọi panel search khác đang mở trong header (mobile/desktop) trước khi mở panel này
            document.querySelectorAll('.header-dict-panel').forEach(p => { if (p.id !== panelId) hideHeaderDictPanel(p); });

            const appHeader = document.getElementById('main-app-header');
            if (willOpen) {
                if (typeof window.closeAllHeaderSelects === 'function') window.closeAllHeaderSelects();
                if (panel._closeTimer) {
                    clearTimeout(panel._closeTimer);
                    panel._closeTimer = null;
                }
                panel.classList.remove('is-closing');
                panel.classList.remove('hidden');
                if (appHeader) {
                    appHeader.style.zIndex = '150';
                    appHeader.classList.add('header-search-active');
                }
                openSearchBackdrop();
                const input = document.getElementById(inputId);
                if (input) requestAnimationFrame(() => {
                    input.focus({ preventScroll: true });
                    const clr = panel.querySelector('[id$="-clear"]');
                    if (clr) clr.classList.toggle('hidden', !input.value.trim());
                });
            } else {
                hideHeaderDictPanel(panel);
                closeSearchBackdrop();
            }
        }

        document.addEventListener('click', (e) => {
            if (!document.body.classList.contains('search-open')) return;
            let anyHeaderOpen = false;
            document.querySelectorAll('.header-dict-panel').forEach(panel => {
                if (panel.classList.contains('hidden')) return;
                if (e.target.closest('.header-dict-panel') || e.target.closest('[id^="header-dict-search-wrap"]')) {
                    anyHeaderOpen = true;
                    return;
                }
                hideHeaderDictPanel(panel);
            });

            // Kiểm tra click ra ngoài dashboard search
            const dashSec = document.getElementById('dash-section-search');
            let isDashSearch = false;
            if (dashSec && dashSec.contains(e.target)) {
                isDashSearch = true;
            } else if (dashSec && dashSec.classList.contains('search-active')) {
                dashSec.classList.remove('search-active');
                if (typeof dashDictSearchClose === 'function') dashDictSearchClose('dash-dict-dropdown');
            }

            // Kiểm tra click ra ngoài grammar hub search
            const gmhWrap = document.getElementById('gmh-search-wrap');
            let isGmhSearch = false;
            if (gmhWrap && gmhWrap.contains(e.target)) {
                isGmhSearch = true;
            } else if (gmhWrap && gmhWrap.classList.contains('search-active')) {
                gmhWrap.classList.remove('search-active');
                if (typeof gmhSearchClose === 'function') gmhSearchClose();
            }

            if (!anyHeaderOpen && !isDashSearch && !isGmhSearch) {
                closeSearchBackdrop();
            }
        });

        /* ===== Đổi chữ Hán đang học (Phồn thể / Giản thể) — đồng bộ cả 2 dropdown mobile & desktop ===== */
        function syncCharModeButtons(mode) {
            ['mobile', 'desktop'].forEach(prefix => {
                const trad = document.getElementById(prefix + '-charmode-traditional');
                const simp = document.getElementById(prefix + '-charmode-simplified');
                if (!trad || !simp) return;
                trad.classList.toggle('font-opt-active', mode !== 'simplified');
                simp.classList.toggle('font-opt-active', mode === 'simplified');
            });
        }
        function notifyCharModeChange(mode) {
            if (typeof window.showToast !== 'function') return;
            const isSimp = mode === 'simplified';
            window.showToast(
                isSimp ? 'Đã chuyển sang Giản thể' : 'Đã chuyển sang Phồn thể',
                { badge: isSimp ? '简' : '繁' }
            );
        }
        function setCharMode(mode) {
            const changed = charMode !== mode;
            if (mode === 'simplified' && typeof OpenCC === 'undefined' && typeof window.loadOpenCCScript === 'function') {
                charMode = 'simplified';
                syncCharModeButtons(mode);
                syncGlobalCharModeBtn();
                localStorage.setItem('td_char_mode', mode);
                if (changed) notifyCharModeChange(mode);
                window.loadOpenCCScript(() => {
                    ensureOpenCC();
                    if (window.__charCache) window.__charCache.clear();
                    if (charMode === 'simplified') {
                        charMode = 'traditional';
                        toggleCharMode('simplified');
                        syncGlobalCharModeBtn();
                    }
                });
                return;
            }
            toggleCharMode(mode);
            syncCharModeButtons(mode);
            syncGlobalCharModeBtn();
            if (changed) notifyCharModeChange(mode);
            // localStorage là nguồn sự thật, lưu trước tiên nên áp dụng ngay cả khi chưa đăng nhập.
            localStorage.setItem('td_char_mode', mode);
            // Lưu thêm vào tài khoản (fire-and-forget, không bắt buộc) để đồng bộ máy khác khi đăng nhập.
            if (currentUser) {
                currentUser.char_mode = mode;
                localStorage.setItem('td_user', JSON.stringify(currentUser));
                fetch('/api.php?action=update_profile', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        full_name: currentUser.full_name || '',
                        username: currentUser.username || '',
                        phone: currentUser.phone || '',
                        char_mode: mode
                    })
                }).catch(() => {});
            }
        }

        // Nút bật/tắt Phồn thể ⇄ Giản thể DUY NHẤT ở header (cạnh trái avatar) — thay cho việc phải
        // mở menu tài khoản rồi chọn 1 trong 2 nút như trước. 1 bấm = đổi toàn site ngay lập tức.
        function toggleGlobalCharMode() {
            setCharMode(charMode === 'simplified' ? 'traditional' : 'simplified');
        }
        function syncGlobalCharModeBtn() {
            const isSimp = charMode === 'simplified';
            document.querySelectorAll('.global-charmode-btn').forEach(btn => {
                btn.classList.toggle('is-simplified', isSimp);
                btn.setAttribute('aria-pressed', isSimp ? 'true' : 'false');
                btn.title = isSimp ? 'Đang dùng Giản thể — bấm để đổi sang Phồn thể' : 'Đang dùng Phồn thể — bấm để đổi sang Giản thể';
            });
            ['select-book', 'select-lesson'].forEach(selId => {
                const sel = document.getElementById(selId);
                if (!sel) return;
                Array.from(sel.options).forEach(opt => {
                    if (!opt.dataset.origText) opt.dataset.origText = opt.textContent;
                    opt.textContent = typeof getChar === 'function' ? getChar(opt.dataset.origText) : opt.dataset.origText;
                });
            });
        }

        const globalAudioPlayer = new Audio();



        let isExamRunning = false;

        let isReviewMode = false;

        let currentReviewTitle = "";

        let currentExamId = 0;

        let currentExamData = null;

        let examTimerInterval = null;

        let currentSkillQs = [];

        let userScore = { listening: 0, reading: 0 };

        let audioIsPlaying = false;

        let nextQuestionTimeout = null;

        let timeLeft = 3600;

        let currentSkill = 'Listening'; 

        let currentTestIdx = 0; 

        let lastGroupId = null; 

        let listeningQuestions = [];

        let readingQuestions = [];

        let userAnswers = {};

        

        let completionMode = ''; 

        let isSrsMode = false;

        let activityChartInstance = null;

        let forecastChartInstance = null;



        function showCompletionModal(mode, total, score = null) {

            if (isSrsMode) {

                switchTab('srs');

                loadSrsDashboard(); 

                return;

            }

            completionMode = mode;

            const compModal = document.getElementById('lesson-completion-modal');
            if (compModal) {
                if (typeof window.uiCancelCloseModal === 'function') window.uiCancelCloseModal(compModal);
                compModal.classList.remove('hidden');
            }

            let msg = `Bạn đã hoàn thành xuất sắc <strong>${total}</strong> từ vựng của bài học này!`;

            if (mode === 'quiz') {

                msg += `<br>Điểm số của bạn: <strong class="text-td-green text-lg">${score}/${total}</strong>`;

            }

            document.getElementById('completion-message').innerHTML = msg;

        }



        function closeCompletionModal() {

            const modal = document.getElementById('lesson-completion-modal');
            if (typeof window.uiCloseModal === 'function') window.uiCloseModal(modal);
            else if (modal) modal.classList.add('hidden');

        }



        function restartCurrentMode() {

            closeCompletionModal();

            if (completionMode === 'listening' && typeof initWriting === 'function') initWriting();

            else if (completionMode === 'quiz' && typeof initQuiz === 'function') initQuiz(true);

        }



        function goToNextLesson() {

            closeCompletionModal();

            const lessonSelect = document.getElementById('select-lesson');

            const currentIdx = lessonSelect.selectedIndex;

            if (currentIdx > 0 && currentIdx < lessonSelect.options.length - 1) {

                lessonSelect.selectedIndex = currentIdx + 1;

                loadVocabulariesAndContent(lessonSelect.value); 

            } else alert("Bạn đã hoàn thành bài học cuối cùng trong giáo trình này!");

        }



        // --- ĐĂNG KÝ LẮNG NGHE SỰ KIỆN NÚT QUAY LẠI (BACK/FORWARD) CỦA TRÌNH DUYỆT ---

        window.addEventListener('popstate', (event) => {

            if (event.state && event.state.tab) {

                switchTab(event.state.tab, false);

                if (event.state.tab === 'dict-lookup' && event.state.dict_id && typeof dictLookupOpenDetail === 'function') {

                    dictLookupOpenDetail(event.state.dict_id, false);

                }

            } else {

                const isGh = window.location.hostname.includes('github.io');
                let path = 'dashboard';
                const curHash = window.location.hash || '';
                const gmMatch = /^#grammar-(\d+)/.exec(curHash);
                if (gmMatch) {
                    path = 'grammar-hub';
                } else if (isGh) {
                    const hash = curHash.replace(/^#/, '');
                    path = hash || 'dashboard';
                } else {
                    path = window.location.pathname.replace(/^\/|\/$/g, '') || 'dashboard';
                }

                const validViews = ['dashboard', 'srs', 'vocab', 'flashcard', 'listening', 'quiz', 'karaoke', 'writing', 'tocfl', 'calculator', 'bo-thu', 'dict-lookup', 'luong-tu', 'shadowing', 'dictation', 'vocab-notebook-hub', 'grammar-hub'];

                if (validViews.includes(path)) {

                    switchTab(path, false);

                    if (gmMatch) {
                        const gid = parseInt(gmMatch[1], 10);
                        if (typeof gmhOpenDetail === 'function') {
                            gmhOpenDetail(gid);
                        } else if (typeof window.gmhOpenDetail === 'function') {
                            window.gmhOpenDetail(gid);
                        }
                    }

                }

            }

        });



        window.loadOpenCCScript = function(cb) {
            if (typeof OpenCC !== 'undefined') {
                if (typeof cb === 'function') cb();
                return;
            }
            window.__openccCallbacks = window.__openccCallbacks || [];
            if (typeof cb === 'function') window.__openccCallbacks.push(cb);
            if (window.__openccLoading) return;
            window.__openccLoading = true;
            var sc = document.createElement('script');
            sc.src = 'static/js/opencc-full.js?v=3.1.41';
            sc.onload = function() {
                window.__openccLoading = false;
                var q = window.__openccCallbacks.splice(0);
                q.forEach(function(fn) { try { fn(); } catch(e) {} });
            };
            sc.onerror = function() {
                window.__openccLoading = false;
                if (window.__openccCallbacks) window.__openccCallbacks.length = 0;
                if (typeof charMode !== 'undefined' && charMode === 'simplified') {
                    charMode = 'traditional';
                    try { localStorage.setItem('charMode', 'traditional'); } catch(e) {}
                    document.documentElement.setAttribute('data-charmode', 'traditional');
                    if (typeof syncCharModeButtons === 'function') syncCharModeButtons('traditional');
                }
            };
            document.head.appendChild(sc);
        };

        function ensureOpenCC() {
            if ((!converterT2S || !converterS2T) && typeof OpenCC !== 'undefined') {
                try {
                    if (!converterT2S) converterT2S = OpenCC.Converter({ from: 'tw', to: 'cn' });
                    if (!converterS2T) converterS2T = OpenCC.Converter({ from: 'cn', to: 'tw' });
                } catch(e) { console.warn('OpenCC init error:', e); }
            }
        }

        document.addEventListener('DOMContentLoaded', () => {

            if (charMode === 'simplified') {
                window.loadOpenCCScript(() => {
                    ensureOpenCC();
                    if (window.__charCache) window.__charCache.clear();
                    charMode = 'traditional';
                    toggleCharMode('simplified');
                });
            }

            checkLoginStatus(); 



            document.addEventListener('click', (e) => {
                const kSettings = document.getElementById('karaokeSettings');
                if (kSettings && !kSettings.classList.contains('hidden')) {
                    const isToggleButton = e.target.closest('button') && (e.target.closest('button').getAttribute('onclick') || '').includes('karaokeSettings');
                    if (!kSettings.contains(e.target) && !isToggleButton) {
                        kSettings.classList.add('hidden');
                    }
                }
            });

            document.addEventListener('keydown', handleKeyboardShortcuts);

            if(typeof setupKaraokeEvents === 'function') setupKaraokeEvents();

        });



        function handleKeyboardShortcuts(e) {
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable) return;
            const modalOpen = document.querySelector('#modal-container:not(.hidden), #notebook-group-modal:not(.hidden)');
            if (modalOpen) return;

            const key = e.key;

            // 1. TRONG THI THỬ TOCFL (khi exam đang chạy)
            if (typeof isExamRunning !== 'undefined' && isExamRunning) {
                const optMap = { '1': 0, '2': 1, '3': 2, '4': 3, 'a': 0, 'b': 1, 'c': 2, 'd': 3, 'A': 0, 'B': 1, 'C': 2, 'D': 3 };
                if (key in optMap) {
                    e.preventDefault();
                    const idx = optMap[key];
                    const optBtns = document.querySelectorAll('#exam-mode [onclick^="selectExamOption"]');
                    if (optBtns && optBtns[idx]) optBtns[idx].click();
                    return;
                }
                if (key === 'Enter' || key === 'ArrowRight') {
                    e.preventDefault();
                    const btnNext = document.getElementById('exam-btn-next');
                    if (btnNext && !btnNext.classList.contains('pointer-events-none')) btnNext.click();
                    return;
                }
                if (key === 'ArrowLeft') {
                    e.preventDefault();
                    const btnPrev = document.getElementById('exam-btn-prev');
                    if (btnPrev && !btnPrev.classList.contains('pointer-events-none')) btnPrev.click();
                    return;
                }
                return;
            }

            // 2. TRONG TRẮC NGHIỆM (view-quiz đang hiện)
            const quizView = document.getElementById('view-quiz');
            if (quizView && !quizView.classList.contains('hidden')) {
                const optMap = { '1': 0, '2': 1, '3': 2, '4': 3, 'a': 0, 'b': 1, 'c': 2, 'd': 3, 'A': 0, 'B': 1, 'C': 2, 'D': 3 };
                if (key in optMap) {
                    e.preventDefault();
                    const idx = optMap[key];
                    const qOpts = document.querySelectorAll('#quiz-options button');
                    if (qOpts && qOpts[idx]) qOpts[idx].click();
                    return;
                }
                if (key === 'Enter' || key === ' ') {
                    e.preventDefault();
                    const nextBtn = document.getElementById('quiz-next-btn');
                    if (nextBtn && !nextBtn.classList.contains('hidden')) {
                        if (typeof nextQuiz === 'function') nextQuiz();
                        else nextBtn.click();
                    } else {
                        const ttsBtn = document.querySelector('#quiz-container button[onclick*="playTTS"]');
                        if (ttsBtn) {
                            ttsBtn.click();
                            ttsBtn.classList.add('scale-95', 'bg-primary', 'text-white', 'border-primary');
                            setTimeout(() => {
                                ttsBtn.classList.remove('scale-95', 'bg-primary', 'text-white', 'border-primary');
                            }, 200);
                        }
                    }
                    return;
                }
                if (key.toLowerCase() === 'r' || key.toLowerCase() === 'p') {
                    e.preventDefault();
                    const ttsBtn = document.querySelector('#quiz-container button[onclick*="playTTS"]');
                    if (ttsBtn) {
                        ttsBtn.click();
                        ttsBtn.classList.add('scale-95', 'bg-primary', 'text-white', 'border-primary');
                        setTimeout(() => {
                            ttsBtn.classList.remove('scale-95', 'bg-primary', 'text-white', 'border-primary');
                        }, 200);
                    }
                    return;
                }
                return;
            }

            // 3. TRONG FLASHCARD (view-flashcard đang hiện)
            const flashcardView = document.getElementById('view-flashcard');
            if (flashcardView && !flashcardView.classList.contains('hidden')) {
                switch(key) {
                    case 'ArrowLeft': case 'a': case 'A':
                        e.preventDefault();
                        if (typeof navFlashcard === 'function') navFlashcard(-1);
                        break;
                    case 'ArrowRight': case 'd': case 'D':
                        e.preventDefault();
                        if (typeof navFlashcard === 'function') navFlashcard(1);
                        break;
                    case ' ': case 'Spacebar':
                        e.preventDefault();
                        if (typeof flipFlashcard === 'function') flipFlashcard();
                        break;
                    case 'Enter':
                        e.preventDefault();
                        if (typeof handleFlashcardEnterAudio === 'function') handleFlashcardEnterAudio();
                        break;
                    case 'r': case 'R': case 'p': case 'P':
                        e.preventDefault();
                        const fcAudio = document.getElementById('fc-audio-btn');
                        if (fcAudio) fcAudio.click();
                        break;
                    case '1': case '2': case '3': case '4':
                        e.preventDefault();
                        triggerSrsKey(parseInt(key, 10));
                        break;
                }
                return;
            }

            // 4. TRONG MODAL ÔN TẬP SRS (srs-review-modal đang hiện)
            const srsReview = document.getElementById('srs-review-modal');
            if (srsReview && !srsReview.classList.contains('hidden')) {
                if (['1', '2', '3', '4'].includes(key)) {
                    e.preventDefault();
                    triggerSrsKey(parseInt(key, 10));
                    return;
                }
                if (key === ' ' || key === 'Spacebar') {
                    e.preventDefault();
                    const flip = srsReview.querySelector('.srs-flip-btn');
                    if (flip) flip.click();
                    return;
                }
            }
        }

        // 1=Quên 2=Khó 3=Nhớ 4=Dễ — chỉ tác dụng khi bảng đánh giá SRS đang hiện
        function triggerSrsKey(rating) {
            const ctrl = document.getElementById('srs-rating-controls');
            if (!ctrl || ctrl.classList.contains('hidden')) return;
            if (typeof submitSrsRating === 'function') submitSrsRating(rating, null);
        }



        function checkLoginStatus() {
            let userJson = localStorage.getItem('td_user');
            if (!userJson) {
                userJson = JSON.stringify({
                    id: 1,
                    full_name: "Người học",
                    email: "",
                    vip: 1,
                    role: "user",
                    avatar: "static/img/hanzi_icon.png"
                });
                try { localStorage.setItem('td_user', userJson); } catch (e) {}
            }
            try { currentUser = JSON.parse(userJson); } catch (e) { currentUser = { id: 1, full_name: "Người học", role: "user", vip: 1 }; localStorage.removeItem('td_user'); }
            applyUserPreferencesToDocument(currentUser);
            if (typeof renderHistory === 'function') renderHistory();
            loadSrsDashboard();
            initLessonResume();



            // --- ĐỊNH TUYẾN THÔNG MINH KHI KHỞI TẠO TẢI TRANG (DEEP LINKING XỬ LÝ F5) ---

            const isGh = window.location.hostname.includes('github.io');
            const initialHash = window.location.hash || '';
            const grammarHashMatch = /^#grammar-(\d+)/.exec(initialHash);
            const aliasMap = {
                'grammar': 'grammar-hub',
                'radicals': 'bo-thu',
                'measure_words': 'luong-tu',
                'notebook': 'vocab-notebook-hub'
            };
            const validViews = ['dashboard', 'srs', 'vocab', 'flashcard', 'listening', 'quiz', 'karaoke', 'writing', 'tocfl', 'calculator', 'bo-thu', 'dict-lookup', 'luong-tu', 'shadowing', 'dictation', 'vocab-notebook-hub', 'grammar-hub'];

            let currentPath = 'dashboard';
            if (grammarHashMatch) {
                currentPath = 'grammar-hub';
            } else if (isGh) {
                const hash = initialHash.replace(/^#/, '');
                currentPath = aliasMap[hash] || hash || 'dashboard';
            } else {
                currentPath = window.__earlyActiveTab || window.location.pathname.replace(/^\/|\/$/g, '') || 'dashboard';
                if (currentPath === 'dashboard' && initialHash) {
                    const cleanHash = initialHash.replace(/^#/, '');
                    if (validViews.includes(cleanHash)) currentPath = cleanHash;
                    else if (aliasMap[cleanHash]) currentPath = aliasMap[cleanHash];
                }
            }

            if (validViews.includes(currentPath)) {

                const searchParams = new URLSearchParams(window.location.search);
                const dictIdParam = (currentPath === 'dict-lookup') ? searchParams.get('dict_id') : null;
                const stateObj = { tab: currentPath };
                if (dictIdParam) stateObj.dict_id = dictIdParam;

                // Bảo lưu hash (đặc biệt là deep-link ngữ pháp #grammar-123) khi replaceState
                const preservedHash = initialHash || '';
                const targetUrl = isGh
                    ? (currentPath === 'dashboard' ? ('./' + preservedHash) : ('#' + (grammarHashMatch ? '' : currentPath) + preservedHash))
                    : (currentPath === 'dashboard' ? ('/' + preservedHash) : ('/' + currentPath + (window.location.search || '') + preservedHash));
                window.history.replaceState(stateObj, "", targetUrl);

                // Loại bỏ delay 300ms gây giật khựng giao diện; isInitial=true tránh fade-in giật nháy khi tải trang
                switchTab(currentPath, false, true);

                if (currentPath === 'dict-lookup' && dictIdParam && typeof dictLookupOpenDetail === 'function') {
                    dictLookupOpenDetail(dictIdParam, false);
                }

                if (grammarHashMatch) {
                    const gid = parseInt(grammarHashMatch[1], 10);
                    if (typeof gmhOpenDetail === 'function') {
                        gmhOpenDetail(gid);
                    } else if (typeof window.gmhOpenDetail === 'function') {
                        window.gmhOpenDetail(gid);
                    }
                }

            } else {

                const targetUrl = isGh ? './' : '/';
                window.history.replaceState({ tab: 'dashboard' }, "", targetUrl);
                switchTab('dashboard', false, true);

            }

        }

        // Chuyển sang trang đăng nhập độc lập (/login) thay vì hiện modal cũ.
        // targetPath: dùng khi trang đích chưa kịp pushState (vd: bị chặn bởi guest-lock-popup
        // trước khi URL đổi) — không thì mặc định lấy URL hiện tại.
        function logout() {
            // Gọi server để xóa token ghi nhớ + cookie, nếu không sẽ bị đăng nhập lại tự động.
            fetch('/api.php?action=logout').catch(() => {}).finally(() => {
                localStorage.removeItem('td_user');
                location.reload();
            });
        }



        // Hệ Level theo đường cong EXP phi tuyến: cần 100 × level^1.5 EXP để lên cấp kế
        // (mirror của backend db.php::td_compute_level — phải sửa đồng bộ 2 nơi)
        function getRank(points) {
            points = Math.max(0, points || 0);
            let level = 1, cum = 0;
            const need = l => Math.round(100 * Math.pow(l, 1.5));
            while (level < 200 && points >= cum + need(level)) { cum += need(level); level++; }
            // 20 danh hiệu trải đều Lv1-200 (mirror backend db.php::td_level_title — sửa đồng bộ 2 nơi)
            const bands = [
                [180, 'Bất Hủ',      '#B45309'], [150, 'Chí Tôn',    '#DC2626'],
                [120, 'Thần Thoại',  '#9333EA'], [100, 'Huyền Thoại','#DB2777'],
                [80,  'Truyền Kỳ',   '#C026D3'], [70,  'Thái Đẩu',   '#2563EB'],
                [60,  'Truyền Nhân', '#7C3AED'], [50,  'Tông Sư',    '#E11D48'],
                [40,  'Đại Sư',      '#F59E0B'], [35,  'Danh Sư',    '#10B981'],
                [30,  'Chuyên Gia',  '#14B8A6'], [25,  'Cao Thủ',    '#EF4444'],
                [21,  'Kiện Tướng',  '#0EA5E9'], [17,  'Học Bá',     '#F97316'],
                [14,  'Tinh Thông',  '#D97706'], [11,  'Tinh Tấn',   '#6366F1'],
                [7,   'Cần Mẫn',     '#8B5CF6'], [4,   'Chăm Học',   '#3B82F6'],
                [2,   'Nhập Môn',    '#22C55E'], [1,   'Tân Sinh',   '#94A3B8']
            ];
            const band = bands.find(b => level >= b[0]) || bands[bands.length - 1];
            return {
                level, title: band[1], color: band[2],
                expInLevel: points - cum, expNeed: need(level),
                progressPct: Math.min(100, Math.round((points - cum) / need(level) * 100))
            };
        }

        async function loadSrsDashboard() {

            if (!currentUser) currentUser = { id: 1, full_name: "Người học", role: "user", vip: 1 };

            // Mỗi lần vào lại Trạm ôn ký ức (kể cả sau khi ôn xong 1 phiên "Bài đang học"),
            // luôn hiện lại đúng nghĩa "trung tâm" = số TOÀN BỘ, tránh lệch giữa nút đang bấm
            // (còn ở trạng thái "Bài đang học" từ phiên trước) và số hero đang hiện (toàn bộ).
            if (typeof srsHeroScope !== 'undefined' && srsHeroScope !== 'all' && typeof setSrsHeroScopeVisual === 'function') setSrsHeroScopeVisual('all');

            try {

                const res = await fetch(`/api.php?action=get_srs_stats&user_id=${currentUser.id}`);

                const json = await res.json();

                

                if (json.success && json.data) {

                    const d = json.data;
                    window.__srsDueTodayCount = d.due_today;
                    document.getElementById('srs-hero-title').innerHTML = `<span class="text-accent">${d.due_today}</span> từ cần ôn tập`;

                    document.getElementById('srs-stat-new').innerText = d.new_words;

                    document.getElementById('srs-stat-learn').innerText = d.learning;

                    document.getElementById('srs-stat-master').innerText = d.mastered;

                    document.getElementById('srs-stat-total').innerText = d.total;

                    // Gamification: streak + điểm (null-safe nếu element chưa tồn tại)
                    const elStreak = document.getElementById('srs-streak');
                    if (elStreak) elStreak.innerText = (d.current_streak || 0);
                    const elPoints = document.getElementById('srs-points');
                    if (elPoints) elPoints.innerText = (d.points || 0).toLocaleString('vi-VN');
                    const elBest = document.getElementById('srs-streak-best');
                    if (elBest) elBest.innerText = (d.longest_streak || 0);



                    renderActivityChart(d.history);

                    renderForecastChart(d.forecast);

                    renderLeechCards(d.leech_cards);
                    if (typeof prefetchSrsDueVocab === 'function') setTimeout(prefetchSrsDueVocab, 100);

                }

            } catch (e) { console.error("Lỗi vẽ biểu đồ", e); }

        }



        function renderActivityChart(historyData) {

            const ctx = document.getElementById('activityChart');

            if (!ctx || !historyData) return;

            if (activityChartInstance) activityChartInstance.destroy();



            const labels = Object.keys(historyData).map(d => {

                const date = new Date(d);

                return `${date.getDate()}/${date.getMonth()+1}`;

            });

            const data = Object.values(historyData);



            activityChartInstance = new Chart(ctx, {

                type: 'line',

                data: {

                    labels: labels,

                    datasets: [{

                        label: 'Số từ đã ôn',

                        data: data,

                        borderColor: '#10b981',

                        backgroundColor: 'rgba(16, 185, 129, 0.1)',

                        fill: true,

                        borderWidth: 3,

                        tension: 0.4,

                        pointRadius: 4,

                        pointBackgroundColor: '#10b981'

                    }]

                },

                options: {

                    responsive: true, maintainAspectRatio: false,

                    plugins: { legend: { display: false } },

                    scales: { y: { beginAtZero: true, ticks: { stepSize: 5 } } }

                }

            });

        }



        function renderForecastChart(forecastData) {

            const ctx = document.getElementById('forecastChart');

            if (!ctx || !forecastData) return;

            if (forecastChartInstance) forecastChartInstance.destroy();



            const labels = Object.keys(forecastData).map(d => {

                const date = new Date(d);

                return `${date.getDate()}/${date.getMonth()+1}`;

            });

            const data = Object.values(forecastData);



            forecastChartInstance = new Chart(ctx, {

                type: 'bar',

                data: {

                    labels: labels,

                    datasets: [{

                        label: 'Số từ cần ôn',

                        data: data,

                        backgroundColor: document.documentElement.getAttribute('data-theme') === 'dark' ? '#818cf8' : '#339bcc',

                        borderRadius: 6

                    }]

                },

                options: {

                    responsive: true, maintainAspectRatio: false,

                    plugins: { legend: { display: false } },

                    scales: { y: { beginAtZero: true, ticks: { stepSize: 5 } } }

                }

            });

        }



        function renderLeechCards(leechCards) {

            const container = document.getElementById('leech-cards-container');

            if (!container) return;

            

            if (!leechCards || leechCards.length === 0) {

                container.innerHTML = `<div class="text-emerald-500 font-bold text-center py-4"><i class="fa-solid fa-check-circle mr-2"></i>Tuyệt vời! Bạn không có từ vựng khó nhớ nào.</div>`;

                return;

            }



            let html = '';

            leechCards.forEach(card => {

                html += `

                <div class="flex items-center justify-between gap-3 p-3 bg-red-50/50 border border-red-100 rounded-xl">

                    <div class="flex items-center gap-3 min-w-0">

                        <div class="shrink-0 min-w-[48px] h-12 px-2.5 bg-white rounded-lg font-tc font-black text-xl text-td-red flex items-center justify-center shadow-sm border border-red-100 whitespace-nowrap leading-none">${getChar(card.hanzi)}</div>

                        <div class="min-w-0">

                            <div class="font-bold text-sm text-slate-700 truncate">${card.pinyin}</div>

                            <div class="text-xs font-medium text-slate-500 truncate">${card.definition}</div>

                        </div>

                    </div>

                    <div class="text-right shrink-0">

                        <div class="text-[10px] font-bold text-red-400 uppercase">Gõ sai</div>

                        <div class="font-black text-sm text-td-red">${card.mistakes || 0} lần</div>

                    </div>

                </div>`;

            });

            container.innerHTML = html;

        }



        // Phạm vi ôn ở hero Trạm ôn ký ức: 'all' (toàn bộ tài khoản, mặc định) hoặc 'lesson'
        // (chỉ bài đang mở ở dropdown Từ vựng/Flashcard — dùng chung 1 engine get_due_vocab,
        // không phải 2 tính năng tách rời như trước).
        let srsHeroScope = 'all';
        // Chỉ đổi trạng thái nút + biến (KHÔNG tự fetch lại) — dùng khi loadSrsDashboard() cần
        // ép hero về "Toàn bộ" mà không gây đệ quy (loadSrsDashboard -> setSrsHeroScope ->
        // updateSrsHeroTitleForScope -> loadSrsDashboard -> ...).
        function setSrsHeroScopeVisual(scope) {
            srsHeroScope = scope;
            const allBtn = document.getElementById('srs-scope-all-btn');
            const lessonBtn = document.getElementById('srs-scope-lesson-btn');
            if (allBtn) { allBtn.classList.toggle('bg-white', scope === 'all'); allBtn.classList.toggle('text-primary', scope === 'all'); allBtn.classList.toggle('shadow-sm', scope === 'all'); allBtn.classList.toggle('bg-white/15', scope !== 'all'); allBtn.classList.toggle('text-white', scope !== 'all'); }
            if (lessonBtn) { lessonBtn.classList.toggle('bg-white', scope === 'lesson'); lessonBtn.classList.toggle('text-primary', scope === 'lesson'); lessonBtn.classList.toggle('shadow-sm', scope === 'lesson'); lessonBtn.classList.toggle('bg-white/15', scope !== 'lesson'); lessonBtn.classList.toggle('text-white', scope !== 'lesson'); }
        }
        function setSrsHeroScope(scope) {
            setSrsHeroScopeVisual(scope);
            updateSrsHeroTitleForScope();
        }

        let _srsDueVocabCache = null;
        let _srsDueVocabCacheScope = null;
        let _srsDueVocabCacheTime = 0;

        async function prefetchSrsDueVocab() {
            try {
                const lessonSelect = document.getElementById('select-lesson');
                const lid = (srsHeroScope === 'lesson' && lessonSelect && lessonSelect.value) ? parseInt(lessonSelect.value, 10) : 0;
                const cacheKey = lid ? `lesson_${lid}` : 'all';
                const url = lid ? `/api.php?action=get_due_vocab&lesson_id=${lid}` : `/api.php?action=get_due_vocab&user_id=${currentUser?.id || 1}`;
                const res = await fetch(url);
                const json = await res.json();
                if (json && json.success && Array.isArray(json.data) && json.data.length > 0) {
                    _srsDueVocabCache = json.data;
                    _srsDueVocabCacheScope = cacheKey;
                    _srsDueVocabCacheTime = Date.now();
                }
            } catch (e) {}
        }

        // Ngoài loadSrsDashboard() (luôn hiện số TOÀN BỘ để không đổi hành vi cũ), khi chọn
        // "Bài đang học" thì đếm riêng số từ nợ của đúng bài đó để hero hiện đúng số sẽ ôn.
        async function updateSrsHeroTitleForScope() {
            const titleEl = document.getElementById('srs-hero-title');
            if (!titleEl) return;
            if (srsHeroScope === 'all') {
                if (typeof window.__srsDueTodayCount === 'number') {
                    titleEl.innerHTML = `<span class="text-accent">${window.__srsDueTodayCount}</span> từ cần ôn tập`;
                } else {
                    loadSrsDashboard();
                }
                setTimeout(prefetchSrsDueVocab, 50);
                return;
            }
            const lessonSelect = document.getElementById('select-lesson');
            const lid = lessonSelect && lessonSelect.value ? parseInt(lessonSelect.value, 10) : 0;
            if (!lid) { titleEl.innerHTML = `<span class="text-accent">0</span> từ cần ôn (chưa chọn bài nào)`; return; }
            try {
                titleEl.innerHTML = `<span class="inline-flex items-center gap-1.5"><i class="fa-solid fa-circle-notch fa-spin text-accent text-sm"></i> <span class="text-accent">Đang tính...</span></span>`;
                const res = await fetch(`/api.php?action=get_due_vocab&lesson_id=${lid}`);
                const json = await res.json();
                const n = (json.success && json.data) ? json.data.length : 0;
                titleEl.innerHTML = `<span class="text-accent">${n}</span> từ cần ôn trong bài đang học`;
                if (json.success && json.data && json.data.length > 0) {
                    _srsDueVocabCache = json.data;
                    _srsDueVocabCacheScope = `lesson_${lid}`;
                    _srsDueVocabCacheTime = Date.now();
                }
            } catch (e) {}
        }

        let _isStartingSrsReview = false;
        async function startSrsReview(mode) {
            if (_isStartingSrsReview) return;
            _isStartingSrsReview = true;

            const lessonSelect = document.getElementById('select-lesson');
            const lid = (srsHeroScope === 'lesson' && lessonSelect && lessonSelect.value) ? parseInt(lessonSelect.value, 10) : 0;
            if (srsHeroScope === 'lesson' && !lid) {
                _isStartingSrsReview = false;
                showSrsNotify('error', 'Bạn chưa chọn bài học nào để ôn theo bài — hãy chọn "Toàn bộ" hoặc mở 1 bài ở tab Từ vựng/Flashcard trước.');
                return;
            }

            const currentScopeKey = lid ? `lesson_${lid}` : 'all';

            // Hiệu ứng xoay xoay đang load ngay lập tức trên nút được bấm
            const heroBtn = document.getElementById('srs-hero-start-btn');
            const evtBtn = (typeof event !== 'undefined' && event?.currentTarget) ? event.currentTarget : null;
            const targetBtn = evtBtn || heroBtn;
            let originalHtml = '';

            if (targetBtn) {
                originalHtml = targetBtn.innerHTML;
                targetBtn.disabled = true;
                targetBtn.classList.add('opacity-90', 'cursor-wait');
                targetBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-base"></i> <span>Đang mở ôn tập...</span>`;
            }

            try {
                // Nếu đã có cache sẵn trong vòng 60 giây và đúng scope -> CHUYỂN TRANG NGAY LẬP TỨC (0ms delay)
                if (_srsDueVocabCache && _srsDueVocabCacheScope === currentScopeKey && (Date.now() - _srsDueVocabCacheTime < 60000)) {
                    isSrsMode = true;
                    vocabData = [..._srsDueVocabCache];
                    filteredVocabData = [...vocabData];
                    await new Promise(r => setTimeout(r, 80)); // Giữ hiệu ứng xoay thoáng qua 80ms cho mượt mắt
                    switchTab(mode);
                    return;
                }

                // Nếu chưa có cache, tải từ backend
                const url = lid ? `/api.php?action=get_due_vocab&lesson_id=${lid}` : `/api.php?action=get_due_vocab&user_id=${currentUser?.id || 1}`;
                const res = await fetch(url);
                const json = await res.json();

                if (json && json.success) {
                    if (json.data && json.data.length > 0) {
                        _srsDueVocabCache = json.data;
                        _srsDueVocabCacheScope = currentScopeKey;
                        _srsDueVocabCacheTime = Date.now();
                        isSrsMode = true;
                        vocabData = json.data;
                        filteredVocabData = [...vocabData];
                        switchTab(mode);
                    } else {
                        showSrsNotify('success', 'Hôm nay bạn đã ôn tập xong tất cả từ vựng rồi! Hãy tiếp tục học bài mới nhé.');
                    }
                } else {
                    showSrsNotify('error', 'Lỗi từ máy chủ: ' + (json?.error || 'Không xác định'));
                }
            } catch (e) {
                showSrsNotify('error', 'Lỗi kết nối hoặc tải dữ liệu ôn tập.');
            } finally {
                _isStartingSrsReview = false;
                if (targetBtn) {
                    targetBtn.disabled = false;
                    targetBtn.classList.remove('opacity-90', 'cursor-wait');
                    targetBtn.innerHTML = originalHtml;
                }
            }
        }



        // Mở module Hội thoại (karaoke)
        function openKaraokeDialogue() {
            switchTab('karaoke');
        }

        // Mở trang Luyện viết chính tả (dictation.php) — chép chính tả không còn lồng trong tab Hội thoại nữa.
        function openKaraokeDictation() {
            switchTab('dictation');
        }

        function showSrsNotify(type, message) {
            const iconEl = document.getElementById('srs-notify-icon');
            const titleEl = document.getElementById('srs-notify-title');
            const msgEl = document.getElementById('srs-notify-msg');
            if (type === 'success') {
                iconEl.className = 'w-16 h-16 rounded-full bg-emerald-100 text-emerald-500 flex items-center justify-center mx-auto mb-4 text-2xl';
                iconEl.innerHTML = '<i class="fa-solid fa-circle-check"></i>';
                titleEl.textContent = 'Tuyệt vời!';
            } else {
                iconEl.className = 'w-16 h-16 rounded-full bg-red-100 text-red-500 flex items-center justify-center mx-auto mb-4 text-2xl';
                iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
                titleEl.textContent = 'Có lỗi xảy ra';
            }
            msgEl.textContent = message;
            const srsModal = document.getElementById('srs-notify-modal');
            if (srsModal) {
                if (typeof window.uiCancelCloseModal === 'function') window.uiCancelCloseModal(srsModal);
                srsModal.classList.remove('hidden');
            }
        }

        function closeSrsNotifyModal() {
            const modal = document.getElementById('srs-notify-modal');
            if (typeof window.uiCloseModal === 'function') window.uiCloseModal(modal);
            else if (modal) modal.classList.add('hidden');
        }



        function toggleSidebar(forceState) {
            const sidebar = document.getElementById('sidebar');
            const backdrop = document.getElementById('sidebarBackdrop');
            if (!sidebar) return;
            const isCurrentlyClosed = sidebar.classList.contains('-translate-x-full');
            const shouldOpen = typeof forceState === 'boolean' ? forceState : isCurrentlyClosed;

            if (shouldOpen) {
                sidebar.classList.remove('-translate-x-full');
                if (backdrop) backdrop.classList.remove('opacity-0', 'pointer-events-none');
            } else {
                sidebar.classList.add('-translate-x-full');
                if (backdrop) backdrop.classList.add('opacity-0', 'pointer-events-none');
            }
        }

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                const sidebar = document.getElementById('sidebar');
                if (sidebar && !sidebar.classList.contains('-translate-x-full')) {
                    toggleSidebar(false);
                }
            }
        });

        

        function toggleExamSidebar() {

            const sidebar = document.getElementById('exam-sidebar');

            const backdrop = document.getElementById('examSidebarBackdrop');

            if(sidebar && backdrop) {

                if (sidebar.classList.contains('-translate-x-full')) {

                    sidebar.classList.remove('-translate-x-full');

                    backdrop.classList.remove('hidden');

                } else {

                    sidebar.classList.add('-translate-x-full');

                    backdrop.classList.add('hidden');

                }

            }

        }



        function switchTab(tabName, triggerPushState = true, isInitial = false) {
            if (typeof event !== 'undefined' && event && typeof event.preventDefault === 'function') {
                try { event.preventDefault(); } catch (e) {}
            }
            if (isExamRunning) {
                if (!confirm("Bạn đang làm bài thi. Rời đi sẽ mất toàn bộ kết quả. Bạn có chắc chắn muốn thoát?")) return;
                if (typeof exitExam === 'function') exitExam();
            }
            window.currentTab = tabName;
            try { sessionStorage.setItem('last_active_tab', tabName); } catch (e) {}

            // Đóng sạch mọi modal/overlay còn mở khi chuyển tab (tránh overlay ngữ pháp/bộ thủ/sổ tay che tab mới)
            ['gmh-detail-overlay', 'gmh-fc-overlay', 'rad-detail-modal', 'vnh-save-modal-backdrop', 'typing-stroke-modal'].forEach(mid => {
                const mel = document.getElementById(mid);
                if (mel && !mel.classList.contains('hidden')) {
                    mel.classList.add('hidden');
                    mel.classList.remove('is-closing', 'ui-modal-closing');
                }
            });
            document.body.style.overflow = '';
            if (tabName !== 'grammar-hub' && window.gmhCurrentDetailId) {
                window.gmhCurrentDetailId = null;
            }

            // Về trang chủ (dashboard) thì đánh dấu làm mới phiên học khi vào lại từ đầu theo yêu cầu
            if (tabName === 'dashboard') {
                window.__resetFlashcardSession = true;
                window.__resetQuizSession = true;
            }







            if (triggerPushState) {
                const isGh = window.location.hostname.includes('github.io');
                const targetUrl = tabName === 'dashboard' ? (isGh ? './' : '/') : (isGh ? '#' + tabName : '/' + tabName);
                window.history.pushState({ tab: tabName }, "", targetUrl);
            }



            document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
            const navBtn = document.getElementById(`nav-${tabName}`);
            if (navBtn) navBtn.classList.add('active');

            // Bottom nav mobile: đồng bộ trạng thái active
            document.querySelectorAll('.mnav-item').forEach(el => el.classList.toggle('active', el.dataset.mnav === tabName));

            // Nút cài ứng dụng luôn hiện ở trang chủ (dashboard) trên mobile/desktop, trừ khi đang chạy trong PWA/Desktop App
            const sidebarInstallBtn = document.getElementById('pwa-sidebar-install');
            if (sidebarInstallBtn) {
                const __isStandaloneNow = typeof window.__isStandaloneApp === 'function'
                    ? window.__isStandaloneApp()
                    : (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true || !!(window.chrome && window.chrome.webview) || /HanziDiaryDesktop/i.test(navigator.userAgent || ''));
                if (tabName === 'dashboard' && (!__isStandaloneNow)) {
                    sidebarInstallBtn.classList.remove('hidden');
                } else {
                    sidebarInstallBtn.classList.add('hidden');
                }
            }



            const views = ['dashboard', 'srs', 'vocab', 'vocab-notebook-hub', 'grammar-hub', 'flashcard', 'listening', 'quiz', 'karaoke', 'writing', 'tocfl', 'calculator', 'bo-thu', 'dict-lookup', 'luong-tu', 'shadowing', 'dictation'];

            // Show lesson selectors for specific tabs
            const lessonSelectors = document.getElementById('lesson-selectors');
            const showLessonTabs = ['vocab', 'flashcard', 'quiz', 'karaoke', 'writing', 'typing', 'listening', 'dictation'];
            if (lessonSelectors) {
                if (showLessonTabs.includes(tabName) && !(tabName === 'vocab' && window.__isCustomVocabActive)) {
                    lessonSelectors.classList.remove('hidden');
                    lessonSelectors.classList.add('flex');
                } else {
                    lessonSelectors.classList.add('hidden');
                    lessonSelectors.classList.remove('flex');
                }
            }

            let activeViewEl = null;
            views.forEach(v => {

                const el = document.getElementById(`view-${v}`);

                if (el) {

                    if (v === tabName) {

                        el.classList.remove('hidden', 'animate-fade-in');

                        if (v === 'karaoke') el.classList.add('flex');

                        activeViewEl = el;

                    } else {

                        el.classList.add('hidden');
                        el.classList.remove('animate-fade-in');

                        if (v === 'writing') {
                            if (typeof cleanupWritingStudio === 'function') cleanupWritingStudio();
                        }

                        if (v === 'quiz') {
                            if (typeof clearQuizTimers === 'function') clearQuizTimers();
                            else if (typeof quizTimeout !== 'undefined' && quizTimeout) { clearTimeout(quizTimeout); quizTimeout = null; }
                        }

                        if (v === 'listening') {
                            if (typeof typingTimeout !== 'undefined' && typingTimeout) { clearTimeout(typingTimeout); typingTimeout = null; }
                        }

                        if (v === 'bo-thu') {
                            if (typeof window.radCleanup === 'function') window.radCleanup();
                        }

                        if (v === 'dict-lookup') {
                            if (typeof window.dictCleanupView === 'function') window.dictCleanupView();
                        }

                        if (v === 'karaoke') {
                            el.classList.remove('flex');
                            if (typeof stopYouTubePlayer === 'function') stopYouTubePlayer();
                            if (typeof krClearYtWatchdog === 'function') krClearYtWatchdog();
                            if (typeof karaokeAudio !== 'undefined' && typeof isKaraokePlaying !== 'undefined' && isKaraokePlaying) {
                                karaokeAudio.pause(); isKaraokePlaying = false;
                                const kBtn = document.getElementById('karaokePlayBtn');
                                if (kBtn) kBtn.innerHTML = '<i class="fa-solid fa-play ml-0.5 text-sm sm:text-lg"></i>';
                            }
                        }

                        if (v === 'flashcard') {
                            if (typeof globalAudioPlayer !== 'undefined') {
                                globalAudioPlayer.pause();
                                globalAudioPlayer.currentTime = 0;
                            }
                            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
                        }

                        // Rời Shadowing: dừng video YouTube / audio / ghi âm, tránh còn tiếng ở nền
                        if (v === 'shadowing') {
                            if (typeof window.shadowStopAll === 'function') window.shadowStopAll();
                        }

                        // Rời Luyện viết chính tả: dừng video/audio riêng của tab để không còn tiếng ở nền
                        if (v === 'dictation') {
                            if (typeof window.dictStopAll === 'function') window.dictStopAll();
                        }

                    }

                }

            });

            if (typeof updateSidebarNavPill === 'function') updateSidebarNavPill(tabName);
            if (typeof updateMnavPill === 'function') updateMnavPill(tabName);



            
            // Dọn dẹp style định tuyến sớm khi switchTab đã hoàn tất áp dụng Tailwind classes
            const earlyStyle = document.getElementById('early-route-style');
            if (earlyStyle && earlyStyle.parentNode) {
                earlyStyle.parentNode.removeChild(earlyStyle);
            }

            const titleMap = {

                'dashboard': 'Trang chủ', 'srs': 'Ôn tập Ký ức', 'vocab': 'Từ vựng', 'flashcard': 'Flashcard',

                'listening': 'Luyện gõ chữ Hán', 'quiz': 'Trắc nghiệm', 'karaoke': 'Hội thoại', 'writing': 'Luyện viết chữ Hán', 'tocfl': 'Thi thử TOCFL',

                'calculator': 'Tính điểm TOCFL', 'bo-thu': 'Bộ thủ Hán tự', 'dict-lookup': 'Từ điển Trung-Việt', 'luong-tu': 'Lượng từ tiếng Trung', 'shadowing': 'Luyện nói (Shadowing)', 'dictation': 'Nghe chép chính tả', 'community': 'Cộng đồng', 'profile': 'Trang cá nhân', 'vocab-notebook-hub': 'Sổ tay từ vựng', 'grammar-hub': 'Kho ngữ pháp'

            };

            const pageTitle = (tabName === 'vocab' && window.__isCustomVocabActive && window.__customVocabTitle)
                ? window.__customVocabTitle
                : (titleMap[tabName] || (tabName.charAt(0).toUpperCase() + tabName.slice(1)));

            document.getElementById('pageTitle').innerText = pageTitle;

            

            document.title = "Hanzi Diary - " + pageTitle;

            // Ô tra từ điển trên header: chỉ hiện ở các tab khác Trang chủ (Trang chủ đã có sẵn
            // ô search riêng to đẹp trong nội dung chính, tránh trùng lặp 2 ô search).
            if (typeof closeAllSearch === 'function') closeAllSearch();
            const headerDictDesktop = document.getElementById('header-dict-search-wrap-desktop');
            const headerDictMobile  = document.getElementById('header-dict-search-wrap-mobile');
            const showHeaderDict = tabName !== 'dashboard';
            // Desktop wrapper dùng "hidden md:block" (Tailwind) nên phải ép qua style.display —
            // classList.toggle('hidden') sẽ bị md:block ở màn desktop lấn át, không ẩn được.
            if (headerDictDesktop) headerDictDesktop.style.display = showHeaderDict ? '' : 'none';
            if (headerDictMobile)  headerDictMobile.classList.toggle('hidden', !showHeaderDict);



            // LOGIC MỚI: ẨN/HIỆN PHẦN CHỌN BÀI HỌC DỰA TRÊN TAB (xử lý ở khối showLessonTabs phía trên)



            if(window.innerWidth < 768 && !document.getElementById('sidebar').classList.contains('-translate-x-full')) toggleSidebar();

            const _mc = document.getElementById('mainContent');
            if (_mc) _mc.scrollTop = 0;

            const _tabSeq = (window.__switchTabSeq = (window.__switchTabSeq || 0) + 1);
            const runTabWork = () => {
                if (tabName === 'vocab') {
                if (window.__isCustomVocabActive) {
                    if (typeof renderVocabList === 'function') renderVocabList();
                    const pageTitle = document.getElementById('pageTitle');
                    if (pageTitle && window.__customVocabTitle) pageTitle.textContent = window.__customVocabTitle;
                    const lessonSelectors = document.getElementById('lesson-selectors');
                    if (lessonSelectors) {
                        lessonSelectors.classList.add('hidden');
                        lessonSelectors.classList.remove('flex');
                    }
                } else {
                    const les = document.getElementById('select-lesson');
                    const lid = les ? les.value : null;
                    const needReload = window.__isNotebookFlashcard || 
                                       !vocabData || 
                                       vocabData.length === 0 || 
                                       (lid && String(window.__lastLoadedLessonId) !== String(lid));

                    window.__isNotebookFlashcard = false;

                    if (needReload && lid && typeof loadVocabulariesAndContent === 'function') {
                        loadVocabulariesAndContent(lid).then(() => {
                            if (_tabSeq !== window.__switchTabSeq || window.currentTab !== 'vocab') return;
                            if (typeof renderVocabList === 'function') renderVocabList();
                        }).catch(() => {});
                    } else if (!lid && les && les.options.length <= 1 && !window.__resumeLoading && !window.__loadingBooksAll) {
                        if (typeof loadBooksAll === 'function') loadBooksAll();
                    } else if (typeof renderVocabList === 'function') {
                        const _vk = (window.__lastLoadedLessonId || '') + '|' + (document.documentElement.getAttribute('data-charmode') || 'traditional') + '|' + (window.__isCustomVocabActive ? 1 : 0) + '|' + (Array.isArray(filteredVocabData) ? filteredVocabData.length : 0);
                        const _vc = document.getElementById('vocab-list-container');
                        if (window.__renderedVocabKey !== _vk || !_vc || !_vc.querySelector('.vocab-item')) {
                            renderVocabList();
                        }
                    }
                }
            }

            if (tabName === 'flashcard') {
                const currentLid = String(fcCurrentLessonId() || window.currentLessonId || '');
                const hasValidSession = !window.__resetFlashcardSession && 
                                        Array.isArray(flashcardList) && 
                                        flashcardList.length > 0 && 
                                        (window.__isNotebookFlashcard || isSrsMode || (window.__flashcardLessonId && window.__flashcardLessonId === currentLid)) &&
                                        currentFlashcardIdx >= 0 && 
                                        currentFlashcardIdx < flashcardList.length;

                if (hasValidSession) {
                    // Trở lại đúng thẻ flashcard đang học dở dang, không reset về thẻ đầu
                    const inner = document.getElementById('flashcard-inner');
                    if (inner) inner.classList.remove('rotate-y-180');
                    document.getElementById('flashcard-nav-btns')?.classList.remove('hidden');
                    if (currentUser) {
                        document.getElementById('srs-rating-controls')?.classList.remove('hidden');
                    } else {
                        document.getElementById('srs-rating-controls')?.classList.add('hidden');
                    }
                    if (typeof initSwipeGesture === 'function') initSwipeGesture();
                    if (typeof resetFlashcardScroll === 'function') resetFlashcardScroll();
                    if (typeof updateFlashcardUI === 'function') updateFlashcardUI();
                    if (typeof loadFcSrsPanel === 'function') loadFcSrsPanel();
                } else if (typeof initFlashcard === 'function') {
                    // Bắt đầu mới hoặc khi vừa vào từ trang chủ / đổi bài
                    window.__resetFlashcardSession = false;
                    initFlashcard();
                }
            }

            if (tabName === 'writing') {
                const les = document.getElementById('select-lesson');
                const lid = les ? les.value : null;
                if (lid && String(window.__lastLoadedLessonId) !== String(lid) && typeof loadVocabulariesAndContent === 'function') {
                    loadVocabulariesAndContent(lid).then(() => {
                        if (_tabSeq !== window.__switchTabSeq || window.currentTab !== 'writing') return;
                        if (typeof initWritingStudio === 'function') initWritingStudio();
                    }).catch(() => {});
                } else if (typeof initWritingStudio === 'function') {
                    initWritingStudio();
                }
            }

            if (tabName === 'listening') {
                const les = document.getElementById('select-lesson');
                const lid = les ? les.value : null;
                if (lid && String(window.__lastLoadedLessonId) !== String(lid) && typeof loadVocabulariesAndContent === 'function') {
                    loadVocabulariesAndContent(lid).then(() => {
                        if (_tabSeq !== window.__switchTabSeq || window.currentTab !== 'listening') return;
                        if (typeof initWriting === 'function') initWriting();
                    }).catch(() => {});
                } else if (typeof initWriting === 'function') {
                    initWriting();
                }
            }

            if (tabName === 'quiz') {
                const les = document.getElementById('select-lesson');
                const lid = les ? les.value : null;
                const currentLid = String(lid || window.currentLessonId || '');
                const needReload = window.__isCustomVocabActive || 
                                   !vocabData || 
                                   vocabData.length === 0 || 
                                   (lid && String(window.__lastLoadedLessonId) !== String(lid));

                window.__isCustomVocabActive = false;

                if (needReload && lid && typeof loadVocabulariesAndContent === 'function') {
                    loadVocabulariesAndContent(lid).then(() => {
                        if (_tabSeq !== window.__switchTabSeq || window.currentTab !== 'quiz') return;
                        window.__resetQuizSession = false;
                        if (typeof initQuiz === 'function') initQuiz();
                    }).catch(() => {});
                } else {
                    const hasValidSession = !window.__resetQuizSession && 
                                            Array.isArray(quizQuestions) && 
                                            quizQuestions.length > 0 && 
                                            (window.__quizLessonId && window.__quizLessonId === currentLid) &&
                                            currentQuizIdx >= 0 && 
                                            currentQuizIdx < quizQuestions.length;

                    if (hasValidSession) {
                        // Trở lại đúng câu trắc nghiệm đang làm dở, giữ nguyên điểm số và các phương án
                        document.getElementById('quiz-header')?.classList.remove('hidden');
                        document.getElementById('quiz-progress-track')?.classList.remove('hidden');
                        const qCont = document.getElementById('quiz-container');
                        const curCharMode = (typeof charMode !== 'undefined') ? charMode : 'traditional';
                        if (!qCont || !qCont.querySelector('#quiz-options') || window.__quizCharDirty || (window.__renderedQuizCharMode && window.__renderedQuizCharMode !== curCharMode)) {
                            window.__quizCharDirty = false;
                            window.__renderedQuizCharMode = curCharMode;
                            if (typeof renderQuizQuestion === 'function') renderQuizQuestion();
                        }
                    } else if (typeof initQuiz === 'function') {
                        // Bắt đầu mới hoặc khi vừa vào từ trang chủ / đổi bài
                        window.__resetQuizSession = false;
                        window.__quizCharDirty = false;
                        if (typeof charMode !== 'undefined') window.__renderedQuizCharMode = charMode;
                        initQuiz();
                    }
                }
            }

            if (tabName === 'bo-thu' && typeof initRadicals === 'function') initRadicals();

            if (tabName === 'luong-tu' && typeof initMeasureWords === 'function') initMeasureWords();

            if (tabName === 'vocab-notebook-hub' && typeof vnhOnOpen === 'function') vnhOnOpen();

            if (tabName === 'grammar-hub' && typeof gmhOnOpen === 'function') gmhOnOpen();

            if (tabName === 'shadowing' && typeof initShadowing === 'function') initShadowing();

            if (tabName === 'karaoke') {
                const selLesson = document.getElementById('select-lesson');
                const targetLid = (selLesson && selLesson.value && !selLesson.value.startsWith('topic:')) ? String(selLesson.value) : null;
                const currentLoadedLid = window._karaokeLoadedLessonId ? String(window._karaokeLoadedLessonId) : (rawKaraokeData && rawKaraokeData[0] ? String(rawKaraokeData[0].lesson_id) : null);
                const lidNum = parseInt(targetLid || '0', 10);
                const needRefresh = (!rawKaraokeData || rawKaraokeData.length === 0 || ((lidNum >= 75 && lidNum <= 138) ? rawKaraokeData.length < 3 : false));

                if (targetLid && (targetLid !== currentLoadedLid || needRefresh)) {
                    if (typeof ensureKaraokeHasContent === 'function') {
                        ensureKaraokeHasContent(targetLid, needRefresh);
                    }
                } else if (!rawKaraokeData || rawKaraokeData.length === 0) {
                    if (typeof ensureKaraokeHasContent === 'function') ensureKaraokeHasContent(targetLid, true);
                    else if (typeof renderKaraokeContent === 'function') renderKaraokeContent(currentKaraokeIdx);
                } else if (typeof renderKaraokeContent === 'function') {
                    const _kk = (window._karaokeLoadedLessonId || '') + '|' + currentKaraokeIdx + '|' + (document.documentElement.getAttribute('data-charmode') || 'traditional');
                    const _kc = document.getElementById('dialogueContainer');
                    if (window.__renderedKaraokeKey !== _kk || !_kc || _kc.children.length === 0) {
                        renderKaraokeContent(currentKaraokeIdx);
                    }
                }
            }

            if (tabName === 'dictation' && typeof initDictationTab === 'function') initDictationTab();

            // Lưu vết bài học gần nhất khi vào 1 module học (ngầm, không chặn UI)
            if (['vocab', 'flashcard', 'listening', 'quiz', 'karaoke', 'writing', 'dictation'].includes(tabName)) saveLastPosition();

            if (tabName === 'tocfl' && typeof renderTOCFLList === 'function') { renderTOCFLList(); renderHistory(); if (typeof loadTocflHonors === 'function') loadTocflHonors(); }

            if (tabName === 'srs') loadSrsDashboard();
            if (tabName === 'dashboard' && typeof loadDashboardData === 'function') loadDashboardData();
            if (tabName === 'community' && typeof loadCommunity === 'function') loadCommunity();
            if (tabName === 'profile' && typeof loadProfile === 'function') loadProfile();

            if (typeof gtag === 'function') {

                gtag('event', 'page_view', {

                    page_title: pageTitle,

                    page_location: window.location.href,

                    page_path: window.location.pathname

                });

            }

            if (typeof fbq === 'function') {

                fbq('track', 'PageView');

            }

            if (typeof ttq === 'function') {

                ttq.page();

            }
            }; // end runTabWork

            runTabWork();
            if (!isInitial && !window.__lessonSwitchAnim && activeViewEl) {
                activeViewEl.classList.add('animate-fade-in');
            }

        }






        function getChar(text) {
            if (!text) return '';
            if (typeof text !== 'string') return text;
            if (/^(https?:\/\/|\/|static\/|audio\/)/.test(text)) return text;

            window.__charCache = window.__charCache || new Map();
            const cacheKey = charMode + ':' + text;
            if (window.__charCache.has(cacheKey)) return window.__charCache.get(cacheKey);

            ensureOpenCC();
            let out = text;
            if (charMode === 'simplified') {
                out = (converterT2S ? converterT2S(text) : text);
            } else {
                if (converterS2T) {
                    out = converterS2T(text);
                    // Sửa lỗi OpenCC S2T: 表 (biểu diễn/bày tỏ) bị chuyển nhầm thành 錶 (đồng hồ)
                    if (out.includes('錶演')) out = out.replace(/錶演/g, '表演');
                    if (out.includes('錶達')) out = out.replace(/錶達/g, '表達');
                    if (out.includes('錶現')) out = out.replace(/錶現/g, '表現');
                    if (out.includes('錶示')) out = out.replace(/錶示/g, '表示');
                }
            }
            if (window.__charCache.size > 2000) window.__charCache.clear();
            window.__charCache.set(cacheKey, out);
            return out;
        }





        function toggleCharMode(forceMode = null) {

            if (forceMode && charMode === forceMode) return;

            if (forceMode) charMode = forceMode;

            else charMode = charMode === 'traditional' ? 'simplified' : 'traditional';

            document.documentElement.setAttribute('data-charmode', charMode);
            if (window.__charCache) window.__charCache.clear();



            const displayModeText = charMode === 'traditional' ? 'Giản thể' : 'Phồn thể';

            const displayModeMobileText = charMode === 'traditional' ? 'Đổi sang Giản thể' : 'Đổi sang Phồn thể';

            

            document.querySelectorAll('.char-mode-text-pc').forEach(el => el.innerText = displayModeText);

            document.querySelectorAll('.char-mode-text-mobile').forEach(el => el.innerText = displayModeMobileText);

            const examCharBtn = document.getElementById('exam-char-mode-text');

            if(examCharBtn) examCharBtn.innerText = displayModeText;

            

            // Khi đang thi/xem lại: CHỈ render lại đề thi, KHÔNG đụng vào vocab/flashcard/karaoke
            // (updateFlashcardUI có thể tự phát TTS nếu bật autoplay → rò tiếng phát âm khi thi).
            const examActiveNow = document.getElementById('exam-mode') && !document.getElementById('exam-mode').classList.contains('hidden') && ((typeof isExamRunning !== 'undefined' && isExamRunning) || (typeof isReviewMode !== 'undefined' && isReviewMode));

            if (examActiveNow) {
                if (typeof renderExamQuestion === 'function') renderExamQuestion(true);
                return;
            }

            const curTab = window.currentTab || '';
            if (typeof vocabData !== 'undefined' && vocabData.length > 0) {
                if (curTab === 'vocab' && typeof renderVocabList === 'function') renderVocabList();
                if (curTab === 'flashcard' && typeof updateFlashcardUI === 'function') updateFlashcardUI();
                if (curTab === 'quiz') {
                    if (typeof quizQuestions !== 'undefined' && quizQuestions.length > 0 && typeof renderQuizQuestion === 'function') {
                        window.__quizCharDirty = false;
                        window.__renderedQuizCharMode = charMode;
                        renderQuizQuestion();
                    }
                } else {
                    window.__quizCharDirty = true;
                }
                if (curTab === 'listening') {
                    const ti = document.getElementById('typing-input');
                    if (ti) ti.value = '';
                    const tf = document.getElementById('typing-feedback');
                    if (tf) tf.classList.add('opacity-0');
                }
            }

            if (curTab === 'karaoke' && typeof rawKaraokeData !== 'undefined' && rawKaraokeData.length > 0 && typeof renderKaraokeContent === 'function') {
                renderKaraokeContent(typeof currentKaraokeIdx !== 'undefined' ? currentKaraokeIdx : 0);
            }

            if (curTab === 'srs' && typeof loadSrsDashboard === 'function') loadSrsDashboard();

            if (curTab === 'dict-lookup' && window.dictCurrentEntry && typeof renderDictLookupDetail === 'function') {
                renderDictLookupDetail(window.dictCurrentEntry);
            }

            if (curTab === 'listening' && typeof updateWritingUI === 'function') {
                updateWritingUI();
            }

            if (curTab === 'writing' && typeof wsRenderStudio === 'function') {
                wsRenderStudio();
            }

        }



        // Audio ghi sẵn bằng edge-tts (zh-TW-HsiaoChenNeural) cho toàn bộ từ vựng Dictionary
        // (staging/gen_dict_audio.py) — ưu tiên phát file local, đồng nhất chất lượng trên
        // mọi thiết bị. File đặt tên theo chính text (audio/tts/<text>.mp3), '/' và '\' được
        // thay bằng '_' để hợp lệ làm tên file (khớp safe_filename() trong script generate).
        // Nếu chưa có file (từ mới/câu ví dụ chưa generate) → rơi xuống Google Translate TTS,
        // rồi Web Speech API.
        // Bộ nhớ đệm âm thanh nạp trước (Audio Preloader) để học mượt, không độ trễ
        // Bộ nhớ đệm âm thanh nạp trước (Audio Preloader) để học mượt, không độ trễ
        const __preloadedUrls = new Set();
        function preloadAudio(urls) {
            if (!urls) return;
            if (!Array.isArray(urls)) urls = [urls];
            const toLoad = urls.filter(u => u && typeof u === 'string' && !__preloadedUrls.has(u));
            toLoad.forEach(u => __preloadedUrls.add(u));
            if (toLoad.length === 0) return;

            // Nạp âm thanh nền thành từng đợt nhỏ qua fetch (để Service Worker lưu cache 200 OK)
            let idx = 0;
            const loadBatch = () => {
                if (idx >= toLoad.length) return;
                if (typeof navigator !== 'undefined' && !navigator.onLine) return;
                const batch = toLoad.slice(idx, idx + 4);
                idx += 4;
                batch.forEach(url => {
                    fetch(url, { priority: 'low' }).catch(() => {});
                });
                if (idx < toLoad.length) {
                    if ('requestIdleCallback' in window) {
                        requestIdleCallback(loadBatch, { timeout: 2000 });
                    } else {
                        setTimeout(loadBatch, 250);
                    }
                }
            };
            if ('requestIdleCallback' in window) {
                requestIdleCallback(loadBatch, { timeout: 1500 });
            } else {
                setTimeout(loadBatch, 100);
            }
        }

        // Nạp trước ngay lập tức (không chờ idle) cho từ/ví dụ trong popup vừa mở
        function preloadAudioNow(urls) {
            if (!urls) return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            if (!Array.isArray(urls)) urls = [urls];
            urls.forEach(url => {
                if (!url || typeof url !== 'string' || __preloadedUrls.has(url)) return;
                __preloadedUrls.add(url);
                fetch(url).then(res => {
                    if (!res || !res.ok) __preloadedUrls.delete(url);
                }).catch(() => {
                    __preloadedUrls.delete(url);
                });
            });
        }

        // Tự động tải trước âm thanh cho toàn bộ từ vựng của bài học đang mở
        function preloadLessonAudio(list) {
            if (!list || !Array.isArray(list) || list.length === 0) return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            const urls = list.map(v => (v && v.hanzi) ? ttsLocalPath(v.hanzi) : null).filter(Boolean);
            // Đồng thời gom các ví dụ của 6 từ đầu bài học để nạp trước
            list.slice(0, 6).forEach(v => {
                if (v && v.examples && v.examples.length > 0) {
                    v.examples.slice(0, 2).forEach(ex => {
                        const parsed = parseExamplePattern(getChar(ex.examples_hanzi));
                        if (parsed && parsed.sentence) urls.push(ttsLocalPath(parsed.sentence));
                    });
                }
            });
            if (typeof preloadAudio === 'function') preloadAudio(urls);
        }

        const __TTS_VAR_PAIRS = new Set([
            '偽/僞','僞/偽','吃/喫','喫/吃','唇/脣','脣/唇','啟/啓','啓/啟',
            '峰/峯','峯/峰','床/牀','牀/床','才/纔','纔/才','核/覈','覈/核',
            '皂/皁','皁/皂','眾/衆','衆/眾','秘/祕','祕/秘','群/羣','羣/群',
            '裡/裏','裏/裡','髮/發','發/髮'
        ]);
        function __isTtsVarCharPair(a, b) {
            return !!a && !!b && (a === b || __TTS_VAR_PAIRS.has(a + '/' + b));
        }
        function normalizeTtsText(raw) {
            const t = String(raw || '').replace(/<[^>]+>/g, ' ').replace(/["']/g, '').replace(/\s+/g, ' ').trim();
            if (!t || !/[\/／]/.test(t)) return t;

            // Giữ cách tách từ đầu nếu là mục từ đồng nghĩa ngắn (ví dụ: 老闆/老板, 哪裡/哪兒, 邊/邊兒, 碰觸/觸碰),
            // nhưng không cắt cụt câu ví dụ chứa biến thể ký tự nội tuyến (ví dụ: 你吃/吃過臭豆腐嗎？, 所部甚眾/衆).
            const hasSentPunct = /[。？！?!，,、；;：:]/.test(t);
            const parts = t.split(/[\/／]/).map(s => s.trim()).filter(Boolean);
            if (!hasSentPunct && parts.length >= 2 && parts.every(p => p.length <= 8)) {
                let allInlineVar = true;
                for (let i = 0; i < parts.length - 1; i++) {
                    const p1 = parts[i], p2 = parts[i + 1];
                    const isRev = p1.length === p2.length && p1.length > 1 && p1 === p2.split('').reverse().join('');
                    if (isRev || p2.startsWith(p1) || p1.startsWith(p2) || !__isTtsVarCharPair(p1[p1.length - 1], p2[0])) {
                        allInlineVar = false;
                        break;
                    }
                }
                if (!allInlineVar) return parts[0];
            }

            // Gộp cặp biến thể 1 chữ nội tuyến (吃/喫, 吃/吃, 眾/衆...) để đọc trọn câu mượt như Pinyin
            const collapsed = t.replace(/([\u4e00-\u9fff\u3400-\u4dbf])[\/／]([\u4e00-\u9fff\u3400-\u4dbf])/g, (m, a, b) => (
                __isTtsVarCharPair(a, b) ? a : m
            ));
            if (!/[\/／]/.test(collapsed)) return collapsed;
            return collapsed.replace(/\s*[\/／]\s*/g, '、');
        }
        function ttsLocalPath(text) {
            const cleanText = normalizeTtsText(text);
            const fname = cleanText.replace(/[\/\\]/g, '_');
            const ver = cleanText.includes('蚵仔') ? '?v=2' : '';
            return `/audio/tts/${encodeURIComponent(fname)}.mp3${ver}`;
        }

        // Quản lý theo dõi sự cố mất mạng đột ngột khi đang sử dụng
        let __networkFailedRecently = false;
        let __networkFailTimer = null;
        function markNetworkDown() {
            __networkFailedRecently = true;
            clearTimeout(__networkFailTimer);
            __networkFailTimer = setTimeout(() => { __networkFailedRecently = false; }, 12000);
        }
        let __netToastTimer = null;
        function showNetStatusPopup(isOnline) {
            let el = document.getElementById('net-status-popup');
            if (!el) {
                el = document.createElement('div');
                el.id = 'net-status-popup';
                el.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top, 0px) + 14px);left:50%;z-index:9999;pointer-events:none;display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:9999px;font-size:13px;font-weight:700;color:#ffffff;box-shadow:0 12px 32px -6px rgba(15,23,42,0.45);white-space:nowrap;opacity:0;transform:translate3d(-50%,-18px,0) scale(0.95);transition:transform 0.28s cubic-bezier(0.32,0.72,0,1),opacity 0.2s ease;will-change:transform,opacity;';
                document.body.appendChild(el);
            }
            clearTimeout(__netToastTimer);
            el.style.backgroundColor = isOnline ? '#047857' : '#0f172a';
            el.style.border = isOnline ? '1px solid rgba(167,243,208,0.45)' : '1px solid rgba(251,191,36,0.55)';
            el.innerHTML = isOnline
                ? '<i class="fa-solid fa-wifi text-emerald-200"></i><span>Đã kết nối lại mạng</span>'
                : '<i class="fa-solid fa-wifi text-amber-400"></i><span>Mất kết nối · Đang dùng Offline</span>';
            requestAnimationFrame(() => {
                el.style.opacity = '1';
                el.style.transform = 'translate3d(-50%, 0, 0) scale(1)';
            });
            __netToastTimer = setTimeout(() => {
                el.style.opacity = '0';
                el.style.transform = 'translate3d(-50%, -14px, 0) scale(0.96)';
            }, 1700);
        }
        window.addEventListener('offline', () => { markNetworkDown(); showNetStatusPopup(false); });
        window.addEventListener('online', () => {
            __networkFailedRecently = false;
            showNetStatusPopup(true);
            if (!window.__dashRoadmapLoaded && typeof loadDashRoadmap === 'function') {
                loadDashRoadmap();
            }
        });

        // Khởi động trước danh sách giọng nói cho Web Speech API (tránh getVoices() trả về mảng rỗng)
        let __ttsVoices = [];
        function __loadTtsVoices() {
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                try {
                    const v = window.speechSynthesis.getVoices();
                    if (v && v.length > 0) __ttsVoices = v;
                } catch (e) {}
            }
        }
        __loadTtsVoices();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.onvoiceschanged = () => {
                __loadTtsVoices();
            };
        }

        // Token tăng dần mỗi lần playTTS() được gọi + cờ "đã thực sự phát"
        let __ttsToken = 0;
        let __ttsStarted = false;
        let __currentPlayingBtn = null;
        let __currentPlayingTimer = null;

        function __clearPlayingBtn() {
            if (__currentPlayingTimer) {
                clearTimeout(__currentPlayingTimer);
                __currentPlayingTimer = null;
            }
            if (__currentPlayingBtn) {
                __currentPlayingBtn.classList.remove('fc-audio-playing');
                __currentPlayingBtn = null;
            }
        }

        function ttsBindStarted(token) {
            globalAudioPlayer.onplaying = () => {
                if (token === __ttsToken) __ttsStarted = true;
            };
            globalAudioPlayer.onended = () => {
                __clearPlayingBtn();
            };
        }

        function playTTS(encodedText, event = null) {
            // Hiệu ứng tương tác đồng bộ nút Loa toàn app giống Flashcard
            let triggerBtn = null;
            if (event) {
                try { event.preventDefault(); event.stopPropagation(); } catch (e) {}
                const el = event.currentTarget || event.target;
                triggerBtn = el ? (el.closest('button, [data-text], .fc-ex-audio-btn') || el) : null;
            }
            if (!triggerBtn) {
                const activeView = document.querySelector('.app-view:not(.hidden)');
                if (activeView) {
                    if (activeView.id === 'view-flashcard') triggerBtn = document.getElementById('fc-audio-btn');
                    else if (activeView.id === 'view-listening') triggerBtn = document.getElementById('write-tts-btn');
                    else if (activeView.id === 'view-writing') triggerBtn = document.getElementById('ws-word-audio-btn');
                    else if (activeView.id === 'view-quiz') triggerBtn = document.getElementById('quiz-tts-btn') || activeView.querySelector('button[onclick*="playTTS"]');
                }
            }
            if (__currentPlayingBtn && __currentPlayingBtn !== triggerBtn) {
                __clearPlayingBtn();
            }
            if (triggerBtn) {
                __currentPlayingBtn = triggerBtn;
                triggerBtn.classList.add('fc-audio-playing');
                __currentPlayingTimer = setTimeout(__clearPlayingBtn, 6000);
            }

            if (!encodedText) {
                __clearPlayingBtn();
                return;
            }

            let rawText = String(encodedText);
            try { rawText = decodeURIComponent(rawText); } catch (e) {}
            const text = normalizeTtsText(rawText);
            if (!text) {
                __clearPlayingBtn();
                return;
            }

            const localUrl = ttsLocalPath(text);
            const token = ++__ttsToken;
            __ttsStarted = false;
            let fallbackDone = false;

            if (typeof stopYouTubePlayer === 'function') stopYouTubePlayer();
            if (typeof krClearYtWatchdog === 'function') krClearYtWatchdog();
            if (isKaraokePlaying) {
                karaokeAudio.pause(); isKaraokePlaying = false;
                const kb = document.getElementById('karaokePlayBtn');
                if (kb) kb.innerHTML = '<i class="fa-solid fa-play ml-0.5 text-sm sm:text-lg"></i>';
            }

            const triggerFallback = () => {
                if (token !== __ttsToken || __ttsStarted || fallbackDone) return;
                fallbackDone = true;
                globalAudioPlayer.pause();
                playTTSFallback(text);
            };

            const isOfflineNow = !navigator.onLine || __networkFailedRecently;

            // Nếu đang offline hoặc vừa bị mất mạng: ưu tiên mở cache, nếu chưa cache phát ngay qua Web Speech API
            if (isOfflineNow) {
                if ('caches' in window) {
                    caches.match(localUrl).then(cached => {
                        if (token !== __ttsToken) return;
                        if (cached) {
                            globalAudioPlayer.pause();
                            globalAudioPlayer.currentTime = 0;
                            globalAudioPlayer.src = localUrl;
                            ttsBindStarted(token);
                            globalAudioPlayer.play().catch(triggerFallback);
                        } else {
                            triggerFallback();
                        }
                    }).catch(triggerFallback);
                } else {
                    triggerFallback();
                }
                return;
            }

            // Trường hợp có mạng: phát MP3 chất lượng cao
            try {
                globalAudioPlayer.pause();
                globalAudioPlayer.currentTime = 0;
                globalAudioPlayer.src = localUrl;
                ttsBindStarted(token);

                // Watchdog phát hiện sự cố mất mạng đột ngột (2.6s không phản hồi -> chuyển ngay sang Web Speech API)
                const watchdog = setTimeout(() => {
                    if (token === __ttsToken && !__ttsStarted && !fallbackDone) {
                        if (typeof navigator !== 'undefined' && !navigator.onLine) markNetworkDown();
                        triggerFallback();
                    }
                }, 2600);

                const onLocalError = () => {
                    clearTimeout(watchdog);
                    if (token !== __ttsToken || __ttsStarted || fallbackDone) return;
                    fallbackDone = true;
                    globalAudioPlayer.pause();
                    if (typeof navigator !== 'undefined' && !navigator.onLine) markNetworkDown();
                    playTTSFallback(text);
                };

                globalAudioPlayer.onerror = onLocalError;
                globalAudioPlayer.play().then(() => {
                    clearTimeout(watchdog);
                }).catch(() => {
                    clearTimeout(watchdog);
                    onLocalError();
                });

            } catch(err) {
                triggerFallback();
            }
        }

        function playTTSFallback(text) {
            try {
                if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
                    __clearPlayingBtn();
                    return;
                }
                const clean = normalizeTtsText(text);
                if (!clean) {
                    __clearPlayingBtn();
                    return;
                }

                if (!__ttsVoices || __ttsVoices.length === 0) {
                    __loadTtsVoices();
                }
                const u = new SpeechSynthesisUtterance(clean);
                u.lang = 'zh-TW';
                u.rate = 0.88;

                if (__ttsVoices && __ttsVoices.length > 0) {
                    const twVoice = __ttsVoices.find(v => /^(zh[-_]TW|cmn[-_]Hant[-_]TW)/i.test(v.lang)) ||
                                    __ttsVoices.find(v => /^(zh[-_]HK|cmn[-_]Hant)/i.test(v.lang)) ||
                                    __ttsVoices.find(v => /^(zh|cmn)/i.test(v.lang)) ||
                                    __ttsVoices.find(v => v.name && /Taiwan|國語|Chinese|Mandarin/i.test(v.name));
                    if (twVoice) {
                        u.voice = twVoice;
                        if (twVoice.lang) u.lang = twVoice.lang;
                    }
                }

                if (window.speechSynthesis.speaking) {
                    window.speechSynthesis.cancel();
                }

                u.onend = () => {
                    __clearPlayingBtn();
                };
                u.onerror = (e) => {
                    __clearPlayingBtn();
                    console.warn('[TTS] Web Speech API error:', e);
                };

                window.speechSynthesis.speak(u);
            } catch (e) {
                __clearPlayingBtn();
                console.warn('[TTS] Web Speech API fallback failed:', e);
            }
        }


        

        // Bài học cần khôi phục ở lần khởi tạo (được điền từ get_last_position).
        // Các hàm loadBooksAll/loadLessons sẽ ưu tiên chọn theo đây,
        // sau khi khôi phục xong sẽ xoá đi để thao tác tiếp theo lưu vết bình thường.
        window.__resume = null;

        // ===================================================================
        // ========================  DASHBOARD (Trang chủ)  ==================
        // ===================================================================
        function dashEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
        function dashNum(n) { return Number(n || 0).toLocaleString('vi-VN'); }
        function dashSetText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
        const DASH_MODULE_LABELS = { vocab: 'Từ vựng', flashcard: 'Flashcard', listening: 'Luyện viết', quiz: 'Trắc nghiệm', karaoke: 'Hội thoại' };

        let __dashStaticLoaded = false;
        function initDashboardStatic() {
            if (__dashStaticLoaded) return;
            __dashStaticLoaded = true;
            startDashBanner();
            loadDashRoadmap();
            loadDashShadowing();
        }

        // ---- Shadowing: video được luyện nhiều nhất (list ngang trang chủ) ----
        async function loadDashShadowing() {
            const box = document.getElementById('dash-shadowing-list');
            if (!box) return;
            try {
                const r = await fetch('/api.php?action=get_top_shadowing_videos&limit=10');
                const j = await r.json();
                const list = j.success ? (j.data || []) : [];
                if (!list.length) {
                    document.getElementById('dash-section-shadowing')?.classList.add('hidden');
                    return;
                }
                box.innerHTML = list.map((v, i) => {
                    const th = (v.thumbnail && v.thumbnail.trim())
                        ? v.thumbnail
                        : (v.youtube_id ? `https://img.youtube.com/vi/${v.youtube_id}/hqdefault.jpg` : '');
                    const cover = th
                        ? `<img src="${dashEsc(th)}" loading="lazy" onerror="this.remove();" class="relative z-[1] w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"><div class="absolute inset-0 bg-gradient-to-br from-violet-400 to-violet-600 flex items-center justify-center"><i class="fa-solid fa-headphones-simple text-white/70 text-2xl"></i></div>`
                        : `<div class="w-full h-full bg-gradient-to-br from-violet-400 to-violet-600 flex items-center justify-center"><i class="fa-solid fa-headphones-simple text-white/60 text-2xl"></i></div>`;
                    const hot = i < 3 ? `<span class="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-violet-600/90 text-white text-[10px] font-black backdrop-blur">TOP ${i + 1} 🔥</span>` : '';
                    return `
                    <button onclick="dashOpenShadowing(${v.id})" class="group snap-start shrink-0 w-52 text-left rounded-2xl bg-white ring-1 ring-violet-100 hover:ring-violet-300 hover:shadow-lg hover:-translate-y-0.5 transition-all overflow-hidden">
                        <div class="relative w-full aspect-video overflow-hidden bg-slate-100">
                            ${cover}${hot}
                            <span class="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/25"><span class="w-10 h-10 rounded-full bg-white/90 text-violet-600 flex items-center justify-center text-sm shadow-lg"><i class="fa-solid fa-play ml-0.5"></i></span></span>
                        </div>
                        <div class="p-3">
                            <div class="font-bold text-slate-800 text-[13px] leading-snug line-clamp-2 min-h-[36px]">${dashEsc(v.title_vi || v.title || '')}</div>
                            <div class="flex items-center gap-2 mt-1.5 text-[10px] font-bold text-slate-400">
                                <span><i class="fa-solid fa-headphones mr-0.5"></i>${(v.play_count || 0).toLocaleString('vi-VN')} lượt</span>
                                ${v.hsk_level ? `<span class="px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-500">${dashEsc(v.hsk_level)}</span>` : ''}
                            </div>
                        </div>
                    </button>`;
                }).join('');
            } catch (e) { box.innerHTML = '<div class="text-sm text-slate-400 py-4 w-full text-center">Không tải được video.</div>'; }
        }

        // Mở thẳng video Shadowing từ trang chủ: chuyển tab rồi mở chi tiết
        function dashOpenShadowing(id) {
            switchTab('shadowing');
            // Chờ tab render xong rồi mở video (shadowOpenVideo tự fetch chi tiết theo id)
            setTimeout(() => { if (typeof window.shadowOpenVideo === 'function') window.shadowOpenVideo(id); }, 150);
        }

        // Điểm gọi chính khi vào Trang chủ (idempotent).
        async function loadDashboardData() {
            initDashboardStatic();
            if (!window.__dashRoadmapLoaded) loadDashRoadmap();
            renderDashResume();
            renderDashSrsWidget();
        }

        function recordLearningActivity() {}

        // ---- Tiếp tục học (Resume) ----
        async function renderDashResume() {
            const box = document.getElementById('dash-resume');
            if (!box) return;
            if (!currentUser) {
                box.innerHTML = `<button onclick="" class="w-full text-left text-sm text-white/90 hover:text-white font-medium py-2">Đăng nhập để lưu tiến độ học <i class="fa-solid fa-arrow-right ml-1 text-xs"></i></button>`;
                return;
            }
            try {
                const r = await fetch('/api.php?action=get_last_position');
                const j = await r.json();
                const d = j && j.data;
                if (!d || !d.lesson_id) {
                    box.innerHTML = '<div class="text-sm text-white/80 py-2">Chưa có bài học nào gần đây.</div>';
                    return;
                }
                box.innerHTML = `<button onclick="resumeDashLesson('${dashEsc(d.book_id)}','${dashEsc(d.lesson_id)}','${dashEsc(d.module)}')" class="w-full text-left group block">
                    <div class="rounded-2xl bg-white/15 backdrop-blur border border-white/25 p-4 hover:bg-white/25 transition-colors">
                        <div class="text-[11px] font-black text-white/90 uppercase tracking-wide mb-1">${dashEsc(DASH_MODULE_LABELS[d.module] || 'Bài học')}</div>
                        <div class="font-black text-white text-sm leading-snug mb-3 line-clamp-2">${dashEsc(d.lesson_label || 'Bài học gần đây')}</div>
                        <span class="inline-flex items-center gap-2 text-white font-black text-sm"><span class="w-7 h-7 rounded-full bg-white text-[#F97316] flex items-center justify-center text-xs group-hover:scale-110 transition-transform"><i class="fa-solid fa-play"></i></span> Học tiếp</span>
                    </div></button>`;
            } catch (e) { box.innerHTML = ''; }
        }

        async function resumeDashLesson(bookId, lessonId, module) {
            window.__resume = { book_id: bookId, lesson_id: lessonId };
            const sb = document.getElementById('select-book');
            if (sb) sb.value = bookId;
            if (typeof loadLessons === 'function') await loadLessons(bookId);
            const valid = ['vocab', 'flashcard', 'listening', 'quiz', 'karaoke', 'writing', 'dictation'];
            switchTab(valid.includes(module) ? module : 'vocab');
        }

        // ---- Widget Trạm ôn ký ức (SRS) tại Dashboard ----
        async function renderDashSrsWidget() {
            const dueEl = document.getElementById('dash-srs-due-count');
            const subEl = document.getElementById('dash-srs-subtext');
            if (!dueEl) return;
            try {
                const r = await fetch('/api.php?action=get_lesson_srs_stats&lesson_id=0');
                const j = await r.json();
                if (j && j.success && j.data) {
                    const due = j.data.due_now || 0;
                    const mastered = j.data.mastered || 0;
                    dueEl.textContent = due;
                    if (subEl) {
                        subEl.textContent = due > 0
                            ? `Cần ôn ngay hôm nay · Đã thuộc ${mastered} từ`
                            : `Đã hoàn thành hôm nay · Đã thuộc ${mastered} từ`;
                    }
                }
            } catch (e) {
                if (subEl) subEl.textContent = 'Ôn tập từ vựng đúng thời điểm';
            }
        }

        // ---- Lộ trình giáo trình (bản đồ sách, phân theo loại) ----
        const DASH_BOOK_COLORS = [
            { bg: 'bg-blue-50', icon: 'text-blue-500' },
            { bg: 'bg-amber-50', icon: 'text-amber-500' },
            { bg: 'bg-emerald-50', icon: 'text-emerald-500' },
            { bg: 'bg-purple-50', icon: 'text-purple-500' },
            { bg: 'bg-rose-50', icon: 'text-rose-500' },
            { bg: 'bg-cyan-50', icon: 'text-cyan-500' }
        ];
        // Suy ảnh bìa từ loại giáo trình + số thứ tự trong tên sách.
        // Đương Đại 1-6 -> Daidai{N}.webp (dự phòng Dangdai{N}.webp) · Thời Đại 1-4 -> Shidai{N}.webp
        // Trả về { src, alts: [] } — thử lần lượt src rồi từng alt, cuối cùng fallback icon.
        function dashBookImageSet(book, typeName) {
            const numMatch = String(book.book || '').match(/\d+/);
            const n = numMatch ? numMatch[0] : '';
            const t = (typeName || '') + ' ' + (book.book || '');
            if (!n) return null;
            const imgBase = window.location.hostname.includes('github.io') ? 'data/image_cache/' : '/image/';
            if (/TOCFL/i.test(t)) return { src: `${imgBase}tocfl-${n}.webp?v=3`, alts: [] };
            if (/Đương\s*Đại|當代/i.test(t)) return { src: `${imgBase}Dangdai${n}.webp?v=3`, alts: [`${imgBase}Daidai${n}.webp?v=3`] };
            if (/Thời\s*Đại|時代/i.test(t)) return { src: `${imgBase}Shidai${n}.webp?v=3`, alts: [] };
            return null;
        }
        function dashBookShortName(book) {
            return String(book.book || '').split('|')[0].trim() || String(book.book || '');
        }
        // Thử URL dự phòng (data-alts JSON) trước khi hiện icon fallback.
        function dashBookImgError(img) {
            let alts = [];
            try { alts = JSON.parse(img.getAttribute('data-alts') || '[]'); } catch (e) { alts = []; }
            if (alts.length) {
                const next = alts.shift();
                img.setAttribute('data-alts', JSON.stringify(alts));
                img.src = next;
                return;
            }
            dashBookImgFallback(img);
        }
        function dashBookImgFallback(img) {
            const wrap = img.parentElement;
            if (!wrap) return;
            wrap.classList.add('bg-gradient-to-br', 'from-primary/10', 'to-primary/25', 'flex', 'items-center', 'justify-center');
            img.remove();
            const i = document.createElement('i');
            i.className = 'fa-solid fa-book text-primary/50 text-3xl';
            wrap.appendChild(i);
        }
        // Cache 1 Promise duy nhất cho danh sách loại giáo trình (tránh gọi trùng 3 lần khi tải trang)
        window.getCurriculumsCached = function () {
            if (!window.__curriculumsPromise) {
                window.__curriculumsPromise = fetch('/api.php?action=get_curriculum_types')
                    .then(r => {
                        if (!r.ok) throw new Error('HTTP ' + r.status);
                        return r.json();
                    })
                    .catch(err => {
                        window.__curriculumsPromise = null;
                        throw err;
                    });
            }
            return window.__curriculumsPromise.then(d => Array.isArray(d) ? d.slice() : d);
        };
        // Cache 1 Promise duy nhất cho danh sách giáo trình (tránh gọi trùng khi tải trang)
        window.getBooksCached = function () {
            if (!window.__booksPromise) {
                window.__booksPromise = fetch('/api.php?action=get_books')
                    .then(r => {
                        if (!r.ok) throw new Error('HTTP ' + r.status);
                        return r.json();
                    })
                    .catch(err => {
                        window.__booksPromise = null;
                        throw err;
                    });
            }
            return window.__booksPromise.then(d => Array.isArray(d) ? d.slice() : d);
        };
        async function loadDashRoadmap() {
            const box = document.getElementById('dash-roadmap');
            if (!box) return;
            try {
                let types = null, books = null;
                if (window.HanziOffline && typeof window.HanziOffline.whenReady === 'function') {
                    await window.HanziOffline.whenReady();
                    const b0 = typeof window.HanziOffline.getBundle === 'function' ? window.HanziOffline.getBundle() : null;
                    if (b0 && Array.isArray(b0.curriculums) && b0.curriculums.length && Array.isArray(b0.books) && b0.books.length) {
                        types = b0.curriculums;
                        books = b0.books;
                    }
                }
                if (!types || !books) {
                    try {
                        const [typesData, booksData] = await Promise.all([
                            window.getCurriculumsCached(),
                            window.getBooksCached()
                        ]);
                        types = typesData;
                        books = booksData;
                    } catch (e1) {
                        const [tR2, bR2] = await Promise.all([
                            fetch('/api/curriculums'),
                            fetch('/api/books')
                        ]);
                        types = await tR2.json();
                        books = await bR2.json();
                    }
                }
                if (!Array.isArray(books) || !books.length) {
                    window.__dashRoadmapLoaded = false;
                    box.innerHTML = '<div class="text-sm text-slate-400 py-4 text-center">Chưa có giáo trình.</div>';
                    return;
                }
                window.__dashRoadmapLoaded = true;
                // Nhóm sách theo loại giáo trình, giữ thứ tự types
                const orderedTypes = Array.isArray(types) ? [...types] : [];
                const seen = new Set(orderedTypes.map(t => String(t.id)));
                books.forEach(b => { if (!seen.has(String(b.curriculum_type_id))) { seen.add(String(b.curriculum_type_id)); orderedTypes.push({ id: b.curriculum_type_id, name: 'Khác' }); } });

                let html = '';
                orderedTypes.forEach(t => {
                    const group = books
                        .filter(b => String(b.curriculum_type_id) === String(t.id))
                        .sort((a, b) => parseInt(a.book_id, 10) - parseInt(b.book_id, 10));
                    if (!group.length) return;
                    const typeName = (t.name || '').replace(/^Giáo\s*[Tt]rình\s*/, '');
                    const isTocfl = /TOCFL/i.test(typeName);
                    const headLabel = isTocfl ? 'Từ vựng TOCFL theo Level' : typeName;
                    const countBadge = isTocfl ? '' : `<span class="text-[11px] font-bold text-slate-300">${group.length} cuốn</span>`;
                    html += `<div>
                        <div class="flex items-center gap-2 mb-2.5">
                            <span class="w-1.5 h-4 rounded-full bg-primary"></span>
                            <h4 class="font-black text-slate-700 text-[13px] uppercase tracking-wide">${dashEsc(headLabel)}</h4>
                            ${countBadge}
                        </div>
                        <div class="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">${group.map((b, i) => dashBookCard(b, typeName, i)).join('')}</div>
                    </div>`;
                });
                box.innerHTML = html;
                window.__dashRoadmapLoaded = true;
            } catch (e) {
                box.innerHTML = '<div class="text-sm text-red-400 py-4 text-center">Không tải được giáo trình.</div>';
            }
        }
        function dashBookCard(b, typeName, i) {
            const imgSet = dashBookImageSet(b, typeName);
            const c = DASH_BOOK_COLORS[i % DASH_BOOK_COLORS.length];
            const cover = imgSet
                ? `<img src="${dashEsc(imgSet.src)}" data-alts='${dashEsc(JSON.stringify(imgSet.alts || []))}' alt="${dashEsc(dashBookShortName(b))}" onerror="dashBookImgError(this)" class="w-full h-full object-cover">`
                : `<div class="w-full h-full ${c.bg} flex items-center justify-center"><i class="fa-solid fa-book ${c.icon} text-2xl opacity-70"></i></div>`;
            return `<button onclick="openDashBook(${parseInt(b.book_id, 10)})" class="dash-book group text-left">
                <div class="relative rounded-xl overflow-hidden aspect-[3/4] bg-slate-100 shadow-[0_4px_16px_rgb(0,0,0,0.08)] ring-1 ring-black/5 group-hover:-translate-y-1 group-hover:shadow-[0_12px_28px_rgb(0,0,0,0.16)] transition-all duration-300">
                    ${cover}
                    <span class="absolute inset-0 bg-primary/0 group-hover:bg-primary/10 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100"><span class="w-9 h-9 rounded-full bg-white/90 text-primary flex items-center justify-center shadow-lg"><i class="fa-solid fa-play text-xs"></i></span></span>
                </div>
                <div class="mt-1.5 font-bold text-slate-600 text-[11px] leading-tight text-center line-clamp-1">${dashEsc(dashBookShortName(b))}</div>
            </button>`;
        }

        // Modal danh sách bài học của 1 cuốn sách (tạo động, tái sử dụng)
        function ensureDashBookModal() {
            let m = document.getElementById('dash-book-modal');
            if (m) return m;
            m = document.createElement('div');
            m.id = 'dash-book-modal';
            m.className = 'fixed inset-0 z-[600] hidden items-end sm:items-center justify-center bg-brandNavy/50 p-0 sm:p-4';
            m.innerHTML = `<div class="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[80vh] flex flex-col animate-fade-in">
                <div class="flex items-center justify-between p-5 border-b border-slate-100 shrink-0">
                    <h3 id="dash-book-modal-title" class="font-black text-slate-800 text-lg truncate pr-2">Bài học</h3>
                    <button type="button" aria-label="Đóng hộp thoại chọn sách" onclick="closeDashBookModal()" class="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark text-lg"></i></button>
                </div>
                <div id="dash-book-modal-list" class="p-3 overflow-y-auto"></div>
            </div>`;
            m.addEventListener('click', e => { if (e.target === m) closeDashBookModal(); });
            document.body.appendChild(m);
            return m;
        }
        function closeDashBookModal() {
            const m = document.getElementById('dash-book-modal');
            if (!m) return;
            if (typeof window.uiCloseModal === 'function') {
                window.uiCloseModal(m, () => { m.classList.remove('flex'); });
            } else {
                m.classList.add('hidden'); m.classList.remove('flex');
            }
        }
        async function openDashBook(bookId) {
            const m = ensureDashBookModal();
            const list = document.getElementById('dash-book-modal-list');
            list.innerHTML = '<div class="text-sm text-slate-400 py-6 text-center">Đang tải bài học…</div>';
            if (typeof window.uiCancelCloseModal === 'function') window.uiCancelCloseModal(m);
            m.classList.remove('hidden'); m.classList.add('flex');
            try {
                const r = await fetch(`/api.php?action=get_lessons&book_id=${bookId}`);
                let lessons = await r.json();
                if (!Array.isArray(lessons) || !lessons.length) {
                    list.innerHTML = '<div class="text-sm text-slate-400 py-6 text-center">Cuốn này chưa có bài học.</div>';
                    return;
                }
                lessons.sort((a, b) => String(a.lesson).localeCompare(String(b.lesson), undefined, { numeric: true, sensitivity: 'base' }));
                list.innerHTML = lessons.map(l => `<button onclick="openDashLesson(${bookId},${parseInt(l.lesson_id, 10)},'flashcard')" class="w-full flex items-center gap-3 min-h-[48px] px-3 rounded-xl hover:bg-slate-50 transition-colors text-left group">
                    <span class="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-xs font-black shrink-0"><i class="fa-solid fa-bookmark"></i></span>
                    <span class="flex-1 min-w-0 font-bold text-slate-700 text-sm truncate group-hover:text-primary">${dashEsc(l.lesson)}</span>
                    <span class="text-[11px] font-bold text-slate-400 shrink-0">${(l.vocab_count || 0)} từ</span>
                    <i class="fa-solid fa-chevron-right text-slate-300 text-xs shrink-0 group-hover:text-primary"></i></button>`).join('');
            } catch (e) {
                list.innerHTML = '<div class="text-sm text-red-400 py-6 text-center">Không tải được bài học.</div>';
            }
        }
        // Nhảy tới đúng bài + đúng dòng hội thoại từ 1 liên kết ngoài (context của Từ vựng
        // hoặc Ngữ pháp: "xem trong hội thoại"). Dùng chung hạ tầng với openDashLesson
        // (đổi sách/bài + tải nội dung), sau đó karaoke.php tự đọc window.__tdJumpTarget
        // khi render xong để cuộn + nháy sáng đúng dòng (xem renderKaraokeContent).
        function tdJumpToLesson(bookId, lessonId, contentId, matchText) {
            window.__tdJumpTarget = { contentId: contentId, matchText: matchText || '' };
            if (typeof openDashLesson === 'function') openDashLesson(bookId, lessonId, 'karaoke');
        }
        window.tdJumpToLesson = tdJumpToLesson;
        window.tdJumpFromEl = function (el) {
            if (!el) return;
            const d = el.dataset || {};
            tdJumpToLesson(d.book, d.lesson, d.content, d.line || '');
        };

        async function openDashLesson(bookId, lessonId, module) {
            closeDashBookModal();
            window.__resume = { book_id: bookId, lesson_id: lessonId };
            const sb = document.getElementById('select-book');
            if (sb) sb.value = bookId;
            if (typeof loadLessons === 'function') await loadLessons(bookId);
            const valid = ['vocab', 'flashcard', 'listening', 'quiz', 'karaoke', 'writing', 'dictation'];
            switchTab(valid.includes(module) ? module : 'flashcard');
        }

        // ---- CTA thi thử TOCFL (quick = CAT nhanh, else = CAT đầy đủ) ----
        function startTocflExam(quick) {
            switchTab('tocfl');
            if (!currentUser) return; // switchTab đã hiện popup khoá cho khách
            setTimeout(() => { if (typeof openCatTestSetup === 'function') openCatTestSetup(!!quick); }, 350);
        }

        // ---- Banner slider ----
        let __dashBannerIdx = 0, __dashBannerTimer = null;
        function startDashBanner() {
            const track = document.getElementById('dash-banner-track');
            const dots = document.getElementById('dash-banner-dots');
            if (!track || !dots) return;
            const n = track.children.length;
            if (!n) return;
            dots.innerHTML = '';
            for (let i = 0; i < n; i++) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'dash-dot h-7 px-1 flex items-center justify-center cursor-pointer';
                b.setAttribute('aria-label', 'Banner ' + (i + 1));
                b.innerHTML = '<span class="dash-dot-pill block h-2 rounded-full transition-[width,background-color] w-2 bg-white/50"></span>';
                b.addEventListener('click', () => { goDashBanner(i); restartDashBannerTimer(); });
                dots.appendChild(b);
            }
            goDashBanner(0);
            restartDashBannerTimer();
        }
        function restartDashBannerTimer() {
            const track = document.getElementById('dash-banner-track');
            if (!track) return;
            const n = track.children.length;
            if (__dashBannerTimer) clearInterval(__dashBannerTimer);
            __dashBannerTimer = setInterval(() => {
                if (document.hidden) return;
                const dashView = document.getElementById('view-dashboard');
                if (dashView && dashView.classList.contains('hidden')) return;
                goDashBanner((__dashBannerIdx + 1) % n);
            }, 5500);
        }
        function goDashBanner(i) {
            const track = document.getElementById('dash-banner-track');
            if (!track) return;
            __dashBannerIdx = i;
            track.style.transform = `translateX(-${i * 100}%)`;
            document.querySelectorAll('#dash-banner-dots .dash-dot').forEach((d, idx) => {
                const pill = d.querySelector('.dash-dot-pill');
                if (pill) {
                    pill.className = 'dash-dot-pill block h-2 rounded-full transition-[width,background-color] ' + (idx === i ? 'w-5 bg-white' : 'w-2 bg-white/50');
                }
            });
        }

        async function initLessonResume() {
            window.__resume = null;
            window.__resumeLoading = true;

            // Deep-link từ Quản lý Báo lỗi (nút "Chi tiết"): ?derr_book_id=X&derr_lesson_id=Y
            // ưu tiên hơn vị trí học gần nhất, để admin nhảy thẳng tới đúng bài bị báo lỗi.
            try {
                const derrParams = new URLSearchParams(window.location.search);
                const derrLessonId = derrParams.get('derr_lesson_id');
                if (derrLessonId) {
                    window.__resume = { book_id: derrParams.get('derr_book_id'), lesson_id: derrLessonId };
                    return;
                }

                if (currentUser) {
                    try {
                        const r = await fetch('/api.php?action=get_last_position');
                        const j = await r.json();
                        if (j && j.success && j.data && j.data.lesson_id) window.__resume = j.data;
                    } catch (e) {}
                }
            } finally {
                window.__resumeLoading = false;
            }
            loadBooksAll();
        }

        // Ghi ngầm vị trí học gần nhất (fire-and-forget). Bỏ qua khi đang khôi phục.
        function saveLastPosition() {
            if (!currentUser || window.__resume) return;
            const les = document.getElementById('select-lesson');
            const lessonId = les ? les.value : '';
            if (!lessonId || String(lessonId).startsWith('topic:')) return;
            const activeNavEl = document.querySelector('.nav-item.active');
            const module = activeNavEl ? activeNavEl.id.replace('nav-', '') : (window.currentTab || '');
            if (!['vocab', 'flashcard', 'listening', 'quiz', 'karaoke', 'writing', 'dictation'].includes(module)) return;
            const book = document.getElementById('select-book');
            const curriculumId = book && book.selectedOptions[0] ? book.selectedOptions[0].dataset.curriculum : null;
            const lessonLabel = (les.selectedOptions[0] ? les.selectedOptions[0].text : '') || '';
            fetch('/api.php?action=save_last_position', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    curriculum_id: curriculumId || null,
                    book_id: book ? book.value : null,
                    lesson_id: lessonId,
                    lesson_label: lessonLabel,
                    module: module
                })
            }).catch(() => {});
        }

        // Custom đồng bộ dropdown Giáo trình / Bài học (giữ nguyên <select> gốc để tương thích mọi caller)
        (function initHeaderCustomSelects() {
            const instances = [];
            const valDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
            const idxDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
            const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const formatOptHtml = (txt) => {
                const raw = String(txt || '').trim();
                const bar = raw.indexOf(' | ');
                if (bar > 0) {
                    const left = raw.slice(0, bar).trim();
                    const right = raw.slice(bar + 3).trim();
                    return `<span class="hdr-select-main">${escH(left)}</span><span class="hdr-select-sep">·</span><span class="hdr-select-sub font-tc">${escH(right)}</span>`;
                }
                return escH(raw);
            };
            const closeAll = (except) => {
                let anyOpen = false;
                instances.forEach(inst => {
                    if (inst !== except && inst.isOpen()) inst.close();
                    if (inst.isOpen()) anyOpen = true;
                });
                const hdr = document.getElementById('main-app-header');
                if (hdr && !anyOpen) hdr.classList.remove('header-select-open');
            };
            window.closeAllHeaderSelects = () => closeAll(null);

            function enhanceSelect(selId) {
                const sel = document.getElementById(selId);
                if (!sel || sel._hdrEnhanced) return;
                sel._hdrEnhanced = true;
                const wrap = sel.parentElement;
                if (!wrap) return;
                wrap.classList.add('hdr-select-enhanced');
                sel.tabIndex = -1;
                sel.setAttribute('aria-hidden', 'true');

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'hdr-select-btn';
                btn.setAttribute('aria-haspopup', 'listbox');
                btn.setAttribute('aria-expanded', 'false');
                btn.setAttribute('aria-label', sel.getAttribute('aria-label') || 'Chọn mục');
                btn.innerHTML = `<span class="hdr-select-btn-label"></span><span class="hdr-select-caret-box"><i class="fa-solid fa-chevron-down text-[8px] md:text-[10px]"></i></span>`;
                const labelEl = btn.querySelector('.hdr-select-btn-label');

                const panel = document.createElement('div');
                panel.className = 'hdr-select-panel hidden';
                panel.setAttribute('role', 'listbox');
                panel.innerHTML = `<div class="hdr-select-list"></div>`;
                const listEl = panel.querySelector('.hdr-select-list');

                wrap.appendChild(btn);
                wrap.appendChild(panel);

                let closeTimer = null;
                let syncQueued = false;
                let focusIdx = -1;

                const getSelectedText = () => {
                    const opt = sel.options[sel.selectedIndex] || sel.options[0];
                    return opt ? opt.textContent : '';
                };
                const syncLabel = () => {
                    labelEl.textContent = getSelectedText();
                    const curVal = valDesc.get.call(sel);
                    listEl.querySelectorAll('.hdr-select-opt').forEach(el => {
                        const active = el.dataset.value === curVal;
                        el.classList.toggle('is-selected', active);
                        el.setAttribute('aria-selected', active ? 'true' : 'false');
                        const chk = el.querySelector('.hdr-select-chk');
                        if (chk) chk.style.opacity = active ? '1' : '0';
                    });
                };
                const rebuildList = () => {
                    const hasNonEmpty = Array.from(sel.options).some(o => o.value !== '');
                    let html = '';
                    let groupCount = 0;
                    const appendOpt = (opt) => {
                        if (hasNonEmpty && opt.value === '') return;
                        const active = opt.selected;
                        html += `<button type="button" role="option" class="hdr-select-opt${active ? ' is-selected' : ''}" data-value="${escH(opt.value).replace(/"/g, '&quot;')}" aria-selected="${active ? 'true' : 'false'}"><span class="hdr-select-opt-text">${formatOptHtml(opt.textContent)}</span><i class="hdr-select-chk fa-solid fa-check text-[11px] shrink-0 transition-opacity" style="opacity:${active ? 1 : 0}"></i></button>`;
                    };
                    Array.from(sel.children).forEach(child => {
                        if (child.tagName === 'OPTGROUP') {
                            const opts = Array.from(child.children).filter(c => c.tagName === 'OPTION');
                            if (!opts.length) return;
                            html += `<div class="hdr-select-group${groupCount > 0 ? ' has-divider' : ''}">${escH(child.label || '')}</div>`;
                            groupCount++;
                            opts.forEach(appendOpt);
                        } else if (child.tagName === 'OPTION') {
                            appendOpt(child);
                        }
                    });
                    listEl.innerHTML = html;
                    syncLabel();
                };
                const scheduleSync = () => {
                    if (syncQueued) return;
                    syncQueued = true;
                    queueMicrotask(() => {
                        syncQueued = false;
                        rebuildList();
                    });
                };
                const optionCount = () => Array.from(sel.options).filter(o => o.value !== '').length;
                const isOpen = () => !panel.classList.contains('hidden') && !panel.classList.contains('is-closing');
                const positionPanel = () => {
                    panel.style.left = '';
                    panel.style.right = '';
                    panel.style.transformOrigin = 'top left';
                    const rect = wrap.getBoundingClientRect();
                    const estW = Math.min(Math.max(rect.width, 348), window.innerWidth - 24);
                    if (rect.left + estW > window.innerWidth - 12) {
                        if (rect.right - estW < 12) {
                            panel.style.left = Math.round(12 - rect.left) + 'px';
                        } else {
                            panel.style.right = '0px';
                            panel.style.transformOrigin = 'top right';
                        }
                    } else {
                        panel.style.left = '0px';
                    }
                };
                const open = () => {
                    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
                    closeAll(inst);
                    rebuildList();
                    panel.classList.remove('is-closing', 'hidden');
                    btn.classList.add('is-open');
                    btn.setAttribute('aria-expanded', 'true');
                    const hdr = document.getElementById('main-app-header');
                    if (hdr) hdr.classList.add('header-select-open');
                    positionPanel();
                    const opts = Array.from(listEl.querySelectorAll('.hdr-select-opt'));
                    focusIdx = opts.findIndex(el => el.classList.contains('is-selected'));
                    const selOptEl = opts[focusIdx >= 0 ? focusIdx : 0];
                    if (selOptEl) selOptEl.scrollIntoView({ block: 'nearest' });
                };
                const close = (restoreFocus) => {
                    if (panel.classList.contains('hidden')) return;
                    btn.classList.remove('is-open');
                    btn.setAttribute('aria-expanded', 'false');
                    panel.classList.add('is-closing');
                    if (closeTimer) clearTimeout(closeTimer);
                    closeTimer = setTimeout(() => {
                        panel.classList.add('hidden');
                        panel.classList.remove('is-closing');
                        closeTimer = null;
                        if (!instances.some(i => i.isOpen())) {
                            const hdr = document.getElementById('main-app-header');
                            if (hdr) hdr.classList.remove('header-select-open');
                        }
                    }, 145);
                    if (restoreFocus) btn.focus({ preventScroll: true });
                };

                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (isOpen()) close(false);
                    else open();
                });
                btn.addEventListener('keydown', (e) => {
                    const opts = Array.from(listEl.querySelectorAll('.hdr-select-opt'));
                    if (e.key === 'Escape' && isOpen()) {
                        e.preventDefault();
                        close(true);
                    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault();
                        if (!isOpen()) { open(); return; }
                        if (!opts.length) return;
                        opts.forEach(o => o.classList.remove('is-focused'));
                        focusIdx = e.key === 'ArrowDown'
                            ? (focusIdx + 1) % opts.length
                            : (focusIdx - 1 + opts.length) % opts.length;
                        opts[focusIdx].classList.add('is-focused');
                        opts[focusIdx].scrollIntoView({ block: 'nearest' });
                    } else if ((e.key === 'Enter' || e.key === ' ') && isOpen()) {
                        const target = opts[focusIdx];
                        if (target) {
                            e.preventDefault();
                            target.click();
                        }
                    } else if (e.key === 'Tab' && isOpen()) {
                        close(false);
                    }
                });
                listEl.addEventListener('click', (e) => {
                    const optEl = e.target.closest('.hdr-select-opt');
                    if (!optEl) return;
                    const newVal = optEl.dataset.value;
                    const changed = valDesc.get.call(sel) !== newVal;
                    valDesc.set.call(sel, newVal);
                    syncLabel();
                    if (selId === 'select-book' && newVal) {
                        close(false);
                        if (changed) {
                            window.__autoOpenLessonSeq = (window.__loadLessonsSeq || 0) + 1;
                            sel.dispatchEvent(new Event('change', { bubbles: true }));
                        } else {
                            setTimeout(() => window.openHeaderSelect && window.openHeaderSelect('select-lesson', 2), 155);
                        }
                        return;
                    }
                    close(true);
                    if (changed) sel.dispatchEvent(new Event('change', { bubbles: true }));
                });

                Object.defineProperty(sel, 'value', {
                    configurable: true,
                    get() { return valDesc.get.call(this); },
                    set(v) { valDesc.set.call(this, v); syncLabel(); }
                });
                Object.defineProperty(sel, 'selectedIndex', {
                    configurable: true,
                    get() { return idxDesc.get.call(this); },
                    set(i) { idxDesc.set.call(this, i); syncLabel(); }
                });
                sel.addEventListener('change', syncLabel);
                new MutationObserver(scheduleSync).observe(sel, { childList: true, subtree: true, characterData: true });
                rebuildList();

                const inst = { id: selId, open, isOpen, close, wrap, optionCount };
                instances.push(inst);
            }

            window.openHeaderSelect = (selId, minOptions) => {
                const inst = instances.find(i => i.id === selId);
                if (inst && inst.optionCount() >= (minOptions || 1)) inst.open();
            };

            ['select-book', 'select-lesson'].forEach(enhanceSelect);
            document.addEventListener('click', (e) => {
                if (!instances.some(i => i.isOpen())) return;
                if (!instances.some(i => i.wrap.contains(e.target))) closeAll(null);
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && instances.some(i => i.isOpen())) closeAll(null);
            });
        })();

        // Gộp "loại giáo trình" + "giáo trình" thành 1 dropdown duy nhất (nhóm theo optgroup).
        async function loadBooksAll() {
            if (window.__resumeLoading || window.__loadingBooksAll) return;
            window.__loadingBooksAll = true;

            try {

                const [types, books] = await Promise.all([
                    window.getCurriculumsCached(),
                    window.getBooksCached()
                ]);

                const select = document.getElementById('select-book');

                select.innerHTML = '<option value="">-- Giáo trình --</option>';

                types.forEach(t => {

                    const groupBooks = books
                        .filter(b => String(b.curriculum_type_id) === String(t.id))
                        .sort((a, b) => parseInt(a.book_id, 10) - parseInt(b.book_id, 10));

                    if (groupBooks.length === 0) return;

                    const group = document.createElement('optgroup');

                    group.label = t.name.replace(/^Giáo [Tt]rình\s*/, '');

                    groupBooks.forEach(b => {

                        const opt = document.createElement('option');

                        opt.value = b.book_id;

                        opt.textContent = b.book;

                        opt.dataset.curriculum = t.id;

                        group.appendChild(opt);

                    });

                    select.appendChild(group);

                });

                if (books.length > 0) {

                    let pick = books[0].book_id;

                    if (window.__resume && window.__resume.book_id && books.some(b => String(b.book_id) === String(window.__resume.book_id))) pick = window.__resume.book_id;

                    select.value = pick;

                    loadLessons(pick); // Ưu tiên khôi phục bài cũ, nếu không thì tải giáo trình đầu tiên

                }

            } catch (err) {} finally {
                window.__loadingBooksAll = false;
            }

        }



        async function loadLessons(bookId) {

            if (!bookId) return;
            const mySeq = (window.__loadLessonsSeq = (window.__loadLessonsSeq || 0) + 1);

            // Tự động kích hoạt nạp trước mô-đun giáo trình ngoại tuyến ngầm (chờ IDB hydrate xong để tránh tải lại 8MB)
            (async () => {
                try {
                    const bNum = parseInt(bookId, 10);
                    let curId = 1;
                    if (bNum >= 7 && bNum <= 10) curId = 2;
                    else if (bNum >= 11) curId = 3;
                    localStorage.setItem('hanzi_last_curriculum', String(curId));
                    if (window.HanziOffline) {
                        if (typeof window.HanziOffline.whenReady === 'function') {
                            await window.HanziOffline.whenReady();
                        }
                        if (typeof window.HanziOffline.isCurriculumDownloaded === 'function' && !window.HanziOffline.isCurriculumDownloaded(curId)) {
                            window.HanziOffline.syncCurriculum(curId).catch(() => {});
                        }
                    }
                } catch(e) {}
            })();

            if (bookId === '__topics__') {

                try {

                    const res = await fetch('/api.php?action=get_lesson_topics');

                    let topics = await res.json();
                    if (mySeq !== window.__loadLessonsSeq) return;

                    if (!Array.isArray(topics)) topics = [];

                    const topicSeed = ['Kiến trúc', 'Âm nhạc', 'Sở thích', 'Nghiên cứu khoa học', 'Không gian', 'Thể thao', 'Trao đổi thảo luận', 'Vận chuyển hàng không', 'Toán học', 'Sở thích và quyết định', 'Ngôn ngữ'];

                    const names = Array.from(new Set([...topics.map(t => (t && t.topic) ? t.topic : t).filter(Boolean), ...topicSeed]));

                    names.sort((a, b) => a.localeCompare(b, 'vi'));

                    const select = document.getElementById('select-lesson');

                    select.innerHTML = '<option value="">-- Chủ đề --</option>';

                    names.forEach(name => select.innerHTML += `<option value="topic:${name}">${name}</option>`);

                } catch (err) {}

                return;

            }

            try {

                const res = await fetch(`/api.php?action=get_lessons&book_id=${bookId}`);

                let lessons = await res.json();
                if (mySeq !== window.__loadLessonsSeq) return;

                

                lessons.sort((a, b) => a.lesson.localeCompare(b.lesson, undefined, { numeric: true, sensitivity: 'base' }));



                const select = document.getElementById('select-lesson');

                select.innerHTML = '<option value="">-- Bài --</option>';

                lessons.forEach(l => select.innerHTML += `<option value="${l.lesson_id}">${l.lesson}</option>`);



                if(lessons.length > 0) {

                    let pick = lessons[0].lesson_id;

                    if (window.__resume && window.__resume.lesson_id && lessons.some(l => String(l.lesson_id) === String(window.__resume.lesson_id))) pick = window.__resume.lesson_id;

                    const wasResuming = !!(window.__resume && window.__resume.lesson_id);

                    select.value = pick;

                    loadVocabulariesAndContent(pick);

                    if (wasResuming) window.__resume = null; // Đã khôi phục xong -> lưu vết bình thường từ đây

                    if (window.__autoOpenLessonSeq === mySeq) {
                        window.__autoOpenLessonSeq = 0;
                        setTimeout(() => window.openHeaderSelect && window.openHeaderSelect('select-lesson', 2), 155);
                    }

                } else if (window.__autoOpenLessonSeq === mySeq) {
                    window.__autoOpenLessonSeq = 0;
                }

            } catch (err) {
                if (window.__autoOpenLessonSeq === mySeq) window.__autoOpenLessonSeq = 0;
            }

        }



        function refreshActiveLessonView() {
            const activeNavEl = document.querySelector('.nav-item.active') || document.querySelector('.mnav-item.active');
            const activeNav = activeNavEl ? (activeNavEl.id ? activeNavEl.id.replace('nav-', '') : (activeNavEl.dataset.mnav || '')) : (window.currentTab || '');

            if (activeNav === 'vocab') {
                if (typeof renderVocabList === 'function') renderVocabList();
            } else if (activeNav === 'karaoke') {
                if (typeof renderKaraokeContent === 'function') renderKaraokeContent(0);
            } else if (activeNav === 'flashcard') {
                if (typeof initFlashcard === 'function') initFlashcard();
            } else if (activeNav === 'quiz') {
                if (typeof initQuiz === 'function') initQuiz();
            } else if (activeNav === 'writing') {
                if (typeof initWritingStudio === 'function') initWritingStudio();
            } else if (activeNav === 'listening') {
                if (typeof initWriting === 'function') initWriting();
            } else if (activeNav === 'dictation') {
                if (typeof initDictationTab === 'function') initDictationTab();
            }
        }

                // Bộ tải trước bài học liền kề (Adjacent Lesson Pre-fetch N+1 / N-1)
        const __prefetchedLessons = new Set();
        function prefetchAdjacentLessons(currentLessonId) {
            if (!currentLessonId || (typeof currentLessonId === 'string' && currentLessonId.startsWith('topic:'))) return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;

            const lessonSelect = document.getElementById('select-lesson');
            if (!lessonSelect || !lessonSelect.options || lessonSelect.options.length <= 1) return;

            let currentIdx = lessonSelect.selectedIndex;
            if (currentIdx <= 0) {
                for (let i = 1; i < lessonSelect.options.length; i++) {
                    if (String(lessonSelect.options[i].value) === String(currentLessonId)) {
                        currentIdx = i;
                        break;
                    }
                }
            }
            if (currentIdx <= 0) return;

            const targetIds = [];
            // Ưu tiên nạp trước bài N+1
            if (currentIdx + 1 < lessonSelect.options.length) {
                const nextVal = lessonSelect.options[currentIdx + 1].value;
                if (nextVal && !nextVal.startsWith('topic:')) targetIds.push(nextVal);
            }
            // Nạp trước bài N-1 (nếu có)
            if (currentIdx - 1 >= 1) {
                const prevVal = lessonSelect.options[currentIdx - 1].value;
                if (prevVal && !prevVal.startsWith('topic:')) targetIds.push(prevVal);
            }

            const fetchSingleLesson = async (lId) => {
                if (!lId || __prefetchedLessons.has(String(lId))) return;
                __prefetchedLessons.add(String(lId));

                window._vocabCache = window._vocabCache || {};
                window._lessonContentsCache = window._lessonContentsCache || {};

                // Nếu đã có trong RAM cache hoặc offline bundle thì không cần tải lại
                if (window._vocabCache[lId] && window._lessonContentsCache[lId]) return;

                try {
                    const promises = [];
                    if (!window._vocabCache[lId]) {
                        promises.push(
                            fetch(`/api.php?action=get_vocabularies&lesson_id=${lId}`, { priority: 'low' })
                                .then(r => r.json())
                                .then(data => {
                                    if (Array.isArray(data) && data.length > 0) {
                                        window._vocabCache[lId] = data;
                                        if (typeof preloadAudio === 'function') {
                                            const urls = data.slice(0, 6).map(v => (v && v.hanzi) ? ttsLocalPath(v.hanzi) : null).filter(Boolean);
                                            preloadAudio(urls);
                                        }
                                    }
                                })
                                .catch(() => {})
                        );
                    }
                    if (!window._lessonContentsCache[lId]) {
                        promises.push(
                            fetch(`/api.php?action=get_lesson_contents&lesson_id=${lId}`, { priority: 'low' })
                                .then(r => r.json())
                                .then(data => {
                                    if (data && data.success && Array.isArray(data.data)) {
                                        window._lessonContentsCache[lId] = data.data;
                                    }
                                })
                                .catch(() => {})
                        );
                    }
                    await Promise.all(promises);
                } catch (e) {}
            };

            const trigger = () => {
                targetIds.forEach((id, idx) => {
                    setTimeout(() => {
                        if ('requestIdleCallback' in window) {
                            requestIdleCallback(() => fetchSingleLesson(id), { timeout: 3500 });
                        } else {
                            fetchSingleLesson(id);
                        }
                    }, idx * 400);
                });
            };

            if ('requestIdleCallback' in window) {
                requestIdleCallback(trigger, { timeout: 2000 });
            } else {
                setTimeout(trigger, 1000);
            }
        }

        async function loadVocabulariesAndContent(lessonId) {
            if (!lessonId) return;
            const mySeq = (window.__loadVocabSeq = (window.__loadVocabSeq || 0) + 1);

            window.currentLessonId = parseInt(lessonId);
            window.__lastLoadedLessonId = String(lessonId);
            window.__vocabLoadDone = false;
            if (typeof saveLastPosition === 'function' && !window.__resume) saveLastPosition();
            window.__resetFlashcardSession = true;
            window.__resetQuizSession = true;
            window.__flashcardLessonId = null;
            window.__quizLessonId = null;
            window.__isCustomVocabActive = false;
            window.__isNotebookFlashcard = false;
            window.__customFlashcardList = null;
            window.dispatchEvent(new CustomEvent('lessonChanged', { detail: { lessonId } }));

            isSrsMode = false;
            if (typeof currentKaraokeIdx !== 'undefined') currentKaraokeIdx = 0;
            if (typeof dictContentIdx !== 'undefined') dictContentIdx = 0;

            if (typeof lessonId === 'string' && lessonId.startsWith('topic:')) {
                const topic = lessonId.slice('topic:'.length);
                try {
                    const resLessons = await fetch(`/api.php?action=get_lessons_by_topic&topic=${encodeURIComponent(topic)}`);
                    const topicLessons = await resLessons.json();
                    const vocabLists = await Promise.all((Array.isArray(topicLessons) ? topicLessons : []).map(l =>
                        fetch(`/api.php?action=get_vocabularies&lesson_id=${l.lesson_id}`).then(r => r.json()).catch(() => [])
                    ));
                    if (mySeq !== window.__loadVocabSeq) return;
                    vocabData = vocabLists.flat().filter(Boolean);
                } catch (err) { vocabData = []; }

                filteredVocabData = [...vocabData];
                if (typeof preloadLessonAudio === 'function') preloadLessonAudio(vocabData);
                rawKaraokeData = [];
                window.rawKaraokeData = [];
                window._dictLoadedLessonId = String(lessonId);

                refreshActiveLessonView();
                return;
            }

            // 1. Kiểm tra RAM cache hoặc Offline Bundle để hiển thị tức thì (0ms) không cần chờ mạng
            window._vocabCache = window._vocabCache || {};
            window._lessonContentsCache = window._lessonContentsCache || {};

            let instantVocab = window._vocabCache[lessonId] || null;
            let instantDiag = window._lessonContentsCache[lessonId] || null;

            if (!instantVocab || !instantDiag) {
                try {
                    if (window.HanziOffline && typeof window.HanziOffline.getBundle === 'function') {
                        if (!window.HanziOffline.getBundle() && typeof window.HanziOffline.whenReady === 'function') {
                            await window.HanziOffline.whenReady();
                            if (mySeq !== window.__loadVocabSeq) return;
                        }
                        const bundle = window.HanziOffline.getBundle();
                        if (bundle) {
                            if (!instantVocab && bundle.lesson_vocab && bundle.lesson_vocab[lessonId]) {
                                instantVocab = bundle.lesson_vocab[lessonId];
                                window._vocabCache[lessonId] = instantVocab;
                            }
                            if (!instantDiag && bundle.lesson_contents && bundle.lesson_contents[lessonId]) {
                                instantDiag = bundle.lesson_contents[lessonId];
                                window._lessonContentsCache[lessonId] = instantDiag;
                            }
                        }
                    }
                } catch(e) {}
            }

            let hadInstant = false;
            const prevVocabSnap = (Array.isArray(instantVocab) && instantVocab.length > 0) ? JSON.stringify(instantVocab) : null;
            const prevDiagSnap = (instantDiag && Array.isArray(instantDiag) && instantDiag.length > 0) ? JSON.stringify(instantDiag) : '[]';
            if (Array.isArray(instantVocab) && instantVocab.length > 0) {
                vocabData = instantVocab;
                filteredVocabData = [...vocabData];
                if (typeof preloadLessonAudio === 'function') preloadLessonAudio(vocabData);
                window._dictLoadedLessonId = String(lessonId);
                hadInstant = true;
            }
            if (instantDiag && Array.isArray(instantDiag) && instantDiag.length > 0) {
                rawKaraokeData = instantDiag;
                window.rawKaraokeData = rawKaraokeData;
                window._karaokeLoadedLessonId = String(lessonId);
                if (window.currentTab === 'karaoke') hadInstant = true;
            } else {
                rawKaraokeData = [];
                window.rawKaraokeData = [];
                window._karaokeLoadedLessonId = String(lessonId);
            }

            // Hiển thị ngay lập tức không giật nháy nếu đã có sẵn trong cache/offline
            if (hadInstant) {
                window.__vocabLoadDone = true;
                refreshActiveLessonView();
            } else {
                // Phản hồi tức thì: hiển thị khung chờ nhẹ để người dùng biết app đang tải
                const vList = document.getElementById('vocab-list-container');
                if (vList && (!vocabData || vocabData.length === 0)) {
                    vList.innerHTML = `<div class="p-8 text-center text-slate-400 animate-pulse"><i class="fa-solid fa-circle-notch fa-spin text-2xl text-primary mb-2"></i><p class="text-xs font-semibold">Đang tải bài học...</p></div>`;
                }
            }

            // 2. Tải/đồng bộ từ mạng ngầm để cập nhật dữ liệu mới nhất mà không giật nháy màn hình
            try {
                const [vocabJson, diagJson] = await Promise.all([
                    fetch(`/api.php?action=get_vocabularies&lesson_id=${lessonId}`).then(r => r.json()).catch(() => null),
                    fetch(`/api.php?action=get_lesson_contents&lesson_id=${lessonId}`).then(r => r.json()).catch(() => null)
                ]);
                if (mySeq !== window.__loadVocabSeq) return;
                let dataChanged = false;
                if (Array.isArray(vocabJson) && vocabJson.length > 0) {
                    const nextVocabSnap = JSON.stringify(vocabJson);
                    if (nextVocabSnap !== prevVocabSnap) {
                        vocabData = vocabJson;
                        filteredVocabData = [...vocabData];
                        window._vocabCache[lessonId] = vocabData;
                        if (typeof preloadLessonAudio === 'function') preloadLessonAudio(vocabData);
                        window._dictLoadedLessonId = String(lessonId);
                        dataChanged = true;
                    }
                } else if (!instantVocab) {
                    // Tránh giữ nhầm từ vựng bài cũ khi bài mới lỗi mạng/chưa có dữ liệu offline
                    vocabData = [];
                    filteredVocabData = [];
                }
                if (diagJson && diagJson.success) {
                    const nextDiag = (Array.isArray(diagJson.data) && diagJson.data.length > 0) ? diagJson.data : [];
                    const nextDiagSnap = JSON.stringify(nextDiag);
                    if (nextDiagSnap !== prevDiagSnap) {
                        rawKaraokeData = nextDiag;
                        window.rawKaraokeData = rawKaraokeData;
                        window._lessonContentsCache[lessonId] = nextDiag;
                        window._karaokeLoadedLessonId = String(lessonId);
                        dataChanged = true;
                    }
                }
                window.__vocabLoadDone = true;
                if (!hadInstant || dataChanged) {
                    refreshActiveLessonView();
                }
            } catch (err) {
                window.__vocabLoadDone = true;
                if (!instantVocab) { vocabData = []; filteredVocabData = []; }
                if (!instantDiag) { rawKaraokeData = []; window.rawKaraokeData = []; }
                if (!hadInstant) {
                    refreshActiveLessonView();
                }
            }

            // 3. Tự động nạp trước bài học kế tiếp (Adjacent Lesson Pre-fetch N+1) để chuyển bài 0ms
            if (typeof prefetchAdjacentLessons === 'function') {
                prefetchAdjacentLessons(lessonId);
            }
        }

        // ================= HỆ THỐNG TRACKING HÀNH VI USER (PER-VIEW TRACKING) =================

        (function() {

            const API_TRACKING_URL = '/api_tracking.php?action=LOG_EVENT';

            

            function getVisitorId() {

                let vid = localStorage.getItem('td_visitor_id');

                if (!vid) {

                    vid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {

                        const r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);

                        return v.toString(16);

                    });

                    localStorage.setItem('td_visitor_id', vid);

                }

                return vid;

            }



            function getUserId() {

                try {

                    const userStr = localStorage.getItem('td_user');

                    if (userStr) {

                        const user = JSON.parse(userStr);

                        return user.id || null;

                    }

                } catch (e) {}

                return null;

            }



            function logEvent(eventType, eventData = {}) {

                const urlParams = new URLSearchParams(window.location.search);

                const payload = {

                    visitor_id: getVisitorId(),

                    user_id: getUserId(),

                    event_type: eventType,

                    event_data: eventData,

                    device_info: navigator.userAgent,

                    referrer: document.referrer || '',

                    landing_page: window.location.pathname,

                    utm_source: urlParams.get('utm_source') || '',

                    utm_medium: urlParams.get('utm_medium') || '',

                    utm_campaign: urlParams.get('utm_campaign') || ''

                };



                if (typeof navigator !== 'undefined' && !navigator.onLine) return;

                fetch(API_TRACKING_URL, {

                    method: 'POST',

                    keepalive: true, 

                    headers: { 'Content-Type': 'application/json' },

                    body: JSON.stringify(payload)

                }).catch(err => console.warn('Tracking error:', err));

            }



            // 1. Ghi nhận Page View ban đầu

            window.addEventListener('DOMContentLoaded', () => {

                logEvent('page_view', { 

                    url: window.location.href, 

                    path: window.location.pathname 

                });

            });





            document.addEventListener('change', (e) => {

                if (e.target && e.target.id === 'select-lesson') {

                    if (e.target.value) {

                        const lessonName = e.target.options[e.target.selectedIndex].text;

                        logEvent('lesson_click', { lesson_id: e.target.value, lesson_name: lessonName });

                    }

                }

            });



            // 3. Ghi nhận Click tính năng

            document.addEventListener('click', (e) => {

                const navItem = e.target.closest('.nav-item');

                if (navItem) {

                    const tabName = navItem.innerText.trim();

                    logEvent('feature_click', { feature_name: tabName });

                }

                

                const startBtn = e.target.closest('button[onclick^="startSrsReview"]');

                if (startBtn) {

                    logEvent('start_srs_review', { button_text: startBtn.innerText.trim() });

                }

            });



            // 4. Ghi nhận Thời gian Online

            let viewStartTime = Date.now();

            let currentTrackedPath = window.location.pathname;

            let timeLoggedForCurrentView = false;

            let hiddenStartTime = 0;



            function logCurrentViewTime(isFinalExit = false) {

                if (timeLoggedForCurrentView) return;

                

                let now = Date.now();

                if (document.visibilityState === 'hidden' && hiddenStartTime > 0) {

                    now = hiddenStartTime; 

                }



                const durationSec = Math.round((now - viewStartTime) / 1000);

                

                if (durationSec > 2) {

                    logEvent('time_online', { 

                        duration_seconds: durationSec, 

                        path: currentTrackedPath,

                        is_final: isFinalExit

                    });

                }

                timeLoggedForCurrentView = true;

            }



            const originalPushState = history.pushState;

            history.pushState = function(state, title, url) {

                logCurrentViewTime(false); 

                

                const result = originalPushState.apply(history, arguments);

                

                currentTrackedPath = window.location.pathname;

                viewStartTime = Date.now();

                timeLoggedForCurrentView = false;

                hiddenStartTime = 0; 

                

                return result;

            };



            const originalReplaceState = history.replaceState;

            history.replaceState = function(state, title, url) {

                const result = originalReplaceState.apply(history, arguments);

                currentTrackedPath = window.location.pathname; 

                return result;

            };



            window.addEventListener('popstate', () => {

                logCurrentViewTime(false);

                currentTrackedPath = window.location.pathname;

                viewStartTime = Date.now();

                timeLoggedForCurrentView = false;

                hiddenStartTime = 0;

            });



            window.addEventListener('pagehide', () => logCurrentViewTime(true));

            window.addEventListener('beforeunload', () => logCurrentViewTime(true));



            document.addEventListener('visibilitychange', () => {

                if (document.visibilityState === 'hidden') {

                    hiddenStartTime = Date.now();

                } else if (document.visibilityState === 'visible') {

                    if (hiddenStartTime > 0) {

                        const hiddenDuration = Date.now() - hiddenStartTime;

                        viewStartTime += hiddenDuration; 

                        hiddenStartTime = 0;

                    }

                }

            });

        })();

        // ================= KẾT THÚC TRACKING =================

;

(function() {
        window.__isStandaloneApp = function() {
            return window.matchMedia('(display-mode: standalone)').matches
                || window.navigator.standalone === true
                || !!(window.chrome && window.chrome.webview)
                || /HanziDiaryDesktop/i.test(navigator.userAgent || '');
        };
        const isStandalone = window.__isStandaloneApp();

        // Chuẩn nét Phồn thể Bộ Giáo dục Đài Loan (MOE), đặt thẳng trong HTML để luôn có hiệu lực ngay cả khi SW cũ chưa đổi
        function ensureTwStrokeLoader() {
            if (typeof HanziWriter === 'undefined' || !HanziWriter.create || HanziWriter.__twPatched) return;
            const origCreate = HanziWriter.create.bind(HanziWriter);
            const memCache = new Map();
            function twCharDataLoader(char, onComplete, onError) {
                const c = String(char || '').trim();
                if (!c) { if (onError) onError(); return; }
                const isSimp = document.documentElement.getAttribute('data-charmode') === 'simplified';
                const key = (isSimp ? 'sc:' : 'tc:') + c;
                if (memCache.has(key)) { onComplete(memCache.get(key)); return; }
                const cdnUrl = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/' + encodeURIComponent(c) + '.json';
                const primaryUrl = isSimp ? cdnUrl : ('/hanzi-tw/' + encodeURIComponent(c) + '.json');
                fetch(primaryUrl)
                    .then(r => r.ok ? r.json() : Promise.reject(r.status))
                    .then(d => { memCache.set(key, d); onComplete(d); })
                    .catch(() => {
                        if (isSimp) { if (onError) onError(); return; }
                        fetch(cdnUrl)
                            .then(r => r.ok ? r.json() : Promise.reject(r.status))
                            .then(d => { memCache.set(key, d); onComplete(d); })
                            .catch(() => { if (onError) onError(); });
                    });
            }
            const themedWriters = window.__themedHanziWriters || (window.__themedHanziWriters = []);
            window.syncHanziWritersTheme = function (isDark) {
                for (let i = themedWriters.length - 1; i >= 0; i--) {
                    const item = themedWriters[i];
                    if (!item || !item.el || !item.el.isConnected) {
                        themedWriters.splice(i, 1);
                        continue;
                    }
                    const palette = isDark ? item.themeColors.dark : item.themeColors.light;
                    if (!palette) continue;
                    Object.keys(palette).forEach(function (key) {
                        try {
                            if (typeof item.writer.updateColor === 'function') {
                                item.writer.updateColor(key, palette[key], { duration: 0 });
                            }
                        } catch (e) {}
                    });
                }
            };
            HanziWriter.create = function (target, char, opts) {
                const rawOpts = Object.assign({}, opts || {});
                const themeColors = rawOpts.themeColors;
                if (themeColors) delete rawOpts.themeColors;
                const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
                const palette = themeColors ? (isDark ? themeColors.dark : themeColors.light) : null;
                const merged = Object.assign({ charDataLoader: twCharDataLoader }, rawOpts, palette || {});
                const writer = origCreate(target, char, merged);
                if (themeColors && writer) {
                    const el = typeof target === 'string' ? document.getElementById(target) : target;
                    if (el) themedWriters.push({ el: el, writer: writer, themeColors: themeColors });
                }
                return writer;
            };
            HanziWriter.__twPatched = true;
        }
        ensureTwStrokeLoader();
        document.addEventListener('DOMContentLoaded', ensureTwStrokeLoader);

        if ('serviceWorker' in navigator) {
            const appVer = window.CURRENT_APP_VER || '';
            const hadController = !!navigator.serviceWorker.controller;
            const isStaleBundle = () => appVer && window.HanziOffline && window.HanziOffline.version && window.HanziOffline.version !== appVer;
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                console.log('[PWA] Service Worker controller changed');
                const reloadKey = 'sw_reloaded_' + appVer;
                if (hadController && isStaleBundle() && !sessionStorage.getItem(reloadKey)) {
                    try { sessionStorage.setItem(reloadKey, '1'); } catch (e) {}
                    window.location.reload();
                }
            });

            window.addEventListener('load', () => {
                ensureTwStrokeLoader();
                const isGh = window.location.hostname.includes('github.io');
                const swUrl = isGh ? 'sw.js?v=3.1.41' : '/sw.js?v=3.1.41';
                const swScope = isGh ? './' : '/';
                navigator.serviceWorker.register(swUrl, { scope: swScope })
                    .then((reg) => {
                        console.log('[PWA] Service Worker registered:', reg.scope);
                        const scheduleUpdate = () => { try { reg.update(); } catch (e) {} };
                        if (isStaleBundle()) {
                            scheduleUpdate();
                        } else if ('requestIdleCallback' in window) {
                            requestIdleCallback(scheduleUpdate, { timeout: 5000 });
                        } else {
                            setTimeout(scheduleUpdate, 3000);
                        }
                    })
                    .catch((err) => {
                        console.warn('[PWA] Service Worker registration failed:', err);
                    });
            });
        }


        function updateInstallUi() {
            if (!isStandalone) {
                const sidebarBtn = document.getElementById('pwa-sidebar-install');
                if (sidebarBtn) sidebarBtn.classList.remove('hidden');

                if (!sessionStorage.getItem('pwa_banner_dismissed')) {
                    const banner = document.getElementById('pwa-install-banner');
                    if (banner) banner.classList.remove('hidden');
                }
            }
        }

        if (window.deferredPrompt) {
            updateInstallUi();
        }

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            window.deferredPrompt = e;
            updateInstallUi();
        });

        window.addEventListener('pwa-deferred-prompt-ready', () => {
            updateInstallUi();
        });

        window.addEventListener('appinstalled', () => {
            console.log('[PWA] App successfully installed!');
            window.deferredPrompt = null;
            const banner = document.getElementById('pwa-install-banner');
            if (banner) banner.classList.add('hidden');
            const sidebarBtn = document.getElementById('pwa-sidebar-install');
            if (sidebarBtn) sidebarBtn.classList.add('hidden');
            const modal = document.getElementById('pwa-guide-modal');
            if (modal) modal.classList.add('hidden');
        });

        window.renderPwaGuide = function(platform) {
            const body = document.getElementById('pwa-guide-body');
            const tabIos = document.getElementById('pwa-tab-ios');
            const tabAndroid = document.getElementById('pwa-tab-android');
            if (!body) return;

            if (platform === 'ios') {
                if (tabIos) {
                    tabIos.className = "px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer bg-[#027AB3] text-white shadow-sm";
                }
                if (tabAndroid) {
                    tabAndroid.className = "px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer bg-slate-100 text-slate-600 hover:bg-slate-200";
                }
                body.innerHTML = `
                    <div class="flex items-start gap-2.5">
                        <span class="font-bold text-[#027AB3]">Bước 1:</span>
                        <span>Nhấn nút <b>Chia sẻ</b> (biểu tượng <i class="fa-solid fa-arrow-up-from-bracket"></i>) ở thanh dưới cùng Safari.</span>
                    </div>
                    <div class="flex items-start gap-2.5">
                        <span class="font-bold text-[#027AB3]">Bước 2:</span>
                        <span>Cuộn xuống chọn <b>"Thêm vào MH chính"</b> (Add to Home Screen).</span>
                    </div>
                    <div class="flex items-start gap-2.5">
                        <span class="font-bold text-[#027AB3]">Bước 3:</span>
                        <span>Nhấn <b>Thêm</b> ở góc trên bên phải.</span>
                    </div>
                `;
            } else {
                if (tabAndroid) {
                    tabAndroid.className = "px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer bg-[#027AB3] text-white shadow-sm";
                }
                if (tabIos) {
                    tabIos.className = "px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer bg-slate-100 text-slate-600 hover:bg-slate-200";
                }
                body.innerHTML = `
                    <div class="flex items-start gap-2.5">
                        <span class="font-bold text-[#027AB3]">Bước 1:</span>
                        <span>Nhấn vào menu <b>3 chấm</b> (<i class="fa-solid fa-ellipsis-vertical"></i>) ở góc trên bên phải trình duyệt.</span>
                    </div>
                    <div class="flex items-start gap-2.5">
                        <span class="font-bold text-[#027AB3]">Bước 2:</span>
                        <span>Chọn <b>"Cài đặt ứng dụng"</b> hoặc <b>"Thêm vào màn hình chính"</b>.</span>
                    </div>
                    <div class="flex items-start gap-2.5">
                        <span class="font-bold text-[#027AB3]">Bước 3:</span>
                        <span>Xác nhận <b>Cài đặt</b> để tạo icon ứng dụng.</span>
                    </div>
                `;
            }
        };

        window.switchPwaGuide = function(platform) {
            window.renderPwaGuide(platform);
        };

        window.isWindowsPc = function() {
            const ua = navigator.userAgent || '';
            const plat = navigator.platform || '';
            return (/Windows/i.test(ua) || /Win/i.test(plat)) && !/Windows Phone/i.test(ua);
        };

        window.downloadWindowsExe = function() {
            const a = document.createElement('a');
            a.href = 'static/downloads/HanziDiary.exe';
            a.download = 'HanziDiary.exe';
            document.body.appendChild(a);
            a.click();
            a.remove();
            const banner = document.getElementById('pwa-install-banner');
            if (banner) banner.classList.add('hidden');
            const modal = document.getElementById('pwa-guide-modal');
            if (modal) modal.classList.add('hidden');
            if (typeof showToast === 'function') {
                showToast('Đang tải HanziDiary.exe — mở file sau khi tải xong để chạy app!');
            }
        };

        window.triggerPwaInstall = async function() {
            if (window.isWindowsPc()) {
                window.downloadWindowsExe();
                return;
            }

            if (window.deferredPrompt) {
                const promptEvent = window.deferredPrompt;
                window.deferredPrompt = null;
                const banner = document.getElementById('pwa-install-banner');
                if (banner) banner.classList.add('hidden');
                try {
                    await promptEvent.prompt();
                    const choice = await promptEvent.userChoice;
                    console.log('[PWA] User accepted install prompt:', choice.outcome);
                    if (choice.outcome === 'accepted') {
                        const sidebarBtn = document.getElementById('pwa-sidebar-install');
                        if (sidebarBtn) sidebarBtn.classList.add('hidden');
                    }
                } catch (err) {
                    console.warn('[PWA] prompt error:', err);
                }
                return;
            }

            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
            const modal = document.getElementById('pwa-guide-modal');
            if (!modal) return;

            window.renderPwaGuide(isIOS ? 'ios' : 'android');
            if (typeof window.uiCancelCloseModal === 'function') window.uiCancelCloseModal(modal);
            modal.classList.remove('hidden');
        };

        window.handleModalInstallClick = async function() {
            if (window.isWindowsPc()) {
                window.downloadWindowsExe();
                return;
            }

            if (window.deferredPrompt) {
                const promptEvent = window.deferredPrompt;
                window.deferredPrompt = null;
                const modal = document.getElementById('pwa-guide-modal');
                if (modal) modal.classList.add('hidden');
                const banner = document.getElementById('pwa-install-banner');
                if (banner) banner.classList.add('hidden');
                try {
                    await promptEvent.prompt();
                    const choice = await promptEvent.userChoice;
                    console.log('[PWA] User choice:', choice.outcome);
                    if (choice.outcome === 'accepted') {
                        const sidebarBtn = document.getElementById('pwa-sidebar-install');
                        if (sidebarBtn) sidebarBtn.classList.add('hidden');
                    }
                } catch (err) {
                    console.warn('[PWA] prompt error:', err);
                }
                return;
            }

            if ('getInstalledRelatedApps' in navigator) {
                try {
                    const relatedApps = await navigator.getInstalledRelatedApps();
                    if (relatedApps && relatedApps.length > 0) {
                        alert('Ứng dụng Hanzi Diary đã được cài đặt trên thiết bị của bạn rồi!\nBạn hãy tìm biểu tượng "Hanzi Diary" trên màn hình chính.');
                        const modal = document.getElementById('pwa-guide-modal');
                        if (modal) modal.classList.add('hidden');
                        return;
                    }
                } catch (e) {}
            }

            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
            if (isIOS) {
                alert('Trên iPhone / iPad (Safari):\n1. Nhấn nút Chia sẻ (biểu tượng ô vuông mũi tên ⬆ ở thanh dưới Safari)\n2. Cuộn xuống chọn "Thêm vào MH chính"\n3. Nhấn "Thêm" ở góc trên bên phải.');
                return;
            }

            const guideBody = document.getElementById('pwa-guide-body');
            if (guideBody) {
                guideBody.classList.add('ring-2', 'ring-[#027AB3]', 'bg-sky-50', 'p-2', 'rounded-xl', 'transition-all');
                setTimeout(() => {
                    guideBody.classList.remove('ring-2', 'ring-[#027AB3]', 'bg-sky-50', 'p-2');
                }, 3000);
            }
            alert('Trình duyệt chưa thể kích hoạt hộp thoại tự động.\nBạn vui lòng làm theo 3 bước hướng dẫn ở trên:\nNhấn vào menu 3 chấm (⋮) góc trên bên phải trình duyệt và chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính" nhé!');
        };

        window.dismissPwaBanner = function() {
            const banner = document.getElementById('pwa-install-banner');
            if (banner) banner.classList.add('hidden');
            sessionStorage.setItem('pwa_banner_dismissed', '1');
        };

        if (!isStandalone) {
            setTimeout(() => {
                const sidebarBtn = document.getElementById('pwa-sidebar-install');
                if (sidebarBtn) {
                    sidebarBtn.classList.remove('hidden');
                    if (window.isWindowsPc()) {
                        const btn = sidebarBtn.querySelector('button');
                        if (btn) btn.title = 'Tải app Windows (HanziDiary.exe)';
                    }
                }
            }, 1000);
        }
    })();

;

(function initFloatingScrollbar() {
        const main = document.getElementById('mainContent');
        const track = document.getElementById('floating-scrollbar-track');
        const thumb = document.getElementById('floating-scrollbar-thumb');
        if (!main || !track || !thumb) return;

        let isDragging = false;
        let startY = 0;
        let startScrollTop = 0;
        let isHovering = false;
        let hideTimer = null;
        let updateRafId = 0;

        function update() {
            const scrollH = main.scrollHeight;
            const clientH = main.clientHeight;
            const topOffset = main.offsetTop + 4;
            const scrollTop = main.scrollTop;
            if (scrollH <= clientH + 4) {
                track.style.display = 'none';
                return;
            }
            const availH = clientH - 8;
            const thumbH = Math.max(36, Math.min(availH * 0.8, (clientH / scrollH) * availH));
            const maxScroll = scrollH - clientH;
            const maxThumbTop = availH - thumbH;
            const currentTop = maxScroll > 0 ? (scrollTop / maxScroll) * maxThumbTop : 0;

            track.style.display = 'flex';
            track.style.top = topOffset + 'px';
            track.style.height = availH + 'px';
            thumb.style.height = thumbH + 'px';
            thumb.style.transform = `translateY(${currentTop}px)`;
        }

        function scheduleUpdate() {
            if (updateRafId) return;
            updateRafId = requestAnimationFrame(() => {
                updateRafId = 0;
                update();
            });
        }

        function show(persist) {
            scheduleUpdate();
            track.style.opacity = '1';
            clearTimeout(hideTimer);
            if (!persist && !isDragging && !isHovering) {
                hideTimer = setTimeout(() => {
                    track.style.opacity = '0';
                }, 1200);
            }
        }

        main.addEventListener('scroll', () => show(false), { passive: true });
        window.addEventListener('resize', scheduleUpdate, { passive: true });

        // Tự động nhận biết khi nội dung trong view thay đổi kích thước
        if (window.ResizeObserver) {
            const ro = new ResizeObserver(() => scheduleUpdate());
            ro.observe(main);
        }

        // Kéo thả chuột trên thanh trượt nổi
        thumb.addEventListener('mousedown', (e) => {
            isDragging = true;
            startY = e.clientY;
            startScrollTop = main.scrollTop;
            main.style.scrollBehavior = 'auto';
            thumb.classList.add('is-dragging');
            show(true);
            e.preventDefault();
            e.stopPropagation();
        });

        window.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            const deltaY = e.clientY - startY;
            const scrollH = main.scrollHeight;
            const clientH = main.clientHeight;
            const availH = clientH - 8;
            const thumbH = parseFloat(thumb.style.height) || 36;
            const maxThumbTop = availH - thumbH;
            const maxScroll = scrollH - clientH;

            if (maxThumbTop > 0) {
                const scrollDelta = (deltaY / maxThumbTop) * maxScroll;
                main.scrollTop = startScrollTop + scrollDelta;
            }
        });

        window.addEventListener('mouseup', () => {
            if (isDragging) {
                isDragging = false;
                main.style.scrollBehavior = '';
                thumb.classList.remove('is-dragging');
                show(false);
            }
        });

        // Hover vào vùng thanh cuộn bên phải
        track.style.pointerEvents = 'auto';
        track.addEventListener('mouseenter', () => {
            isHovering = true;
            show(true);
        });
        track.addEventListener('mouseleave', () => {
            isHovering = false;
            if (!isDragging) {
                show(false);
            }
        });

        // Click rãnh track để cuộn nhanh đến vị trí
        track.addEventListener('click', (e) => {
            if (e.target === thumb) return;
            const rect = track.getBoundingClientRect();
            const clickY = e.clientY - rect.top;
            const availH = rect.height;
            const thumbH = parseFloat(thumb.style.height) || 36;
            const targetTop = clickY - (thumbH / 2);
            const maxThumbTop = availH - thumbH;
            const maxScroll = main.scrollHeight - main.clientHeight;
            const ratio = Math.max(0, Math.min(1, targetTop / maxThumbTop));
            main.scrollTo({ top: ratio * maxScroll, behavior: 'smooth' });
        });

        // Hook vào switchTab toàn cục để làm mới kích thước thanh trượt ngay khi đổi tab
        const origSwitchTab = window.switchTab;
        if (typeof origSwitchTab === 'function') {
            window.switchTab = function(...args) {
                const res = origSwitchTab.apply(this, args);
                scheduleUpdate();
                return res;
            };
        }

        // Khởi tạo ban đầu
        setTimeout(scheduleUpdate, 120);
    })();

;

(function initLogoReload() {
        function setup() {
            const wrap = document.getElementById('sidebar-logo-wrap');
            const img = document.getElementById('sidebar-logo-img');
            const progress = document.getElementById('sidebar-logo-progress');
            if (!img) return;

            let holdTimer = null;
            let isHolding = false;
            let startX = 0, startY = 0;
            let triggered = false;
            const HOLD_DURATION = 700; // 0.7s theo yêu cầu

            function startHold(e) {
                if (e.type === 'mousedown' && e.button !== 0) return;

                triggered = false;
                isHolding = true;
                if (e.touches && e.touches[0]) {
                    startX = e.touches[0].clientX;
                    startY = e.touches[0].clientY;
                } else {
                    startX = e.clientX;
                    startY = e.clientY;
                }

                if (wrap) wrap.classList.add('is-holding');
                if (progress) progress.classList.add('charging');

                clearTimeout(holdTimer);
                holdTimer = setTimeout(() => {
                    if (!isHolding) return;
                    triggered = true;
                    isHolding = false;

                    if (wrap) {
                        wrap.classList.remove('is-holding');
                        wrap.classList.add('is-reloading');
                    }

                    // Phản hồi rung haptic trên thiết bị hỗ trợ
                    if (typeof navigator !== 'undefined' && navigator.vibrate) {
                        try { navigator.vibrate([35, 45, 30]); } catch (err) {}
                    }

                    // Hiển thị toast thông báo
                    if (typeof saveLastPosition === 'function') saveLastPosition();
                    showReloadToast();
                    try { sessionStorage.setItem('is_app_refresh', '1'); } catch (e) {}

                    // Reload lại trang tương đương phím F5
                    setTimeout(() => {
                        window.location.reload();
                    }, 520);
                }, HOLD_DURATION);
            }

            function cancelHold() {
                if (!isHolding && !triggered) return;
                isHolding = false;
                clearTimeout(holdTimer);
                if (wrap) {
                    wrap.classList.remove('is-holding');
                    if (!triggered) wrap.classList.remove('is-reloading');
                }
                if (progress && !triggered) {
                    progress.classList.remove('charging');
                }
            }

            function handleMove(e) {
                if (!isHolding) return;
                const currentX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
                const currentY = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;
                const dist = Math.hypot(currentX - startX, currentY - startY);
                // Ngay khi có độ trượt > 8px (cuộn danh sách), hủy ngay tiến trình giữ
                if (dist > 8) {
                    cancelHold();
                }
            }

            function showReloadToast() {
                const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
                let toast = document.getElementById('logo-reload-toast');
                if (!toast) {
                    toast = document.createElement('div');
                    toast.id = 'logo-reload-toast';
                    toast.style.cssText = 'position:fixed;bottom:calc(72px + env(safe-area-inset-bottom, 12px));left:50%;z-index:9999;pointer-events:none;display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:9999px;font-size:13px;font-weight:700;color:#ffffff;white-space:nowrap;opacity:0;transform:translate3d(-50%,24px,0) scale(0.86);transition:transform 0.36s cubic-bezier(0.34,1.56,0.64,1),opacity 0.2s ease;will-change:transform,opacity;';
                    document.body.appendChild(toast);
                    void toast.offsetWidth;
                }
                toast.style.backgroundColor = isDark ? 'rgba(30, 27, 75, 0.94)' : '#0f172a';
                toast.style.border = isDark ? '1px solid rgba(165, 180, 252, 0.42)' : '1px solid rgba(56,189,248,0.5)';
                toast.style.boxShadow = isDark ? '0 12px 32px -6px rgba(0, 0, 0, 0.65)' : '0 12px 32px -6px rgba(15,23,42,0.45)';
                toast.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true" style="flex-shrink:0;animation:logoToastSpin 0.75s linear infinite;will-change:transform;"><circle cx="12" cy="12" r="9.5" stroke="${isDark ? 'rgba(129,140,248,0.3)' : 'rgba(56,189,248,0.28)'}" stroke-width="2.8"></circle><path d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5" stroke="${isDark ? '#a5b4fc' : '#38bdf8'}" stroke-width="2.8" stroke-linecap="round"></path></svg><span>Đang làm mới ứng dụng...</span>`;
                requestAnimationFrame(() => {
                    toast.style.opacity = '1';
                    toast.style.transform = 'translate3d(-50%, 0, 0) scale(1)';
                });
            }

            const target = wrap || img;

            // Chặn context menu khi giữ lâu trên mobile
            target.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                return false;
            });
            img.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                return false;
            });

            // Touch events (Mobile Android / PWA)
            target.addEventListener('touchstart', startHold, { passive: true });
            window.addEventListener('touchend', cancelHold, { passive: true });
            window.addEventListener('touchcancel', cancelHold, { passive: true });
            window.addEventListener('touchmove', handleMove, { passive: true });

            // Mouse events (Desktop)
            target.addEventListener('mousedown', startHold);
            window.addEventListener('mouseup', cancelHold);
            target.addEventListener('mouseleave', cancelHold);
            window.addEventListener('mousemove', handleMove);

            // Click ngắn (< 1.2s): về Trang chủ
            target.addEventListener('click', (e) => {
                if (triggered) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                if (typeof switchTab === 'function') {
                    switchTab('dashboard');
                }
            });
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', setup);
        } else {
            setup();
        }
    })();

;

(function initAppleEnhancements() {
        // 1. Dynamic Pill for Bottom Navigation
        let _mnavRaf = 0;
        window.updateMnavPill = function(tabName) {
            if (_mnavRaf) cancelAnimationFrame(_mnavRaf);
            _mnavRaf = requestAnimationFrame(() => {
                _mnavRaf = 0;
                try {
                    const nav = document.getElementById('mobile-bottom-nav');
                    const pill = document.getElementById('mnav-dynamic-pill');
                    if (!nav || !pill) return;
                    const activeBtn = nav.querySelector(`.mnav-item[data-mnav="${tabName}"]`);
                    if (!activeBtn) {
                        pill.classList.add('hidden');
                        return;
                    }
                    const navRect = nav.getBoundingClientRect();
                    const btnRect = activeBtn.getBoundingClientRect();
                    if (btnRect.width === 0) return;
                    const wasHidden = pill.classList.contains('hidden');
                    if (wasHidden) pill.style.transition = 'none';
                    pill.style.transform = `translate3d(${btnRect.left - navRect.left + 4}px, 0, 0)`;
                    pill.style.width = (btnRect.width - 8) + 'px';
                    pill.style.height = (btnRect.height - 8) + 'px';
                    pill.classList.remove('hidden');
                    if (wasHidden) {
                        requestAnimationFrame(() => { pill.style.transition = ''; });
                    }
                } catch (e) {}
            });
        };

        // 1b. Dynamic Sliding Pill for Sidebar Menu (GPU-accelerated 120fps on desktop)
        let _sidebarPillRaf = 0;
        window.updateSidebarNavPill = function(tabName, immediate) {
            if (window.innerWidth < 768) {
                document.documentElement.classList.remove('has-sidebar-pill');
                return;
            }
            if (_sidebarPillRaf) cancelAnimationFrame(_sidebarPillRaf);
            _sidebarPillRaf = requestAnimationFrame(() => {
                _sidebarPillRaf = 0;
                try {
                    const nav = document.getElementById('sidebar-nav-container') || document.querySelector('aside#sidebar nav');
                    const pill = document.getElementById('sidebar-nav-pill');
                    if (!nav || !pill) return;
                    let activeBtn = tabName ? document.getElementById('nav-' + tabName) : null;
                    if (!activeBtn) {
                        activeBtn = nav.querySelector('.nav-item.active');
                    }
                    const top = activeBtn ? activeBtn.offsetTop : 0;
                    const left = activeBtn ? activeBtn.offsetLeft : 0;
                    const width = activeBtn ? activeBtn.offsetWidth : 0;
                    const height = activeBtn ? activeBtn.offsetHeight : 0;
                    if (!activeBtn || width === 0) {
                        pill.style.opacity = '0';
                        pill.classList.add('hidden');
                        document.documentElement.classList.remove('has-sidebar-pill');
                        return;
                    }
                    if (immediate) {
                        pill.style.transition = 'none';
                    } else {
                        pill.style.transition = 'transform 0.28s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.15s ease';
                    }
                    pill.style.transform = `translate3d(0, ${top}px, 0)`;
                    pill.style.left = left + 'px';
                    pill.style.width = width + 'px';
                    pill.style.height = height + 'px';
                    pill.style.opacity = '1';
                    pill.classList.remove('hidden');
                    if (immediate) {
                        requestAnimationFrame(() => { pill.style.transition = ''; });
                    }
                    document.documentElement.classList.add('has-sidebar-pill');
                } catch (e) {}
            });
        };

        let resizeRaf = 0;
        window.addEventListener('resize', () => {
            if (resizeRaf) return;
            resizeRaf = requestAnimationFrame(() => {
                resizeRaf = 0;
                const active = document.querySelector('.mnav-item.active');
                if (active && active.dataset.mnav) window.updateMnavPill(active.dataset.mnav);
                const sideActive = document.querySelector('#sidebar-nav-container .nav-item.active') || document.querySelector('.nav-item.active');
                if (sideActive && sideActive.id) window.updateSidebarNavPill(sideActive.id.replace('nav-', ''), true);
            });
        }, { passive: true });

        // 2. Smooth Modal Close Helper & iOS Sheet Swipe-Down-To-Dismiss
        window.uiCancelCloseModal = function(overlayEl) {
            if (!overlayEl) return;
            if (overlayEl._uiCloseTimer) {
                clearTimeout(overlayEl._uiCloseTimer);
                overlayEl._uiCloseTimer = 0;
            }
            overlayEl.classList.remove('ui-modal-closing', 'is-closing');
        };
        window.uiCloseModal = function(overlayEl, onDone) {
            if (!overlayEl) { if (typeof onDone === 'function') onDone(); return; }
            if (overlayEl.classList.contains('hidden')) {
                window.uiCancelCloseModal(overlayEl);
                if (typeof onDone === 'function') onDone();
                return;
            }
            if (overlayEl._uiCloseTimer) return;
            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                overlayEl.classList.remove('ui-modal-closing', 'is-closing');
                overlayEl.classList.add('hidden');
                if (typeof onDone === 'function') onDone();
                return;
            }
            overlayEl.classList.add('ui-modal-closing');
            overlayEl._uiCloseTimer = setTimeout(() => {
                overlayEl._uiCloseTimer = 0;
                if (!overlayEl.classList.contains('ui-modal-closing')) return;
                overlayEl.classList.remove('ui-modal-closing', 'is-closing');
                overlayEl.classList.add('hidden');
                if (typeof onDone === 'function') onDone();
            }, 150);
        };

        function bindSheetGestures() {
            document.querySelectorAll('.app-sheet-panel').forEach(sheet => {
                if (sheet._iosSheetInited) return;
                sheet._iosSheetInited = true;
                let startX = 0, startY = 0, curY = 0, isDragging = false, lockedAxis = null, scrollEl = null;

                sheet.addEventListener('touchstart', (e) => {
                    if (window.innerWidth >= 640) return;
                    if (!e.touches || e.touches.length !== 1) return;
                    if (sheet.scrollTop > 1) return;
                    let el = e.target && e.target.nodeType === 1 ? e.target : null;
                    let foundScroll = null;
                    while (el && el !== sheet) {
                        const ovY = getComputedStyle(el).overflowY;
                        if ((ovY === 'auto' || ovY === 'scroll') && el.scrollHeight > el.clientHeight) {
                            if (el.scrollTop > 1) return;
                            if (!foundScroll) foundScroll = el;
                        }
                        el = el.parentElement;
                    }
                    scrollEl = foundScroll || sheet;
                    startX = e.touches[0].clientX;
                    startY = e.touches[0].clientY;
                    curY = startY;
                    isDragging = false;
                    lockedAxis = null;
                }, { passive: true });

                sheet.addEventListener('touchmove', (e) => {
                    if (window.innerWidth >= 640 || !scrollEl) return;
                    if (lockedAxis === 'other') return;
                    const t = e.touches[0];
                    if (!t) return;
                    const dx = t.clientX - startX;
                    const dy = t.clientY - startY;
                    if (!isDragging) {
                        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
                        if (dy <= 0 || Math.abs(dy) <= Math.abs(dx) || sheet.scrollTop > 1 || scrollEl.scrollTop > 1) {
                            lockedAxis = 'other';
                            return;
                        }
                        lockedAxis = 'down';
                        isDragging = true;
                        sheet.style.transition = 'none';
                    }
                    curY = t.clientY;
                    const dragY = Math.max(0, curY - startY);
                    sheet.style.transform = dragY > 0 ? `translateY(${dragY * 0.82}px)` : '';
                }, { passive: true });

                const finishDrag = () => {
                    scrollEl = null;
                    lockedAxis = null;
                    if (!isDragging) return;
                    isDragging = false;
                    const dy = curY - startY;
                    if (dy > 80) {
                        sheet.style.transition = 'transform 0.24s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.2s ease-out';
                        sheet.style.transform = 'translateY(100%)';
                        sheet.style.opacity = '0';
                        setTimeout(() => {
                            sheet.style.transition = '';
                            sheet.style.transform = '';
                            sheet.style.opacity = '';
                            const closeBtn = sheet.querySelector('button[onclick*="Close"], button[onclick*="close"]') || (sheet.parentElement && sheet.parentElement.querySelector('button[onclick*="Close"], button[onclick*="close"]'));
                            if (closeBtn) closeBtn.click();
                            else if (sheet.parentElement && sheet.parentElement.onclick) {
                                try { sheet.parentElement.onclick({ target: sheet.parentElement }); } catch (err) {}
                            }
                        }, 220);
                    } else {
                        sheet.style.transition = 'transform 0.26s cubic-bezier(0.34, 1.35, 0.64, 1)';
                        sheet.style.transform = '';
                        setTimeout(() => { sheet.style.transition = ''; }, 260);
                    }
                };
                sheet.addEventListener('touchend', finishDrag);
                sheet.addEventListener('touchcancel', finishDrag);
            });
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                bindSheetGestures();
                setTimeout(() => {
                    const active = document.querySelector('.mnav-item.active');
                    if (active && active.dataset.mnav) window.updateMnavPill(active.dataset.mnav);
                    const sideActive = document.querySelector('#sidebar-nav-container .nav-item.active') || document.querySelector('.nav-item.active');
                    if (sideActive && sideActive.id) window.updateSidebarNavPill(sideActive.id.replace('nav-', ''), true);
                }, 100);
            });
        } else {
            bindSheetGestures();
            setTimeout(() => {
                const active = document.querySelector('.mnav-item.active');
                if (active && active.dataset.mnav) window.updateMnavPill(active.dataset.mnav);
                const sideActive = document.querySelector('#sidebar-nav-container .nav-item.active') || document.querySelector('.nav-item.active');
                if (sideActive && sideActive.id) window.updateSidebarNavPill(sideActive.id.replace('nav-', ''), true);
            }, 100);
        }

        // Tự động gán lại gesture khi modal mở (chỉ chạy rAF khi có .app-sheet-panel được thêm vào DOM)
        if (window.MutationObserver) {
            let sheetRaf = 0;
            const observer = new MutationObserver((mutations) => {
                for (let i = 0; i < mutations.length; i++) {
                    const added = mutations[i].addedNodes;
                    for (let j = 0; j < added.length; j++) {
                        const n = added[j];
                        if (n.nodeType === 1 && (n.classList.contains('app-sheet-panel') || (n.querySelector && n.querySelector('.app-sheet-panel')))) {
                            if (!sheetRaf) {
                                sheetRaf = requestAnimationFrame(() => { sheetRaf = 0; bindSheetGestures(); });
                            }
                            return;
                        }
                    }
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }

        // 3. Global Modal Focus Management, Escape-to-Close & Keyboard Button Activation
        function initModalAndKeyboardA11y() {
            const modalClosers = {
                'lesson-completion-modal': () => typeof closeCompletionModal === 'function' && closeCompletionModal(),
                'srs-notify-modal': () => typeof closeSrsNotifyModal === 'function' && closeSrsNotifyModal(),
                'quiz-restart-modal': () => typeof closeRestartQuizModal === 'function' && closeRestartQuizModal(),
                'typing-stroke-modal': () => typeof closeTypingStrokeModal === 'function' && closeTypingStrokeModal(),
                'test-setup-modal': (m) => m.classList.add('hidden'),
                'vnh-save-modal-backdrop': () => typeof vnhCloseSaveModal === 'function' && vnhCloseSaveModal(),
                'rad-detail-modal': () => typeof closeRadDetail === 'function' && closeRadDetail(),
                'exam-result-modal': () => typeof closeExamResult === 'function' && closeExamResult(),
                'exam-review-list-modal': () => typeof closeExamReviewList === 'function' && closeExamReviewList(),
                'pwa-guide-modal': (m) => (typeof window.uiCloseModal === 'function' ? window.uiCloseModal(m) : m.classList.add('hidden'))
            };
            const focusableSel = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
            const getVisibleFocusables = (root) => Array.from(root.querySelectorAll(focusableSel)).filter((el) => el.offsetParent !== null);
            const getTopModal = () => {
                const open = Array.from(document.querySelectorAll('[role="dialog"]:not(.hidden):not(.ui-modal-closing)'))
                    .filter((el) => getComputedStyle(el).display !== 'none');
                if (!open.length) return null;
                open.sort((a, b) => (parseInt(getComputedStyle(a).zIndex, 10) || 0) - (parseInt(getComputedStyle(b).zIndex, 10) || 0));
                return open[open.length - 1];
            };

            const openerMap = new WeakMap();
            const wasOpenMap = new WeakMap();
            const modalObserver = new MutationObserver((mutations) => {
                mutations.forEach((mut) => {
                    const el = mut.target;
                    const isOpen = !el.classList.contains('hidden');
                    const prev = !!wasOpenMap.get(el);
                    if (isOpen === prev) return;
                    wasOpenMap.set(el, isOpen);
                    if (isOpen) {
                        const active = document.activeElement;
                        if (active && active !== document.body && !el.contains(active)) openerMap.set(el, active);
                        requestAnimationFrame(() => {
                            if (el.classList.contains('hidden') || el.contains(document.activeElement)) return;
                            const first = getVisibleFocusables(el)[0];
                            if (first) first.focus({ preventScroll: true });
                            else {
                                if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
                                el.focus({ preventScroll: true });
                            }
                        });
                    } else {
                        const opener = openerMap.get(el);
                        openerMap.delete(el);
                        if (opener && opener.isConnected && opener.offsetParent !== null && (!document.activeElement || document.activeElement === document.body || el.contains(document.activeElement))) {
                            opener.focus({ preventScroll: true });
                        }
                    }
                });
            });
            document.querySelectorAll('[role="dialog"]').forEach((m) => {
                wasOpenMap.set(m, !m.classList.contains('hidden'));
                modalObserver.observe(m, { attributes: true, attributeFilter: ['class'] });
            });

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !e.defaultPrevented) {
                    const topModal = getTopModal();
                    if (topModal) {
                        const closer = modalClosers[topModal.id];
                        if (closer) {
                            e.preventDefault();
                            closer(topModal);
                            return;
                        }
                    }
                }
                if (e.key === 'Tab') {
                    const topModal = getTopModal();
                    if (topModal) {
                        const focusables = getVisibleFocusables(topModal);
                        if (focusables.length) {
                            const first = focusables[0];
                            const last = focusables[focusables.length - 1];
                            if (e.shiftKey && (document.activeElement === first || !topModal.contains(document.activeElement))) {
                                e.preventDefault();
                                last.focus({ preventScroll: true });
                            } else if (!e.shiftKey && document.activeElement === last) {
                                e.preventDefault();
                                first.focus({ preventScroll: true });
                            }
                        }
                    }
                }
                const target = e.target && e.target.nodeType === 1 ? e.target : null;
                if (!target) return;
                if (e.key === ' ' && target.closest('#sidebar-nav-container .nav-item')) {
                    e.preventDefault();
                    target.closest('#sidebar-nav-container .nav-item').click();
                    return;
                }
                if (e.key === 'Enter' || e.key === ' ') {
                    const roleBtn = target.closest('[role="button"][tabindex="0"]');
                    if (roleBtn && roleBtn.id !== 'fc-card-wrapper') {
                        e.preventDefault();
                        roleBtn.click();
                    }
                }
            });
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initModalAndKeyboardA11y);
        else initModalAndKeyboardA11y();
    })();
