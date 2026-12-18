/* global $ */
// RadioText Cover Art — front-end (v1.4)

(function () {

    console.info('RadioText Cover Art 1.4.0 loaded');

    // ---------------------------------------------------------------
    // Settings — feel free to tweak these
    // ---------------------------------------------------------------
    const CONFIG = {
        // How long (ms) a given RT buffer has to stay unchanged before we
        // try to look it up. Keeps us from reacting to every half-scrolled
        // character on stations that reveal RT one character at a time,
        // and keeps external API calls to a minimum.
        stableDelay: 2500,

        // Container size in pixels (desktop only - used as both a
        // fallback before heights are measured, and a minimum so the
        // cover art never shrinks smaller than a reasonable thumbnail
        // size even if TX info happens to be short). On phones it
        // becomes a full-width stacked panel automatically.
        boxSize: 100,

        // Empty space (px) kept below the AF list, inside the AF card, so
        // the last visible frequency isn't cut off by the card's rounded
        // bottom corners.
        afBottomGap: 16,

        // Picture shown when there's no song currently identified. Leave
        // as null to use the built-in placeholder, or point it at your
        // own image, e.g. '/images/my-default-cover.png' (drop the file
        // anywhere under the webserver's "web" folder first, then
        // reference it here with the path relative to "web").
        defaultImage: null
    };

    // ---------------------------------------------------------------
    const DEFAULT_IMAGE_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>" +
        "<rect width='100' height='100' rx='14' fill='#2b2b2e'/>" +
        "<circle cx='50' cy='50' r='34' fill='none' stroke='#55555a' stroke-width='2'/>" +
        "<circle cx='50' cy='50' r='26' fill='none' stroke='#45454a' stroke-width='1.5'/>" +
        "<circle cx='50' cy='50' r='9' fill='#55555a'/>" +
        "<circle cx='50' cy='50' r='3' fill='#2b2b2e'/>" +
        "</svg>";
    const DEFAULT_IMAGE_URL = 'data:image/svg+xml,' + encodeURIComponent(DEFAULT_IMAGE_SVG);
    const WAITING_TOOLTIP = 'Waiting for song info…';

    const channels = {
        rt0: { lastText: null, timer: null },
        rt1: { lastText: null, timer: null }
    };

    let requestCounter = 0;
    let latestRequestId = 0;
    let currentSongKey = null;
    let currentSongChannel = null;
    let lastFreq = null;
    const localCache = {};

    function injectStyles() {
        const boxSize = CONFIG.boxSize;
        $('<style>')
            .prop('type', 'text/css')
            .html(`
                .rt-coverart-box {
                    border-radius: 15px;
                    display: flex;
                    overflow: hidden;
                    flex-shrink: 0;
                    margin-top: 20px;
                    transition: 0.3s ease background-color;
                }
                .rt-coverart-box img {
                    display: block;
                    object-fit: contain;
                    border-radius: 4px;
                    flex-shrink: 0;
                    cursor: pointer;
                }

                #rt-coverart-modal {
                    display: none;
                    position: fixed;
                    inset: 0;
                    background-color: rgba(0, 0, 0, 0.85);
                    z-index: 10000;
                    align-items: center;
                    justify-content: center;
                    padding: 20px;
                    box-sizing: border-box;
                    cursor: pointer;
                }
                #rt-coverart-modal.rt-coverart-modal-visible {
                    display: flex;
                }
                #rt-coverart-modal img {
                    max-width: 100%;
                    max-height: 55vh;
                    border-radius: 4px;
                    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.6);
                    cursor: default;
                }
                .rt-ca-card {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 12px;
                    max-width: min(90vw, 460px);
                    color: #fff;
                    text-align: center;
                    cursor: default;
                }
                .rt-ca-title { font-size: 20px; font-weight: 600; line-height: 1.25; }
                .rt-ca-artist { font-size: 16px; opacity: 0.9; }
                .rt-ca-album { font-size: 13px; opacity: 0.65; }
                .rt-ca-links { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 4px; }
                .rt-ca-links a, .rt-ca-btn {
                    background: rgba(255, 255, 255, 0.14);
                    color: #fff;
                    text-decoration: none;
                    border: 0;
                    border-radius: 999px;
                    padding: 7px 14px;
                    font-size: 13px;
                    cursor: pointer;
                }
                .rt-ca-links a:hover, .rt-ca-btn:hover { background: rgba(255, 255, 255, 0.28); }

                .rt-coverart-menu-btn {
                    background: rgba(0, 0, 0, 0.5);
                    color: #fff;
                    border: 0;
                    border-radius: 50%;
                    width: 24px;
                    height: 24px;
                    min-width: 24px;
                    padding: 0;
                    font-size: 13px;
                    line-height: 24px;
                    cursor: pointer;
                    z-index: 2;
                    flex-shrink: 0;
                }
                .rt-coverart-menu-btn:hover { background: rgba(0, 0, 0, 0.8); }

                #rt-coverart-panel {
                    display: none;
                    position: fixed;
                    inset: 0;
                    background-color: rgba(0, 0, 0, 0.85);
                    z-index: 10000;
                    align-items: center;
                    justify-content: center;
                    padding: 20px;
                    box-sizing: border-box;
                }
                #rt-coverart-panel.rt-coverart-modal-visible { display: flex; }
                .rt-ca-panel-card {
                    background: #1f1f23;
                    color: #fff;
                    border-radius: 16px;
                    width: min(92vw, 440px);
                    max-height: 85vh;
                    overflow: hidden;
                    display: flex;
                    flex-direction: column;
                    padding: 16px;
                    box-sizing: border-box;
                }
                .rt-ca-hist-list {
                    flex: 1 1 auto;
                    min-height: 0;
                    max-height: 45vh;
                    overflow-y: auto;
                    overscroll-behavior: contain;
                    -webkit-overflow-scrolling: touch;
                    padding-right: 4px;
                }
                .rt-ca-panel-card h3 { margin: 0 0 10px 0; font-size: 16px; }
                .rt-ca-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 0; font-size: 14px; }
                .rt-ca-row select { background: #2f2f35; color: #fff; border: 0; border-radius: 8px; padding: 6px 8px; font-size: 14px; }
                .rt-ca-hist-item { display: flex; align-items: center; gap: 10px; padding: 6px; border-radius: 10px; cursor: pointer; }
                .rt-ca-hist-item:hover { background: rgba(255, 255, 255, 0.08); }
                .rt-ca-hist-item img { width: 44px; height: 44px; border-radius: 4px; object-fit: contain; flex-shrink: 0; max-height: none; box-shadow: none; }
                .rt-ca-hist-text { min-width: 0; flex: 1; text-align: left; }
                .rt-ca-hist-text div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                .rt-ca-hist-sub { font-size: 12px; opacity: 0.6; }
                .rt-ca-empty { opacity: 0.55; font-size: 13px; padding: 8px 0; }

                #rt-coverart-container-phone {
                    display: none;
                }
                @media only screen and (max-width: 768px) {
                    #rt-coverart-container-phone {
                        display: flex;
                        width: 90%;
                        margin-left: auto;
                        margin-right: auto;
                        margin-bottom: 20px;
                        min-height: 70px;
                        background-color: var(--color-1-transparent);
                        backdrop-filter: blur(5px);
                        padding: 8px;
                        box-sizing: border-box;
                        position: relative;
                        flex-direction: row;
                        align-items: center;
                        justify-content: flex-start;
                        /* same order as #rt-container, so it sits directly below it */
                        order: 2;
                        margin-top: 0;
                    }
                    #rt-coverart-container-phone img {
                        width: 62px;
                        height: 62px;
                        min-width: 62px;
                    }
                    #rt-coverart-container-phone .rt-coverart-menu-btn {
                        margin-left: auto;
                    }
                    #rt-coverart-container-phone .rt-coverart-caption {
                        flex: 1;
                        min-width: 0;
                        margin-left: 12px;
                        text-align: left;
                        font-size: 14px;
                        line-height: 1.35;
                    }
                    #rt-coverart-container-phone .rt-coverart-caption-inner {
                        display: flex;
                        flex-direction: column;
                        gap: 2px;
                    }
                    #rt-coverart-container-phone .rt-coverart-caption-artist,
                    #rt-coverart-container-phone .rt-coverart-caption-title {
                        display: -webkit-box;
                        -webkit-box-orient: vertical;
                        -webkit-line-clamp: 2;
                        overflow: hidden;
                        overflow-wrap: anywhere;
                    }
                    #rt-coverart-container-phone .rt-coverart-caption-title { font-weight: 600; }
                    #rt-coverart-container-phone .rt-coverart-caption-artist { opacity: 0.75; font-size: 13px; }
                    #rt-coverart-container-phone .rt-coverart-caption span:empty { display: none; }
                    body:not(.rt-coverart-rt-box) #rt-container,
                    body:not(.rt-coverart-rt-box) #rt-container:hover {
                        background-color: transparent !important;
                        backdrop-filter: none !important;
                        box-shadow: none !important;
                    }
                    body.rt-coverart-rt-box #rt-container {
                        background-color: var(--color-1-transparent) !important;
                        backdrop-filter: blur(5px) !important;
                        /* width and offset are measured from the cover panel, see alignRtBox() */
                        width: var(--rt-coverart-rt-width, 90%) !important;
                        position: relative !important;
                        left: var(--rt-coverart-rt-shift, 0px) !important;
                        padding: 8px 12px !important;
                        margin-bottom: var(--rt-coverart-rt-gap, 20px) !important;
                        box-sizing: border-box !important;
                    }
                }

                #rt-coverart-container-desktop {
                    display: none;
                }
                @media only screen and (min-width: 769px) {
                    #rt-coverart-container-desktop {
                        display: flex;
                        width: ${boxSize}px;
                        height: ${boxSize}px;
                        margin: 20px auto 0 auto;
                        position: relative;
                        background-color: var(--color-1-transparent);
                        backdrop-filter: blur(5px);
                        padding: 8px;
                        box-sizing: border-box;
                    }
                    #rt-coverart-container-desktop:hover {
                        background-color: var(--color-2-transparent);
                    }
                    #rt-coverart-container-desktop img {
                        width: 100%;
                        height: 100%;
                    }
                    #rt-coverart-container-desktop .rt-coverart-caption {
                        position: absolute;
                        inset: 8px;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        text-align: center;
                        box-sizing: border-box;
                        background-color: rgba(0, 0, 0, 0.72);
                        color: #fff;
                        border-radius: 4px;
                        padding: 28px 4px 4px;
                        font-size: 10px;
                        line-height: 1.25;
                        overflow: hidden;
                        opacity: 0;
                        pointer-events: none;
                        transition: 0.2s ease opacity;
                    }
                    #rt-coverart-container-desktop:hover .rt-coverart-caption {
                        opacity: 1;
                    }
                    #rt-coverart-container-desktop .rt-coverart-caption-inner {
                        display: flex;
                        flex-direction: column;
                        gap: 3px;
                        width: 100%;
                    }
                    #rt-coverart-container-desktop .rt-coverart-caption-artist,
                    #rt-coverart-container-desktop .rt-coverart-caption-title {
                        display: -webkit-box;
                        -webkit-box-orient: vertical;
                        -webkit-line-clamp: 2;
                        overflow: hidden;
                        overflow-wrap: anywhere;
                    }
                    #rt-coverart-container-desktop .rt-coverart-caption-artist { opacity: 0.8; }
                    #rt-coverart-container-desktop .rt-coverart-caption-title { font-weight: 600; }
                    #rt-coverart-container-desktop .rt-coverart-caption span:empty { display: none; }
                    #rt-coverart-container-desktop .rt-coverart-menu-btn {
                        position: absolute;
                        top: 12px;
                        right: 12px;
                        opacity: 0;
                        transition: 0.2s ease opacity;
                    }
                    #rt-coverart-container-desktop:hover .rt-coverart-menu-btn { opacity: 1; }
                }
            `)
            .appendTo('head');
    }

    function boxHtml(id, defaultUrl) {
        return '<div id="' + id + '" class="rt-coverart-box">' +
                    '<img src="' + defaultUrl + '" alt="Cover art">' +
                    '<div class="rt-coverart-caption"><div class="rt-coverart-caption-inner">' +
                        '<span class="rt-coverart-caption-title">' + WAITING_TOOLTIP + '</span>' +
                        '<span class="rt-coverart-caption-artist"></span>' +
                    '</div></div>' +
                    '<button type="button" class="rt-coverart-menu-btn" title="History &amp; settings">&#9835;</button>' +
                '</div>';
    }

    function createContainers() {
        const defaultUrl = CONFIG.defaultImage || DEFAULT_IMAGE_URL;
        let ok = true;

        if (!$('#rt-coverart-container-phone').length) {
            const $rtContainer = $('#rt-container');
            if ($rtContainer.length) {
                $rtContainer.after(boxHtml('rt-coverart-container-phone', defaultUrl));
            } else {
                ok = false;
            }
        }

        if (!$('#rt-coverart-container-desktop').length) {
            const $afList = $('#af-list');
            const $afWrapper = $afList.length ? $afList.closest('.panel-100') : $();
            const $afColumn = $afWrapper.length ? $afWrapper.parent() : $();
            if ($afWrapper.length && $afColumn.length) {
                $afColumn.css('flex-direction', 'column');
                $afWrapper.css('overflow', 'hidden');
                $afWrapper.after(boxHtml('rt-coverart-container-desktop', defaultUrl));
            } else {
                ok = false;
            }
        }

        return ok;
    }

    const SETTINGS_KEY = 'rtCoverart.settings';
    const HISTORY_KEY = 'rtCoverart.history';
    const HISTORY_MAX = 10;
    const settings = { enabled: true, source: 'both', rtBox: true };
    let history = [];
    let currentResult = null;

    function loadStorage() {
        try {
            const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
            if (s && typeof s === 'object') {
                if (typeof s.enabled === 'boolean') settings.enabled = s.enabled;
                if (typeof s.rtBox === 'boolean') settings.rtBox = s.rtBox;
                if (['both', 'rt', 'ps'].indexOf(s.source) >= 0) settings.source = s.source;
            }
        } catch (e) {  }
        try {
            const h = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
            if (Array.isArray(h)) history = h.slice(0, HISTORY_MAX);
        } catch (e) {  }
    }

    function applyRtBoxStyle() {
        $('body').toggleClass('rt-coverart-rt-box', settings.rtBox);
        alignRtBox();
    }

    function alignRtBox() {
        const rt = document.getElementById('rt-container');
        const cover = document.getElementById('rt-coverart-container-phone');
        if (!rt || !cover) return;

        const c = cover.getBoundingClientRect();
        if (!settings.rtBox || window.innerWidth > 768 || !c.width) {
            rt.style.removeProperty('--rt-coverart-rt-width');
            rt.style.removeProperty('--rt-coverart-rt-shift');
            rt.style.removeProperty('--rt-coverart-rt-gap');
            return;
        }

        const r = rt.getBoundingClientRect();
        let below = Infinity;
        document.querySelectorAll('[class^="panel-"], [class*=" panel-"]').forEach(function (el) {
            if (el === rt || el.contains(rt) || rt.contains(el)) return;
            const t = el.getBoundingClientRect();
            if (!t.width || !t.height || getComputedStyle(el).display === 'none') return;
            if (t.top < r.top + r.height / 2) return;
            below = Math.min(below, t.top);
        });
        if (below !== Infinity) {
            const gap = below - r.bottom;
            const cur = parseFloat(rt.style.getPropertyValue('--rt-coverart-rt-gap'));
            const base = isNaN(cur) ? 20 : cur;
            if (gap < 19.5 || (gap > 20.5 && gap < 60 && base > 20)) {
                rt.style.setProperty('--rt-coverart-rt-gap', Math.min(80, Math.max(20, base + 20 - gap)) + 'px');
            }
        }

        rt.style.setProperty('--rt-coverart-rt-width', c.width + 'px');
        const shift = parseFloat(rt.style.getPropertyValue('--rt-coverart-rt-shift')) || 0;
        const delta = c.left - rt.getBoundingClientRect().left;
        if (Math.abs(delta) > 0.5) {
            rt.style.setProperty('--rt-coverart-rt-shift', (shift + delta) + 'px');
        }
    }

    function saveSettings() {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {  }
    }

    function saveHistory() {
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) {  }
    }

    function addHistory(result) {
        const entry = {
            artist: result.artistName || '',
            title: result.trackName || '',
            album: result.collectionName || '',
            year: result.year || '',
            artwork: result.artwork,
            artworkBig: result.artworkBig || result.artwork,
            storeUrl: result.storeUrl || '',
            source: result.source || '',
            freq: (lastFreq !== null && lastFreq !== undefined) ? lastFreq : '',
            ts: Date.now()
        };
        if (history.length && history[0].artist === entry.artist && history[0].title === entry.title) {
            history[0] = entry;
        } else {
            history.unshift(entry);
            if (history.length > HISTORY_MAX) history.length = HISTORY_MAX;
        }
        saveHistory();
        if ($('#rt-coverart-panel').hasClass('rt-coverart-modal-visible')) renderPanel();
    }

    function formatTime(ts) {
        const d = new Date(ts);
        return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    }

    function createModal() {
        if (!$('#rt-coverart-modal').length) {
            $('body').append(
                '<div id="rt-coverart-modal"><div class="rt-ca-card">' +
                    '<img id="rt-coverart-modal-img" src="" alt="Cover art">' +
                    '<div class="rt-ca-title"></div>' +
                    '<div class="rt-ca-artist"></div>' +
                    '<div class="rt-ca-album"></div>' +
                    '<div class="rt-ca-links"></div>' +
                '</div></div>' +
                '<div id="rt-coverart-panel"><div class="rt-ca-panel-card"></div></div>'
            );

            $('#rt-coverart-modal').on('click', function (e) {
                if (e.target === this) closeModal();
            });
            $('#rt-coverart-panel').on('click', function (e) {
                if (e.target === this) closePanel();
            });

            $(document).on('keydown', function (e) {
                if (e.key === 'Escape') { closeModal(); closePanel(); }
            });
        }

        $(document).on('click', '.rt-coverart-box img', function () {
            if (currentResult) openModal(currentResult);
        });
        $(document).on('click', '.rt-coverart-menu-btn', function (e) {
            e.stopPropagation();
            openPanel();
        });
    }

    function linkEl(label, url) {
        return $('<a target="_blank" rel="noopener noreferrer"></a>').attr('href', url).text(label);
    }

    function openModal(info) {
        const big = info.artworkBig || (info.artwork || '').replace('300x300bb', '600x600bb');
        $('#rt-coverart-modal-img').attr('src', big);
        $('#rt-coverart-modal .rt-ca-title').text(info.title || '');
        $('#rt-coverart-modal .rt-ca-artist').text(info.artist || '');
        const albumLine = [info.album, info.year].filter(Boolean).join(' · ');
        $('#rt-coverart-modal .rt-ca-album').text(albumLine);

        const q = encodeURIComponent(((info.artist || '') + ' ' + (info.title || '')).trim());
        const $links = $('#rt-coverart-modal .rt-ca-links').empty();
        $links.append(linkEl('YouTube', 'https://www.youtube.com/results?search_query=' + q));
        $links.append(linkEl('Spotify', 'https://open.spotify.com/search/' + q));
        if (info.storeUrl) $links.append(linkEl(info.source || 'Open', info.storeUrl));

        $('#rt-coverart-modal').addClass('rt-coverart-modal-visible');
    }

    function closeModal() {
        $('#rt-coverart-modal').removeClass('rt-coverart-modal-visible');
    }

    function openPanel() {
        renderPanel();
        $('#rt-coverart-panel').addClass('rt-coverart-modal-visible');
    }

    function closePanel() {
        $('#rt-coverart-panel').removeClass('rt-coverart-modal-visible');
    }

    function renderPanel() {
        const $card = $('#rt-coverart-panel .rt-ca-panel-card').empty();

        $card.append('<h3>Cover art settings</h3>');

        const $enabled = $('<input type="checkbox">').prop('checked', settings.enabled).on('change', function () {
            settings.enabled = this.checked;
            saveSettings();
            if (!settings.enabled) {
                clearToDefault();
            } else {
                channels.rt0.lastText = null;
                channels.rt1.lastText = null;
                psSeq = [];
                rtHasSong = false;
            }
        });
        $card.append($('<label class="rt-ca-row"><span>Enable cover art</span></label>').append($enabled));

        const $source = $('<select>')
            .append('<option value="both">RT + PS fallback</option>')
            .append('<option value="rt">RadioText only</option>')
            .append('<option value="ps">PS only</option>')
            .val(settings.source)
            .on('change', function () {
                settings.source = this.value;
                saveSettings();
                psSeq = [];
                rtHasSong = false;
            });
        $card.append($('<label class="rt-ca-row"><span>Song info source</span></label>').append($source));

        const $rtBox = $('<input type="checkbox">').prop('checked', settings.rtBox).on('change', function () {
            settings.rtBox = this.checked;
            saveSettings();
            applyRtBoxStyle();
        });
        $card.append($('<label class="rt-ca-row"><span>RadioText background (phone)</span></label>').append($rtBox));

        $card.append('<h3 style="margin-top:16px">Recently played</h3>');
        if (!history.length) {
            $card.append('<div class="rt-ca-empty">No songs detected yet.</div>');
        } else {
            const $list = $('<div class="rt-ca-hist-list"></div>');
            $card.append($list);
            history.forEach(function (h) {
                const sub = formatTime(h.ts) + (h.freq !== '' ? ' · ' + h.freq + ' MHz' : '');
                const $item = $('<div class="rt-ca-hist-item"></div>')
                    .append($('<img alt="">').attr('src', h.artwork))
                    .append(
                        $('<div class="rt-ca-hist-text"></div>')
                            .append($('<div></div>').text(h.title))
                            .append($('<div class="rt-ca-hist-sub"></div>').text(h.artist))
                            .append($('<div class="rt-ca-hist-sub"></div>').text(sub))
                    )
                    .on('click', function () { closePanel(); openModal(h); });
                $list.append($item);
            });
            $card.append($('<div class="rt-ca-links" style="margin-top:12px"></div>').append(
                $('<button type="button" class="rt-ca-btn">Clear history</button>').on('click', function () {
                    history = [];
                    saveHistory();
                    renderPanel();
                })
            ));
        }

        $card.append($('<div class="rt-ca-links" style="margin-top:12px"></div>').append(
            $('<button type="button" class="rt-ca-btn">Close</button>').on('click', closePanel)
        ));
    }

    function resetDesktopStyles() {
        const $afWrapper = $('#af-list').closest('.panel-100');
        const $afColumn = $afWrapper.length ? $afWrapper.parent() : $();
        $('#rt-coverart-container-desktop').css({ width: '', height: '' });
        $afWrapper.css({ height: '', overflow: '' });
        $('#af-list').css({ 'max-height': '', 'margin-bottom': '' });
        $afColumn.css('flex-direction', '');
    }

    function matchDesktopHeights() {
        if (window.innerWidth <= 768) {
            resetDesktopStyles();
            return;
        }

        const $wrap = $('#af-list').closest('.panel-100');
        if ($wrap.length) {
            $wrap.css('overflow', 'hidden');
            $wrap.parent().css('flex-direction', 'column');
        }

        const $desktopBox = $('#rt-coverart-container-desktop');
        const $afWrapper = $('#af-list').closest('.panel-100');
        const $afColumn = $afWrapper.length ? $afWrapper.parent() : $();
        const $txInfo = $('#data-station-container').length ? $('#data-station-container').parent() : $();

        if (!$desktopBox.length || !$afWrapper.length || !$afColumn.length || !$txInfo.length) return;

        const txHeight = $txInfo.outerHeight();
        if (!txHeight) return;

        const coverSize = Math.max(txHeight, CONFIG.boxSize);
        $desktopBox.css({ width: coverSize + 'px', height: coverSize + 'px' });

        const afColumnTop = $afColumn.offset().top;
        const txInfoTop = $txInfo.offset().top;
        const afWrapperMarginTop = parseFloat($afWrapper.css('margin-top')) || 0;
        const coverMarginTop = parseFloat($desktopBox.css('margin-top')) || 0;

        const afHeight = (txInfoTop - afColumnTop) - afWrapperMarginTop - coverMarginTop;
        if (afHeight > 0) {
            $afWrapper.css('height', afHeight + 'px');

            const $afHeader = $afWrapper.children('h2').first();
            const headerHeight = $afHeader.length ? $afHeader.outerHeight(true) : 0;
            const listHeight = afHeight - headerHeight - CONFIG.afBottomGap;
            if (listHeight > 0) {
                $('#af-list').css({ 'max-height': listHeight + 'px', 'margin-bottom': CONFIG.afBottomGap + 'px' });
            }
        }
    }

    let lastHeightCheck = 0;

    function maybeMatchDesktopHeights() {
        const now = Date.now();
        if (window.innerWidth <= 768) return;
        if (now - lastHeightCheck < 1000) return;
        lastHeightCheck = now;
        matchDesktopHeights();
    }

    function showArt(url, artist, title) {
        const $caption = $('.rt-coverart-box .rt-coverart-caption');
        $('.rt-coverart-box img').attr('src', url);
        $caption.find('.rt-coverart-caption-artist').text(artist || '');
        $caption.find('.rt-coverart-caption-title').text(title || (artist ? '' : WAITING_TOOLTIP));
    }

    function clearToDefault() {
        currentSongKey = null;
        currentSongChannel = null;
        currentResult = null;
        latestRequestId = ++requestCounter;
        showArt(CONFIG.defaultImage || DEFAULT_IMAGE_URL);
    }

    function resetForNewStation() {
        clearTimeout(channels.rt0.timer);
        clearTimeout(channels.rt1.timer);
        channels.rt0.lastText = null;
        channels.rt1.lastText = null;
        rtHasSong = false;
        psSeq = [];
        clearToDefault();
    }

    function stripKnownPrefix(text) {
        const match = text.match(/^([^:]{1,15}):\s*(.+)$/);
        if (!match) return text;
        const remainder = match[2];
        if (/\s[-–—]\s/.test(remainder)) {
            return remainder.trim();
        }
        return text;
    }

    function collapseRepeat(text) {
        const match = text.match(/^(.+?)(?:\s*[-–—,;|]?\s*\1)+$/i);
        return match ? match[1].trim() : text;
    }

    function parseArtistTitle(rawText) {
        if (!rawText) return null;

        let text = rawText.replace(/\s+/g, ' ').trim();
        text = text.split('|')[0].trim();
        text = stripKnownPrefix(text);
        text = collapseRepeat(text);

        if (!text || text.length < 4) return null;

        const separatorPattern = /\s[-–—]\s/;
        if (!separatorPattern.test(text)) return null;

        const match = separatorPattern.exec(text);
        const left = text.slice(0, match.index).trim();
        const right = text.slice(match.index + match[0].length).trim();

        if (!left || !right) return null;
        if (left.length < 2 || right.length < 2) return null;
        if (left.length > 60 || right.length > 60) return null;

        return { artist: left, title: right };
    }

    function applyResult(requestId, channelName, key, result) {
        if (requestId !== latestRequestId) return;
        if (!result || !result.found) return;

        currentSongKey = key;
        currentSongChannel = channelName;
        currentResult = {
            artist: result.artistName || '',
            title: result.trackName || '',
            album: result.collectionName || '',
            year: result.year || '',
            artwork: result.artwork,
            artworkBig: result.artworkBig || result.artwork,
            storeUrl: result.storeUrl || '',
            source: result.source || ''
        };
        showArt(result.artwork, result.artistName, result.trackName);
        addHistory(result);
    }

    function runLookup(channelName, key, params) {
        if (key === currentSongKey) return;

        const requestId = ++requestCounter;
        latestRequestId = requestId;

        if (localCache[key]) {
            applyResult(requestId, channelName, key, localCache[key]);
            return;
        }

        $.getJSON('/radiotext-coverart/get', params)
            .done(function (result) {
                localCache[key] = result;
                applyResult(requestId, channelName, key, result);
            })
            .fail(function () {
                console.warn('RadioText Cover Art: lookup failed for', params);
            });
    }

    function lookupArt(channelName, artist, title) {
        runLookup(channelName, `${artist.toLowerCase()}|||${title.toLowerCase()}`, { artist, title });
    }

    const PS_MAX_FRAMES = 24;
    const PS_STALE_MS = 15000;
    let psSeq = [];
    let rtHasSong = false;

    function psWordKey(text) {
        const words = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
            .split(/[^a-z0-9]+/).filter(Boolean);
        return Array.from(new Set(words)).sort().join(' ');
    }

    function mergePsChunks(chunks) {
        let out = chunks[0];
        for (let i = 1; i < chunks.length; i++) {
            const next = chunks[i];
            let merged = false;
            for (let k = Math.min(out.length, next.length) - 1; k >= 3; k--) {
                if (out.endsWith(next.slice(0, k))) {
                    out += next.slice(k);
                    merged = true;
                    break;
                }
            }
            if (!merged) out += ' ' + next;
        }
        return out.replace(/\s+/g, ' ').trim();
    }

    function handlePs(psRaw) {
        if (rtHasSong) return;
        const ps = (psRaw || '').toString().replace(/[_?]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!ps) return;

        const now = Date.now();
        const last = psSeq[psSeq.length - 1];
        if (last && last.text === ps) return;
        if (last && now - last.ts > PS_STALE_MS) psSeq = [];

        psSeq.push({ text: ps, ts: now });
        if (psSeq.length > PS_MAX_FRAMES) psSeq = [psSeq[psSeq.length - 1]];

        const texts = psSeq.map(function (f) { return f.text; });
        let j = -1;
        for (let i = 2; i < texts.length; i++) {
            if (texts[i] === texts[0]) { j = i; break; }
        }
        if (j < 0) return;

        const full = mergePsChunks(texts.slice(0, j));
        psSeq = [psSeq[psSeq.length - 1]];
        if (full.length < 6 || full.split(' ').length < 2) return;

        runLookup('ps', 'ps|||' + psWordKey(full), { q: full });
    }

    function processChannel(channelName, rawText) {
        const ch = channels[channelName];
        const normalized = (rawText || '').replace(/\s+/g, ' ').trim();
        if (normalized === ch.lastText) return;
        ch.lastText = normalized;

        clearTimeout(ch.timer);
        ch.timer = setTimeout(function () {
            settleChannel(channelName, normalized);
        }, CONFIG.stableDelay);
    }

    function settleChannel(channelName, normalized) {
        const pair = parseArtistTitle(normalized);
        const newKey = pair ? `${pair.artist.toLowerCase()}|||${pair.title.toLowerCase()}` : null;

        if (newKey && newKey === currentSongKey) {
            return;
        }

        if (channelName === currentSongChannel) {
            clearToDefault();
        }

        if (pair) {
            rtHasSong = true;
            lookupArt(channelName, pair.artist, pair.title);
        }
    }

    function handleParsedData(parsedData) {
        maybeMatchDesktopHeights();

        if (!settings.enabled) {
            if (typeof parsedData.freq !== 'undefined') lastFreq = parsedData.freq;
            return;
        }

        if (typeof parsedData.freq !== 'undefined') {
            if (lastFreq !== null && parsedData.freq !== lastFreq) {
                resetForNewStation();
            }
            lastFreq = parsedData.freq;
        }

        if (settings.source !== 'rt' && typeof parsedData.ps !== 'undefined') handlePs(parsedData.ps);

        const liveIsRt0 = parsedData.rt_flag === 0;
        const order = liveIsRt0 ? ['rt1', 'rt0'] : ['rt0', 'rt1'];

        if (settings.source === 'ps') return;

        order.forEach(function (channelName) {
            if (typeof parsedData[channelName] !== 'undefined') {
                processChannel(channelName, parsedData[channelName]);
            }
        });
    }

    function attachSocketListener() {
        if (!window.socket) {
            setTimeout(attachSocketListener, 250);
            return;
        }

        window.socket.addEventListener('message', function (event) {
            if (event.data === 'KICK') return;

            let parsedData;
            try {
                parsedData = JSON.parse(event.data);
            } catch (e) {
                return;
            }

            if (typeof parsedData.rt0 === 'undefined' && typeof parsedData.rt1 === 'undefined' &&
                typeof parsedData.freq === 'undefined' && typeof parsedData.ps === 'undefined') return;
            handleParsedData(parsedData);
        });
    }

    let resizeTimer = null;

    function init() {
        loadStorage();
        injectStyles();
        if (!createContainers()) {
            setTimeout(init, 250);
            return;
        }

        applyRtBoxStyle();
        setInterval(alignRtBox, 1000);
        $(window).on('resize orientationchange', alignRtBox);
        createModal();

        matchDesktopHeights();
        setTimeout(matchDesktopHeights, 1000);

        $(window).on('resize orientationchange', function () {
            if (window.innerWidth <= 768) resetDesktopStyles();
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(matchDesktopHeights, 200);
            setTimeout(matchDesktopHeights, 700);
        });

        attachSocketListener();
    }

    $(document).ready(init);

})();
