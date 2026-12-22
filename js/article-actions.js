/* ==========================================================
   WEBZONEBW — Article Action Bar (Read aloud + Share)
   Standard call applied to all /articles/ pages.
   Z-index layering: 900 (below header 1000 / modals 2000)
   ========================================================== */
(function () {
    'use strict';

    var bar = document.getElementById('articleActionBar');
    if (!bar) return;

    var readBtn = document.getElementById('articleReadAloudBtn');
    var shareBtn = document.getElementById('articleShareBtn');
    var status = document.getElementById('articleActionStatus');

    /* ---------- Read aloud (Web Speech API) ---------- */
    var synth = window.speechSynthesis;
    var speaking = false;
    var currentUtterance = null;

    /* Chrome silently stops speaking utterances longer than ~32k chars
       (and often far less). Splitting into sentence chunks keeps playback
       reliable, lets us show progress, and avoids the engine's known
       'speaks-then-dies' bug with one giant utterance. */
    var CHUNK_LIMIT = 180;          // characters per spoken chunk
    var chunkQueue = [];            // pending text chunks
    var chunkIndex = 0;             // currently spoken chunk
    var voiceWatchdog = null;       // detects engine silently dying

    function getArticleText() {
        var body = document.querySelector('.article-body, .article-content, article, .main-content > section');
        if (!body) {
            // Fallback: get all section content within main
            var main = document.querySelector('main');
            if (main) {
                var sections = main.querySelectorAll('section');
                var text = '';
                sections.forEach(function(section) {
                    if (!section.classList.contains('article-service-connection')) {
                        text += section.textContent + ' ';
                    }
                });
                return text.replace(/\s+/g, ' ').trim();
            }
            return '';
        }
        var clone = body.cloneNode(true);
        var drop = clone.querySelectorAll('script, style, nav, button, .article-actions, .article-action-bar, .chatbox, form, .sidebar, .mobile-nav-bar, .header-utilities, .article-byline, .article-service-connection');
        Array.prototype.forEach.call(drop, function (n) { n.parentNode.removeChild(n); });
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    /* Split text into speakable chunks, breaking at sentence ends where possible. */
    function buildChunks(text) {
        var sentences = text.replace(/\s+/g, ' ').match(/[^.!?:;]+[.!?:;]*\s*/g) || [text];
        var chunks = [];
        var current = '';
        for (var i = 0; i < sentences.length; i++) {
            var s = sentences[i];
            if (current.length + s.length > CHUNK_LIMIT && current.length > 0) {
                chunks.push(current.trim());
                current = '';
            }
            // Extremely long single sentence: hard-split it
            while (s.length > CHUNK_LIMIT) {
                var cut = s.lastIndexOf(' ', CHUNK_LIMIT);
                if (cut < CHUNK_LIMIT * 0.5) cut = CHUNK_LIMIT;
                chunks.push(s.slice(0, cut).trim());
                s = s.slice(cut);
            }
            current += s;
        }
        if (current.trim()) chunks.push(current.trim());
        return chunks.filter(Boolean);
    }

    function stopSpeech() {
        if (synth) synth.cancel();
        speaking = false;
        chunkQueue = [];
        chunkIndex = 0;
        if (voiceWatchdog) { clearInterval(voiceWatchdog); voiceWatchdog = null; }
        if (readBtn) {
            readBtn.classList.remove('is-active');
            readBtn.setAttribute('aria-pressed', 'false');
            readBtn.setAttribute('aria-label', 'Read article aloud');
        }
    }

    /* Watchdog: some browsers (Chrome desktop/Android) stop speaking
       without firing onend/onerror. If no boundary/end event has fired
       for a while while we're mid-playback, resume the queue. */
    function startWatchdog() {
        if (voiceWatchdog) clearInterval(voiceWatchdog);
        var lastProgress = Date.now();
        voiceWatchdog = setInterval(function () {
            if (!speaking) return;
            if (synth.speaking || synth.pending) { lastProgress = Date.now(); return; }
            // Engine reports idle but we still have chunks queued -> resume
            if (chunkIndex < chunkQueue.length && Date.now() - lastProgress > 1500) {
                speakChunk(chunkIndex);
            }
        }, 1000);
    }

    function speakChunk(index) {
        if (index >= chunkQueue.length) {
            stopSpeech();
            if (status) status.textContent = 'Finished reading.';
            return;
        }
        chunkIndex = index;
        var utterance = new SpeechSynthesisUtterance(chunkQueue[index]);
        utterance.rate = 1;
        utterance.pitch = 1;
        utterance.lang = document.documentElement.lang || 'en';
        utterance.onend = function () {
            if (speaking) speakChunk(index + 1);
        };
        utterance.onerror = function (e) {
            // 'interrupted'/'canceled' are expected on Stop; only report real errors
            if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
            stopSpeech();
            if (status) status.textContent = 'Speech error — try again.';
        };
        synth.speak(utterance);
    }

    function toggleSpeech() {
        if (!('speechSynthesis' in window)) {
            if (status) status.textContent = 'Read aloud is not supported in this browser.';
            return;
        }
        if (speaking) {
            stopSpeech();
            if (status) status.textContent = 'Stopped reading.';
            return;
        }
        var text = getArticleText();
        if (!text) {
            if (status) status.textContent = 'No article text found to read.';
            return;
        }
        synth.cancel(); // flush anything stuck from a previous page state
        chunkQueue = buildChunks(text);
        chunkIndex = 0;
        speaking = true;
        speakChunk(0);
        startWatchdog();
        if (readBtn) {
            readBtn.classList.add('is-active');
            readBtn.setAttribute('aria-pressed', 'true');
            readBtn.setAttribute('aria-label', 'Stop reading');
        }
        if (status) {
            status.textContent = 'Reading aloud… select stop to end.';
        }
    }

    /* ---------- Share (Web Share API + clipboard fallback) ---------- */
    function shareArticle() {
        var data = {
            title: document.title,
            text: (document.querySelector('meta[name="description"]') || {}).content || '',
            url: window.location.href
        };
        if (navigator.share) {
            navigator.share(data).catch(function () { /* user cancelled */ });
            return;
        }
        // Fallback: copy link and confirm
        var url = data.url;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(function () {
                flash('Link copied to clipboard');
            }).catch(function () {
                legacyCopy(url);
            });
        } else {
            legacyCopy(url);
        }
    }

    function legacyCopy(text) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); flash('Link copied to clipboard'); }
        catch (e) { flash('Copy failed — long-press the address bar to share.'); }
        document.body.removeChild(ta);
    }

    var flashTimer = null;
    function flash(msg) {
        if (!status) return;
        status.textContent = msg;
        clearTimeout(flashTimer);
        flashTimer = setTimeout(function () { status.textContent = ''; }, 2600);
    }

    /* ---------- Wire up ---------- */
    if (readBtn) readBtn.addEventListener('click', toggleSpeech);
    if (shareBtn) shareBtn.addEventListener('click', shareArticle);

    // Stop speech when leaving the page or tab (mobile browsers keep speaking otherwise)
    window.addEventListener('pagehide', stopSpeech);
    window.addEventListener('beforeunload', stopSpeech);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopSpeech();
    });
})();
