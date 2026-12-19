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
    var utterance = null;

    function getArticleText() {
        var body = document.querySelector('.article-body, .article-content, article');
        if (!body) return '';
        // Keep only the prose: drop scripts, nav, buttons, author card noise handled by element filter
        var clone = body.cloneNode(true);
        var drop = clone.querySelectorAll('script, style, nav, button, .article-actions, .article-action-bar, .chatbox, form');
        Array.prototype.forEach.call(drop, function (n) { n.parentNode.removeChild(n); });
        return (clone.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 12000);
    }

    function stopSpeech() {
        if (synth) synth.cancel();
        speaking = false;
        if (readBtn) {
            readBtn.classList.remove('is-active');
            readBtn.setAttribute('aria-pressed', 'false');
            readBtn.setAttribute('aria-label', 'Read article aloud');
        }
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
        if (!text) return;
        synth.cancel();
        utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1;
        utterance.pitch = 1;
        utterance.lang = document.documentElement.lang || 'en';
        utterance.onend = function () { stopSpeech(); };
        utterance.onerror = function () { stopSpeech(); };
        synth.speak(utterance);
        speaking = true;
        if (readBtn) {
            readBtn.classList.add('is-active');
            readBtn.setAttribute('aria-pressed', 'true');
            readBtn.setAttribute('aria-label', 'Stop reading');
        }
        if (status) status.textContent = 'Reading aloud… select stop to end.';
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

    // Stop speech when leaving the page
    window.addEventListener('pagehide', stopSpeech);
    window.addEventListener('beforeunload', stopSpeech);
})();
