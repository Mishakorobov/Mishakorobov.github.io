/* SpeedCam Pro — Interactive Fleet Radar-Drone Agent (g.routerpay.ru physics & choreography) */
(function (global) {
    'use strict';

    var SOUND_STORAGE_KEY = 'speedcam_agent_sound';
    var reducedMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var unlocked = false;

    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
        global.addEventListener(
            ev,
            function () {
                unlocked = true;
            },
            { capture: true, passive: true }
        );
    });

    // ------------------------------------------------------------------
    // Easings & Math Utilities (matching g.routerpay.ru)
    // ------------------------------------------------------------------
    var EASE = {
        linear: function (t) { return t; },
        inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
        out: function (t) { return 1 - Math.pow(1 - t, 3); },
        in: function (t) { return t * t * t; },
        back: function (t) { return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); }
    };

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function cubicBezier(p0, p1, p2, p3, t) {
        var u = 1 - t;
        return {
            x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
            y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y
        };
    }

    function el(tag, cls, parent) {
        var node = document.createElement(tag);
        if (cls) node.className = cls;
        if (parent) parent.appendChild(node);
        return node;
    }

    function svgEl(tag, attrs, parent) {
        var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (var k in attrs) {
            if (Object.prototype.hasOwnProperty.call(attrs, k)) {
                node.setAttribute(k, attrs[k]);
            }
        }
        if (parent) parent.appendChild(node);
        return node;
    }

    // ------------------------------------------------------------------
    // Procedural Web Audio API sound engine (ON by default, mute-toggleable)
    // ------------------------------------------------------------------
    function createSoundEngine() {
        var ac = null;
        var master = null;
        var hum = null;
        var muted = false;
        try {
            muted = global.localStorage && global.localStorage.getItem(SOUND_STORAGE_KEY) === '0';
        } catch (_) {
            muted = false;
        }

        function ensureCtx() {
            if (muted || !unlocked) return null;
            var Ctx = global.AudioContext || global.webkitAudioContext;
            if (!Ctx) return null;
            if (!ac) {
                try {
                    ac = new Ctx();
                    master = ac.createGain();
                    master.gain.value = 0.22;
                    master.connect(ac.destination);
                } catch (_) {
                    return null;
                }
            }
            if (ac && ac.state === 'suspended' && ac.resume) {
                ac.resume().catch(function () {});
            }
            return ac;
        }

        function osc(freq, delay, dur, type, vol, freqEnd) {
            var ctx = ensureCtx();
            if (!ctx) return;
            var o = ctx.createOscillator();
            var g = ctx.createGain();
            var start = ctx.currentTime + (delay || 0);
            o.type = type || 'sine';
            o.frequency.setValueAtTime(freq, start);
            if (freqEnd) {
                o.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + dur);
            }
            g.gain.setValueAtTime(0.0001, start);
            g.gain.exponentialRampToValueAtTime(vol || 0.25, start + 0.015);
            g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
            o.connect(g);
            g.connect(master);
            o.start(start);
            o.stop(start + dur + 0.05);
        }

        function noise(dur, fStart, fEnd, vol) {
            var ctx = ensureCtx();
            if (!ctx) return;
            var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
            var buf = ctx.createBuffer(1, len, ctx.sampleRate);
            var ch = buf.getChannelData(0);
            for (var i = 0; i < len; i++) ch[i] = 2 * Math.random() - 1;
            var src = ctx.createBufferSource();
            var flt = ctx.createBiquadFilter();
            var g = ctx.createGain();
            var now = ctx.currentTime;
            src.buffer = buf;
            flt.type = 'bandpass';
            flt.Q.value = 1.2;
            flt.frequency.setValueAtTime(fStart, now);
            flt.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), now + dur);
            g.gain.setValueAtTime(0.0001, now);
            g.gain.exponentialRampToValueAtTime(vol, now + 0.35 * dur);
            g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
            src.connect(flt);
            flt.connect(g);
            g.connect(master);
            src.start(now);
        }

        function syncToggleButtons() {
            var btns = document.querySelectorAll('.sc-sound-toggle');
            btns.forEach(function (btn) {
                if (muted) {
                    btn.classList.add('muted');
                    btn.setAttribute('aria-pressed', 'false');
                    btn.textContent = '🔇 Без звука';
                } else {
                    btn.classList.remove('muted');
                    btn.setAttribute('aria-pressed', 'true');
                    btn.textContent = '🔊 Звук вкл';
                }
            });
        }

        return {
            init: function () {
                syncToggleButtons();
            },
            isMuted: function () {
                return muted;
            },
            toggle: function () {
                muted = !muted;
                try {
                    if (global.localStorage) {
                        global.localStorage.setItem(SOUND_STORAGE_KEY, muted ? '0' : '1');
                    }
                } catch (_) {}
                syncToggleButtons();
                if (muted) {
                    this.humOff();
                } else {
                    unlocked = true;
                    this.chirp();
                }
                return !muted;
            },
            syncButtons: syncToggleButtons,
            lock: function () {
                osc(880, 0, 0.07, 'square', 0.08);
                osc(1320, 0.08, 0.14, 'sine', 0.22);
            },
            humOn: function () {
                var ctx = ensureCtx();
                if (!ctx || hum) return;
                var o = ctx.createOscillator();
                var lfo = ctx.createOscillator();
                var lfoGain = ctx.createGain();
                var flt = ctx.createBiquadFilter();
                var g = ctx.createGain();
                o.type = 'sawtooth';
                o.frequency.value = 96;
                lfo.frequency.value = 1.25;
                lfoGain.gain.value = 40;
                lfo.connect(lfoGain);
                lfoGain.connect(o.frequency);
                flt.type = 'lowpass';
                flt.frequency.value = 420;
                g.gain.value = 0.0001;
                g.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.3);
                o.connect(flt);
                flt.connect(g);
                g.connect(master);
                o.start();
                lfo.start();
                hum = { o: o, lfo: lfo, g: g };
            },
            humOff: function () {
                if (hum && ac) {
                    var ref = hum;
                    hum = null;
                    ref.g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.25);
                    setTimeout(function () {
                        try {
                            ref.o.stop();
                            ref.lfo.stop();
                        } catch (_) {}
                    }, 320);
                }
            },
            materialize: function () {
                osc(420, 0, 0.55, 'triangle', 0.2, 1260);
                for (var i = 0; i < 6; i++) {
                    osc(1800 + 1400 * Math.random(), 0.08 + 0.06 * i, 0.09, 'sine', 0.07);
                }
            },
            whoosh: function (dur) {
                var d = dur || 0.7;
                noise(d, 300, 2600, 0.32);
                osc(180, 0, d, 'sine', 0.12, 90);
            },
            activate: function () {
                osc(96, 0, 0.45, 'sine', 0.65, 38);
                [523.25, 659.25, 783.99, 1046.5].forEach(function (f, idx) {
                    osc(f, 0.06 + 0.075 * idx, 1.0, 'triangle', 0.2);
                });
                osc(2093, 0.42, 0.7, 'sine', 0.09);
                noise(0.5, 5000, 900, 0.08);
            },
            tick: function () {
                osc(2200 + 600 * Math.random(), 0, 0.025, 'square', 0.035);
            },
            sparkle: function () {
                [1568, 1976, 2349, 2637, 3136].forEach(function (f, i) {
                    osc(f, 0.07 * i, 0.22, 'sine', 0.09);
                });
            },
            charge: function () {
                osc(220, 0, 0.7, 'sawtooth', 0.05, 880);
                osc(660, 0.55, 0.25, 'triangle', 0.14);
            },
            deny: function () {
                osc(440, 0, 0.11, 'square', 0.07, 330);
                osc(300, 0.12, 0.2, 'square', 0.07, 170);
                noise(0.18, 2400, 600, 0.05);
            },
            chirp: function () {
                osc(1200, 0, 0.08, 'sine', 0.18, 2200);
                osc(1800, 0.1, 0.1, 'sine', 0.16, 2600);
                osc(2400, 0.22, 0.12, 'triangle', 0.12, 1600);
            },
            land: function () {
                osc(130, 0, 0.3, 'sine', 0.5, 55);
                [783.99, 1046.5, 1318.5].forEach(function (f, i) {
                    osc(f, 0.03 + 0.06 * i, 0.8, 'triangle', 0.15);
                });
            }
        };
    }

    var sound = createSoundEngine();

    // ------------------------------------------------------------------
    // Stage Engine (exact rp-drone physics, laser SVG, orb, waves, in-place tap flip)
    // ------------------------------------------------------------------
    var DRONE_SVG =
        '<svg viewBox="-40 -40 80 80" aria-hidden="true">' +
        '  <defs>' +
        '    <linearGradient id="scBody" x1="0" y1="0" x2="0" y2="1">' +
        '      <stop offset="0" stop-color="#0E2A3A"/>' +
        '      <stop offset="1" stop-color="#050A12"/>' +
        '    </linearGradient>' +
        '    <linearGradient id="scRim" x1="0" y1="0" x2="1" y2="1">' +
        '      <stop offset="0" stop-color="#38BDF8"/>' +
        '      <stop offset="1" stop-color="#2563EB"/>' +
        '    </linearGradient>' +
        '    <radialGradient id="scEyeG">' +
        '      <stop offset="0" stop-color="#fff"/>' +
        '      <stop offset="0.45" stop-color="#9FF3FF"/>' +
        '      <stop offset="1" stop-color="#38BDF8" stop-opacity="0"/>' +
        '    </radialGradient>' +
        '    <linearGradient id="scFlameG" x1="0" y1="0" x2="0" y2="1">' +
        '      <stop offset="0" stop-color="#E9FDFF"/>' +
        '      <stop offset="0.35" stop-color="#38BDF8"/>' +
        '      <stop offset="1" stop-color="#2563EB" stop-opacity="0"/>' +
        '    </linearGradient>' +
        '  </defs>' +
        '  <ellipse class="sc-flame" cx="-15" cy="9" rx="2.8" ry="12" fill="url(#scFlameG)"/>' +
        '  <ellipse class="sc-flame" cx="15" cy="9" rx="2.8" ry="12" fill="url(#scFlameG)"/>' +
        '  <g class="sc-claws" stroke="#9DF6FF" stroke-width="2.2" stroke-linecap="round" fill="none">' +
        '    <path d="M-7 9 L-11 17 L-6 22"/>' +
        '    <path d="M7 9 L11 17 L6 22"/>' +
        '  </g>' +
        '  <path d="M-12 -12 L-25 -19 M12 -12 L25 -19" stroke="#2C6577" stroke-width="2.4" stroke-linecap="round"/>' +
        '  <ellipse class="sc-rotor" cx="-25" cy="-21" rx="12" ry="2.2" fill="rgba(159,243,255,.55)"/>' +
        '  <ellipse class="sc-rotor sc-rotor--r" cx="25" cy="-21" rx="12" ry="2.2" fill="rgba(159,243,255,.55)"/>' +
        '  <circle cx="-25" cy="-20" r="1.8" fill="#38BDF8"/>' +
        '  <circle cx="25" cy="-20" r="1.8" fill="#38BDF8"/>' +
        '  <path d="M0 -16 V-25" stroke="#2C6577" stroke-width="2" stroke-linecap="round"/>' +
        '  <circle class="sc-blink" cx="0" cy="-27" r="2.4" fill="#10B981"/>' +
        '  <rect x="-18" y="-16" width="36" height="27" rx="12" fill="url(#scBody)" stroke="url(#scRim)" stroke-width="1.8"/>' +
        '  <rect x="-14" y="-9.5" width="28" height="11" rx="5.5" fill="#05040F" stroke="rgba(56,189,248,.55)" stroke-width="1"/>' +
        '  <circle class="sc-eye" cx="-6" cy="-4" r="4.2" fill="url(#scEyeG)"/>' +
        '  <circle cx="5.5" cy="-4" r="1.9" fill="#38BDF8" opacity=".8"/>' +
        '  <rect x="-6" y="4.5" width="12" height="2" rx="1" fill="#10B981"/>' +
        '</svg>';

    function createStage(hostEl, opts) {
        opts = opts || {};
        if (getComputedStyle(hostEl).position === 'static') {
            hostEl.style.position = 'relative';
        }
        var oldLayer = hostEl.querySelector('.sc-layer');
        if (oldLayer) oldLayer.remove();

        var layer = el('div', 'sc-layer', hostEl);
        layer.setAttribute('aria-hidden', 'true');
        var holo = el('div', 'sc-holo', layer);
        var svg = svgEl('svg', { class: 'sc-svg' }, layer);
        var defs = svgEl('defs', {}, svg);
        var patId = 'scLines_' + Math.random().toString(36).slice(2, 7);
        var pat = svgEl('pattern', { id: patId, width: 4, height: 4, patternUnits: 'userSpaceOnUse' }, defs);
        svgEl('rect', { width: 4, height: 1.2, fill: 'rgba(56,189,248,0.42)' }, pat);

        var gScan = svgEl('g', { opacity: 0 }, svg);
        var scanned = svgEl('rect', { fill: 'url(#' + patId + ')', opacity: 0.55, width: 0 }, gScan);
        var scannedTint = svgEl('rect', { fill: 'rgba(56,189,248,0.08)', width: 0 }, gScan);
        var brackets = svgEl('path', { fill: 'none', stroke: '#38BDF8', 'stroke-width': 2, 'stroke-linecap': 'round' }, gScan);
        var beamPoly = svgEl('polygon', { fill: 'rgba(56,189,248,0.13)' }, gScan);
        var rayGlow = svgEl('line', { stroke: 'rgba(56,189,248,0.28)', 'stroke-width': 7, 'stroke-linecap': 'round' }, gScan);
        var rayCore = svgEl('line', { stroke: '#E9FDFF', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, gScan);
        var barGlow = svgEl('line', { stroke: 'rgba(56,189,248,0.35)', 'stroke-width': 10 }, gScan);
        var barCore = svgEl('line', { stroke: '#BFF7FF', 'stroke-width': 2 }, gScan);
        var hud = svgEl('text', { class: 'sc-hud' }, gScan);

        var gFx = svgEl('g', {}, svg);
        var ring = svgEl('circle', { class: 'sc-ring', fill: 'none', opacity: 0 }, gFx);
        var halo = el('div', 'sc-halo', layer);
        var core = el('div', 'sc-core', layer);

        var drone = el('div', 'sc-drone', layer);
        drone.title = 'Нажмите на дрона';
        drone.innerHTML = DRONE_SVG;

        var orb = el('div', 'sc-orb', layer);
        var waves = [el('div', 'sc-wave', layer), el('div', 'sc-wave sc-wave--v', layer)];

        var st = {
            x: 0,
            y: 0,
            tilt: 0,
            op: 0,
            bob: 0,
            thrust: 0.22,
            claw: 0,
            beam: 0,
            beamMax: 1,
            beamFn: null,
            carry: false,
            orbOff: 28,
            S: 62,
            orb: { x: 0, y: 0, s: 0, op: 0 },
            t0: performance.now()
        };

        var api = {
            host: hostEl,
            layer: layer,
            holo: holo,
            svg: svg,
            gFx: gFx,
            brackets: brackets,
            hud: hud,
            drone: drone,
            st: st,
            alive: true,
            token: 1,
            idle: false,
            flipping: false,
            hoverTarget: null,
            ringProgress: null,
            auraProgress: null,
            onResize: null
        };

        function resizeSvg() {
            var r = hostEl.getBoundingClientRect();
            svg.setAttribute('width', r.width);
            svg.setAttribute('height', r.height);
        }

        api.size = function (sz) {
            st.S = sz;
            st.orbOff = (24 * sz) / 80 + 14;
            drone.style.setProperty('--S', sz + 'px');
        };

        api.rect = function (target) {
            var hr = hostEl.getBoundingClientRect();
            var tr = target.getBoundingClientRect();
            return {
                l: tr.left - hr.left,
                t: tr.top - hr.top,
                r: tr.right - hr.left,
                b: tr.bottom - hr.top,
                w: tr.width,
                h: tr.height,
                cx: tr.left - hr.left + tr.width / 2,
                cy: tr.top - hr.top + tr.height / 2
            };
        };

        api.spaceRight = function () {
            var hr = hostEl.getBoundingClientRect();
            return global.innerWidth - hr.right;
        };

        api.clearScan = function () {
            scanned.setAttribute('width', 0);
            scannedTint.setAttribute('width', 0);
            brackets.setAttribute('d', '');
            brackets.setAttribute('stroke', '#38BDF8');
            hud.textContent = '';
        };

        api.setBrackets = function (scanRect, label, color) {
            var i = scanRect.l - 6;
            var a = scanRect.t - 4;
            var o = scanRect.r + 6;
            var c = scanRect.b + 4;
            var k = 10;
            brackets.setAttribute(
                'd',
                'M' + i + ' ' + (a + k) + 'V' + a + 'H' + (i + k) +
                ' M' + (o - k) + ' ' + a + 'H' + o + 'V' + (a + k) +
                ' M' + o + ' ' + (c - k) + 'V' + c + 'H' + (o - k) +
                ' M' + (i + k) + ' ' + c + 'H' + i + 'V' + (c - k)
            );
            brackets.setAttribute('stroke', color || '#38BDF8');
            hud.textContent = label || '';
            hud.setAttribute('x', i);
            hud.setAttribute('y', a - 7);
        };

        api.flash = function (kind) {
            layer.classList.remove('is-ok', 'is-bad');
            if (kind) layer.classList.add('is-' + kind);
        };

        api.cssAnim = function (node, cls, ms) {
            if (!node) return;
            node.style.setProperty('--d', (ms / 1000) + 's');
            node.classList.remove(cls);
            void node.offsetWidth;
            node.classList.add(cls);
            setTimeout(function () {
                node.classList.remove(cls);
                node.style.removeProperty('--d');
            }, ms + 60);
        };

        api.glitch = function () {
            api.cssAnim(drone, 'sc-glitch', 620);
        };

        api.wave = function (x, y, large) {
            waves.forEach(function (w, idx) {
                w.style.left = x + 'px';
                w.style.top = y + 'px';
                var sz = large ? 64 : 44;
                w.style.width = w.style.height = sz + 'px';
                w.style.margin = (-sz / 2) + 'px 0 0 ' + (-sz / 2) + 'px';
                setTimeout(function () {
                    if (!api.alive) return;
                    w.classList.remove('go');
                    void w.offsetWidth;
                    w.style.setProperty('--d', '0.9s');
                    w.classList.add('go');
                }, 150 * idx);
            });
        };

        api.check = function (tok) {
            if (tok !== api.token || !api.alive) throw 'cancel';
        };

        api.tween = function (durMs, onFrame, easeFn) {
            var tok = api.token;
            easeFn = easeFn || EASE.inOut;
            return new Promise(function (resolve, reject) {
                if (reducedMotion || durMs <= 0) {
                    onFrame(1, 1);
                    return resolve();
                }
                var tStart = performance.now();
                function step(now) {
                    if (tok !== api.token || !api.alive) return reject('cancel');
                    var p = Math.min(1, (now - tStart) / durMs);
                    onFrame(easeFn(p), p);
                    if (p < 1) {
                        global.requestAnimationFrame(step);
                    } else {
                        resolve();
                    }
                }
                global.requestAnimationFrame(step);
            });
        };

        api.wait = function (ms) {
            var tok = api.token;
            return new Promise(function (resolve, reject) {
                setTimeout(function () {
                    if (tok === api.token && api.alive) resolve();
                    else reject('cancel');
                }, ms);
            });
        };

        api.fly = function (dest, durMs, bend) {
            var start = { x: st.x, y: st.y };
            var prev = start;
            var c1 = { x: start.x + (bend ? bend.x1 : 20), y: start.y + (bend ? bend.y1 : -50) };
            var c2 = { x: dest.x + (bend ? bend.x2 : 50), y: dest.y + (bend ? bend.y2 : -60) };
            st.bob = 0;
            return api.tween(
                durMs,
                function (t) {
                    var pos = cubicBezier(start, c1, c2, dest, t);
                    var dx = pos.x - prev.x;
                    prev = pos;
                    st.x = pos.x;
                    st.y = pos.y;
                    st.tilt = Math.max(-24, Math.min(24, 3.2 * dx));
                    st.thrust = 0.35 + 0.75 * Math.sin(t * Math.PI);
                },
                EASE.inOut
            ).then(function () {
                st.tilt = 0;
                st.thrust = 0.28;
            });
        };

        api.particles = function (count, fromFn, toTarget, durMs, cls) {
            var list = [];
            for (var i = 0; i < count; i++) {
                var pNode = el('div', 'sc-p' + (cls ? ' ' + cls : ''), layer);
                var src = fromFn(i);
                list.push({ node: pNode, x: src.x, y: src.y, delay: 0.4 * Math.random() });
            }
            return api.tween(
                durMs,
                function (_, rawP) {
                    var dest = typeof toTarget === 'function' ? toTarget() : toTarget;
                    list.forEach(function (item) {
                        var localP = Math.max(0, Math.min(1, (rawP - item.delay) / (1 - item.delay)));
                        var e = EASE.in(localP);
                        var arc = 26 * Math.sin(localP * Math.PI) * (item.delay - 0.2);
                        var px = lerp(item.x, dest.x, e) + arc;
                        var py = lerp(item.y, dest.y, e) - arc;
                        item.node.style.transform =
                            'translate3d(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px,0) scale(' + (1 - 0.5 * e).toFixed(2) + ')';
                        item.node.style.opacity = localP >= 1 ? 0 : Math.min(1, 4 * localP);
                    });
                },
                EASE.linear
            ).then(
                function () {
                    list.forEach(function (item) { item.node.remove(); });
                },
                function (err) {
                    list.forEach(function (item) { item.node.remove(); });
                    throw err;
                }
            );
        };

        api.burstAt = function (cx, cy) {
            if (reducedMotion) return;
            for (var i = 0; i < 8; i++) {
                (function (idx) {
                    var dot = el('div', 'sc-burst', layer);
                    var ang = (idx / 8) * Math.PI * 2;
                    dot.style.left = cx + 'px';
                    dot.style.top = cy + 'px';
                    dot.style.setProperty('--dx', (44 * Math.cos(ang)).toFixed(1) + 'px');
                    dot.style.setProperty('--dy', (44 * Math.sin(ang)).toFixed(1) + 'px');
                    setTimeout(function () { dot.remove(); }, 800);
                })(i);
            }
        };

        api.starsOver = function (rect) {
            var gap = Math.min(30, rect.w / 7);
            var startX = rect.cx - (4 * gap) / 2;
            for (var i = 0; i < 5; i++) {
                (function (idx) {
                    var s = el('div', 'sc-star', layer);
                    s.textContent = '★';
                    s.style.left = (startX + idx * gap) + 'px';
                    s.style.top = (rect.t - 4) + 'px';
                    s.style.setProperty('--d', '1.5s');
                    s.style.animationDelay = (90 * idx) + 'ms';
                    setTimeout(function () { s.remove(); }, 1750 + 90 * idx);
                })(i);
            }
        };

        api.traceBorder = function (rect) {
            var x = rect.l - 4;
            var y = rect.t - 4;
            var w = rect.w + 8;
            var h = rect.h + 8;
            var rx = 14;
            var outer = svgEl('rect', {
                x: x, y: y, width: w, height: h, rx: rx,
                fill: 'none', stroke: '#10B981', 'stroke-width': 2.2, 'stroke-linecap': 'round'
            }, gFx);
            var glow = svgEl('rect', {
                x: x, y: y, width: w, height: h, rx: rx,
                fill: 'none', stroke: 'rgba(56,189,248,0.38)', 'stroke-width': 7
            }, gFx);
            var perim = 2 * (w + h - 4 * rx) + 2 * Math.PI * rx;
            [outer, glow].forEach(function (node) {
                node.style.strokeDasharray = perim;
                node.style.strokeDashoffset = perim;
            });
            return api.tween(
                780,
                function (t) {
                    [outer, glow].forEach(function (node) {
                        node.style.strokeDashoffset = (perim * (1 - t)).toFixed(1);
                    });
                },
                EASE.inOut
            ).then(function () {
                return api.tween(480, function (t) {
                    outer.setAttribute('opacity', 1 - t);
                    glow.setAttribute('opacity', 1 - t);
                }, EASE.linear);
            }).then(function () {
                outer.remove();
                glow.remove();
            });
        };

        // In-place tap barrel roll — keeps exact (st.x, st.y) hover position!
        drone.addEventListener('click', function (ev) {
            ev.stopPropagation();
            if (api.flipping || !api.alive) return;
            api.flipping = true;
            unlocked = true;
            sound.chirp();
            api.burstAt(st.x, st.y);

            var baseY = st.y;
            var baseTilt = st.tilt;
            var wasIdle = api.idle;
            api.idle = false;
            api.tween(
                650,
                function (t) {
                    st.tilt = baseTilt + 360 * t;
                    st.y = baseY - 18 * Math.sin(t * Math.PI);
                    st.thrust = 0.28 + 0.75 * Math.sin(t * Math.PI);
                },
                EASE.inOut
            ).then(
                function () {
                    st.tilt = 0;
                    st.thrust = 0.25;
                    st.y = baseY;
                    api.idle = wasIdle;
                    api.flipping = false;
                },
                function () {
                    st.tilt = 0;
                    st.thrust = 0.25;
                    api.idle = wasIdle;
                    api.flipping = false;
                }
            );
        });

        function renderLoop(now) {
            if (!api.alive) return;
            global.requestAnimationFrame(renderLoop);
            var t = (now - st.t0) / 1000;

            if (api.idle && api.hoverTarget && !api.flipping) {
                var dest = api.hoverTarget();
                if (dest) {
                    st.x += 0.15 * (dest.x - st.x);
                    st.y += 0.15 * (dest.y - st.y);
                }
            }

            var hoverX = reducedMotion ? 0 : 1.6 * Math.cos(1.3 * t) * st.bob;
            var hoverY = reducedMotion ? 0 : 3.2 * Math.sin(2.4 * t) * st.bob;
            var ix = st.x + hoverX;
            var iy = st.y + hoverY;

            drone.style.transform =
                'translate3d(' + ix.toFixed(1) + 'px,' + iy.toFixed(1) + 'px,0) rotate(' + st.tilt.toFixed(1) + 'deg)';
            drone.style.opacity = st.op;
            drone.style.setProperty('--thrust', st.thrust.toFixed(2));
            drone.style.setProperty('--claw', st.claw.toFixed(2));

            if (st.carry) {
                st.orb.x = ix;
                st.orb.y = iy + st.orbOff;
            }
            orb.style.transform =
                'translate3d(' + st.orb.x.toFixed(1) + 'px,' + st.orb.y.toFixed(1) + 'px,0) scale(' + st.orb.s.toFixed(3) + ')';
            orb.style.opacity = st.orb.op;

            if (api.ringProgress && st.op > 0.05) {
                var rp = api.ringProgress();
                if (rp) {
                    var rVal = 0.72 * st.S;
                    var circ = 2 * Math.PI * rVal;
                    ring.setAttribute('cx', ix);
                    ring.setAttribute('cy', iy);
                    ring.setAttribute('r', rVal);
                    ring.setAttribute('stroke-width', Math.max(2, 0.045 * st.S));
                    ring.setAttribute('stroke-dasharray', circ.toFixed(1));
                    ring.setAttribute('stroke-dashoffset', (circ * (1 - rp.k)).toFixed(1));
                    ring.style.opacity = (rp.op * st.op).toFixed(3);
                } else {
                    ring.style.opacity = 0;
                }
            } else {
                ring.style.opacity = 0;
            }

            if (api.auraProgress) {
                var ap = api.auraProgress();
                if (ap) {
                    var xf = 'translate3d(' + ix.toFixed(1) + 'px,' + iy.toFixed(1) + 'px,0) translate(-50%,-50%)';
                    halo.style.transform = xf;
                    halo.style.opacity = ap.haloOp;
                    halo.style.width = ap.haloSize.toFixed(1) + 'px';
                    halo.style.height = ap.haloSize.toFixed(1) + 'px';
                    halo.style.background = ap.haloBg;
                    if (ap.coreOp > 0) {
                        core.style.transform = xf;
                        core.style.opacity = ap.coreOp;
                        core.style.width = ap.coreSize.toFixed(1) + 'px';
                        core.style.height = ap.coreSize.toFixed(1) + 'px';
                        core.style.background = ap.coreBg;
                    } else {
                        core.style.opacity = 0;
                    }
                } else {
                    halo.style.opacity = 0;
                    core.style.opacity = 0;
                }
            }

            gScan.setAttribute('opacity', (st.beam * st.beamMax).toFixed(3));
            if (st.beam > 0 && st.beamFn) {
                var scale = st.S / 80;
                var origin = { x: ix - 6 * scale, y: iy - 4 * scale };
                var bm = st.beamFn(t, origin);
                beamPoly.setAttribute('points', bm.poly.map(function (pt) { return pt[0].toFixed(1) + ',' + pt[1].toFixed(1); }).join(' '));
                [rayCore, rayGlow].forEach(function (ln) {
                    ln.setAttribute('x1', origin.x);
                    ln.setAttribute('y1', origin.y);
                    ln.setAttribute('x2', bm.line[0]);
                    ln.setAttribute('y2', bm.line[1]);
                });
                [barCore, barGlow].forEach(function (ln) {
                    ln.setAttribute('x1', bm.bar[0]);
                    ln.setAttribute('x2', bm.bar[0]);
                    ln.setAttribute('y1', bm.bar[1]);
                    ln.setAttribute('y2', bm.bar[2]);
                });
                if (bm.scan) {
                    [scanned, scannedTint].forEach(function (rc) {
                        rc.setAttribute('x', bm.scan.l);
                        rc.setAttribute('y', bm.scan.t);
                        rc.setAttribute('height', bm.scan.h);
                        rc.setAttribute('width', Math.max(0, bm.scan.w));
                    });
                }
            }
        }

        resizeSvg();
        var ro = global.ResizeObserver ? new ResizeObserver(function () {
            resizeSvg();
            if (api.onResize) api.onResize();
        }) : null;
        if (ro) ro.observe(hostEl);
        global.requestAnimationFrame(renderLoop);

        api.destroy = function () {
            api.alive = false;
            api.token++;
            sound.humOff();
            if (ro) ro.disconnect();
            layer.remove();
        };

        return api;
    }

    // ------------------------------------------------------------------
    // Digit Odometer Helper (smooth vertical strip from rp-drone.js)
    // ------------------------------------------------------------------
    function animateOdometer(targetEl, targetValue) {
        if (!targetEl) return Promise.resolve();
        var str = String(Math.max(0, Math.floor(Number(targetValue) || 0)));
        targetEl.setAttribute('aria-label', str);
        targetEl.textContent = '';
        targetEl.classList.add('sc-odo');
        var strips = [];
        str.split('').forEach(function (ch) {
            var col = el('span', 'sc-odo-col', targetEl);
            col.setAttribute('aria-hidden', 'true');
            for (var round = 0; round < 3; round++) {
                for (var d = 0; d <= 9; d++) {
                    var cell = el('span', '', col);
                    cell.textContent = String(d);
                }
            }
            col.style.transform = 'translateY(0px)';
            strips.push({ col: col, digit: Number(ch) });
        });

        return new Promise(function (resolve) {
            global.requestAnimationFrame(function () {
                global.requestAnimationFrame(function () {
                    var maxDur = 0;
                    strips.forEach(function (item, idx) {
                        var dur = 950 + 210 * (strips.length - 1 - idx);
                        maxDur = Math.max(maxDur, dur);
                        item.col.style.transition = 'transform ' + dur + 'ms cubic-bezier(.12,.8,.2,1.04)';
                        item.col.style.transform = 'translateY(' + (-(20 + item.digit) * 18) + 'px)';
                    });
                    var t0 = performance.now();
                    function tickSound() {
                        var p = (performance.now() - t0) / maxDur;
                        if (p >= 1) return;
                        sound.tick();
                        setTimeout(tickSound, 50 + p * p * 190);
                    }
                    tickSound();
                    setTimeout(function () {
                        targetEl.classList.remove('odo-land');
                        void targetEl.offsetWidth;
                        targetEl.classList.add('odo-land');
                        resolve();
                    }, maxDur);
                });
            });
        });
    }

    // ------------------------------------------------------------------
    // 1. Order & Slot Management Integration (#fleet on docs/index.html)
    // ------------------------------------------------------------------
    function initOrderPage(apiBase) {
        sound.init();
        var fleetSec = document.getElementById('fleet');
        if (!fleetSec) return null;

        sound.syncButtons();
        var stage = createStage(fleetSec);
        var st = stage.st;
        var entered = false;
        var pollTimer = 0;
        var scanRect = null;
        var hoverAnchor = null;

        function computeParkingPos() {
            var submitBtn = document.getElementById('fleetOrderSubmitBtn');
            var hr = fleetSec.getBoundingClientRect();
            var sz = hr.width < 520 ? 48 : 60;
            stage.size(sz);
            if (!submitBtn) return { x: hr.width - 52, y: 92 };
            var br = stage.rect(submitBtn);
            return stage.spaceRight() >= 1.1 * sz
                ? { x: hr.width + 0.45 * sz, y: br.cy - 0.1 * sz }
                : { x: Math.min(br.r - 0.35 * sz, hr.width - 0.6 * sz), y: br.t - 0.55 * sz };
        }

        stage.hoverTarget = function () {
            return hoverAnchor || computeParkingPos();
        };
        stage.onResize = function () {
            if (!entered) return;
            hoverAnchor = null;
        };

        stage.st.beamFn = function (t, origin) {
            if (!scanRect) return { poly: [[origin.x, origin.y], [origin.x, origin.y], [origin.x, origin.y]], line: [origin.x, origin.y], bar: [origin.x, origin.y, origin.y], scan: null };
            var cyc = 1.45;
            var phase = (t % cyc) / cyc;
            var cx = lerp(scanRect.l, scanRect.r, 0.5 - 0.5 * Math.cos(phase * Math.PI * 2));
            return {
                poly: [[origin.x, origin.y], [cx, scanRect.t + 2], [cx, scanRect.b - 2]],
                line: [cx, scanRect.cy],
                bar: [cx, scanRect.t, scanRect.b],
                scan: { l: scanRect.l, t: scanRect.t, h: scanRect.h, w: cx - scanRect.l }
            };
        };

        function enterFleetStage() {
            if (entered) return;
            entered = true;
            var dst = computeParkingPos();
            var enterFrom = { x: dst.x + 110, y: Math.max(40, dst.y - 160) };
            st.x = enterFrom.x;
            st.y = enterFrom.y;
            st.op = 0;
            st.thrust = 1;
            sound.whoosh(0.75);
            stage.tween(
                850,
                function (t, rawP) {
                    var p = cubicBezier(enterFrom, { x: enterFrom.x - 40, y: enterFrom.y - 60 }, { x: dst.x + 30, y: dst.y - 25 }, dst, t);
                    st.x = p.x;
                    st.y = p.y;
                    st.tilt = lerp(-18, 0, t);
                    st.op = Math.min(1, 3 * rawP);
                    st.thrust = lerp(1, 0.26, t);
                },
                EASE.out
            ).then(function () {
                st.bob = 1;
                stage.idle = true;
            }).catch(function () {});
        }

        if (global.location.hash === '#fleet') {
            setTimeout(enterFleetStage, 180);
        }
        if (global.IntersectionObserver) {
            var obs = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) enterFleetStage();
                });
            }, { threshold: 0.15 });
            obs.observe(fleetSec);
        } else {
            enterFleetStage();
        }

        async function focusScan(targetEl, label, mode, holdMs) {
            enterFleetStage();
            var tok = ++stage.token;
            stage.idle = false;
            var r = stage.rect(targetEl);
            scanRect = r;
            var dst = {
                x: Math.max(46, Math.min(fleetSec.getBoundingClientRect().width - 42, r.r - 22)),
                y: Math.max(44, r.t - 34)
            };
            hoverAnchor = dst;
            stage.flash(mode === 'bad' ? 'bad' : mode === 'ok' ? 'ok' : null);
            stage.setBrackets(
                r,
                label,
                mode === 'bad' ? '#FF3B7F' : mode === 'ok' ? '#10B981' : '#38BDF8'
            );
            try {
                await stage.fly(dst, 560, { x1: -15, y1: -36, x2: 20, y2: -34 });
                stage.check(tok);
                st.bob = 1;
                stage.idle = true;
                if (mode === 'bad') {
                    stage.glitch();
                    stage.cssAnim(targetEl, 'sc-field-glitch', 420);
                    stage.wave(r.cx, r.cy);
                }
                await stage.tween(220, function (t) { st.beam = t; });
                stage.check(tok);
                await stage.wait(holdMs || 2400);
                stage.check(tok);
                await stage.tween(200, function (t) { st.beam = 1 - t; });
                stage.clearScan();
                stage.flash(null);
                hoverAnchor = null;
                stage.idle = false;
                await stage.fly(computeParkingPos(), 640);
                stage.check(tok);
                st.bob = 1;
                stage.idle = true;
            } catch (_) {}
        }

        return {
            highlightValidationError: function (targetEl, message) {
                unlocked = true;
                sound.deny();
                focusScan(targetEl, message, 'bad', 2500);
            },
            onOrderCreated: function (data, resultBoxEl, onActivated) {
                unlocked = true;
                sound.lock();
                var payBtn = resultBoxEl ? resultBoxEl.querySelector('a') : null;
                if (payBtn) payBtn.classList.add('sc-btn-ready');
                focusScan(resultBoxEl, 'Заказ создан • оплата Robokassa', '', 2800);

                if (pollTimer) {
                    clearInterval(pollTimer);
                    pollTimer = 0;
                }
                if (!data || !data.master_code) return;

                var attempts = 0;
                pollTimer = setInterval(function () {
                    attempts++;
                    if (attempts > 80) {
                        clearInterval(pollTimer);
                        pollTimer = 0;
                        return;
                    }
                    fetch(apiBase + '/api/fleet/status?code=' + encodeURIComponent(data.master_code))
                        .then(function (r) { return r.ok ? r.json() : null; })
                        .then(function (statusData) {
                            if (statusData && statusData.status === 'ACTIVE') {
                                clearInterval(pollTimer);
                                pollTimer = 0;
                                if (payBtn) payBtn.classList.remove('sc-btn-ready');
                                sound.activate();
                                var rect = stage.rect(resultBoxEl);
                                stage.wave(rect.cx, rect.cy, true);
                                stage.cssAnim(stage.holo, 'go', 950);
                                stage.starsOver(rect);
                                focusScan(resultBoxEl, 'Ключ автопарка активирован!', 'ok', 2800);

                                var dot = document.querySelector('#scFleetAgentBar .sc-agent-dot');
                                var label = document.getElementById('scAgentLabel');
                                if (dot) dot.classList.add('ok');
                                if (label) label.textContent = 'Радар-агент: заказ оплачен и ключ активирован';
                                if (typeof onActivated === 'function') onActivated(statusData);
                            }
                        })
                        .catch(function () {});
                }, 3000);
            },
            onLookupStatus: function (targetEl, statusData, errMsg) {
                unlocked = true;
                if (errMsg) {
                    sound.deny();
                    focusScan(targetEl, errMsg, 'bad', 2200);
                    return;
                }
                sound.lock();
                var label =
                    statusData.status === 'ACTIVE'
                        ? 'Активно • ' + statusData.seats_used_count + '/' + statusData.seats_total + ' ТС'
                        : 'Ожидает оплаты Robokassa';
                focusScan(targetEl, label, statusData.status === 'ACTIVE' ? 'ok' : '', 2400);
            },
            toggleSound: function () {
                return sound.toggle();
            }
        };
    }

    // ------------------------------------------------------------------
    // 2. Success / Key Issuance Integration (docs/success.html)
    // ------------------------------------------------------------------
    function initSuccessPage(opts) {
        sound.init();
        sound.syncButtons();

        var card = document.querySelector('.card');
        if (!card) return null;

        var apiBase = opts.apiBase;
        var orderId = opts.orderId || '';
        var fleetCode = (opts.fleetCode || '').trim().toUpperCase();
        var keyBox = document.getElementById('scFleetKeyBox');
        var keyTextEl = document.getElementById('scFleetKeyText');
        var seatsOdoEl = document.getElementById('scFleetSeatsOdo');
        var planEl = document.getElementById('scFleetPlanBadge');
        var descEl = document.getElementById('successDesc');
        var returnBtn = document.getElementById('returnBtn');
        var stepEls = {
            payment: document.getElementById('scStepPayment'),
            key: document.getElementById('scStepKey'),
            active: document.getElementById('scStepActive')
        };

        var stage = createStage(card);
        var st = stage.st;
        var resolved = false;
        var celebrating = false;
        var layout = null;

        function setStepState(which, mode) {
            var row = stepEls[which];
            if (!row) return;
            row.classList.remove('active', 'done');
            if (mode) row.classList.add(mode);
            var ind = row.querySelector('.sc-step-indicator');
            if (ind) {
                ind.textContent = mode === 'done' ? '✓' : mode === 'active' ? '•' : String(row.dataset.step || '');
            }
        }

        function showStepRow(which, mode) {
            var row = stepEls[which];
            if (!row) return;
            row.classList.remove('sc-step-hidden');
            row.classList.remove('sc-step-entering');
            void row.offsetWidth;
            row.classList.add('sc-step-entering');
            setStepState(which, mode);
        }

        function measureLayout() {
            var cardRect = card.getBoundingClientRect();
            var w = cardRect.width;
            var narrow = w < 460;
            var S = narrow ? 50 : 64;
            stage.size(S);

            var stepKeyRow = stepEls.key || stepEls.payment || card;
            var stepActiveRow = stepEls.active || stepKeyRow;
            var rk = stage.rect(stepKeyRow);
            var ra = stage.rect(stepActiveRow);
            var rkNode = stepKeyRow.querySelector('.sc-step-indicator') || stepKeyRow;
            var raNode = stepActiveRow.querySelector('.sc-step-indicator') || stepActiveRow;
            var rInd = stage.rect(raNode);
            var kbRect = keyBox ? stage.rect(keyBox) : ra;
            var spaceR = stage.spaceRight();

            var hoverStep = spaceR >= 1.15 * S
                ? { x: w + 0.62 * S, y: rk.cy - 0.1 * S }
                : { x: w - 0.45 * S, y: rk.t - 0.45 * S };

            var hoverFinal = spaceR >= 1.15 * S
                ? { x: w + 0.65 * S, y: kbRect.cy - 0.12 * S }
                : { x: w - 0.45 * S, y: kbRect.t - 0.55 * S };

            var scanLeft = stage.rect(rkNode).r + 10;
            var scanRight = Math.max(scanLeft + 80, spaceR >= 1.15 * S ? rk.r - 12 : hoverStep.x - 0.6 * S);

            layout = {
                W: w,
                S: S,
                narrow: narrow,
                scan: { l: scanLeft, r: scanRight, t: rk.t + 4, b: rk.b - 4, cy: rk.cy },
                hoverStep: hoverStep,
                hoverFinal: hoverFinal,
                dockApproach: { x: rInd.cx + 0.4 * S, y: rInd.cy - st.orbOff - 36 },
                dockInsert: { x: rInd.cx, y: rInd.cy - st.orbOff },
                ind3: rInd,
                keyBoxRect: kbRect,
                enterFrom: { x: w + 1.3 * S, y: Math.max(10, rk.t - 95) }
            };
            return layout;
        }

        function animateKeyDecode(targetEl, finalCode, durMs) {
            if (!targetEl) return Promise.resolve();
            var glyphs = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
            var chars = finalCode.split('');
            if (reducedMotion || durMs <= 0) {
                targetEl.textContent = finalCode;
                return Promise.resolve();
            }
            return new Promise(function (resolve) {
                var t0 = performance.now();
                function frame(now) {
                    var p = Math.min(1, (now - t0) / durMs);
                    var lockedCount = Math.floor(p * chars.length);
                    var out = '';
                    for (var i = 0; i < chars.length; i++) {
                        if (chars[i] === '-' || i < lockedCount) {
                            out += chars[i];
                        } else {
                            out += glyphs[Math.floor(Math.random() * glyphs.length)];
                        }
                    }
                    targetEl.textContent = out;
                    if (p < 1) {
                        global.requestAnimationFrame(frame);
                    } else {
                        targetEl.textContent = finalCode;
                        resolve();
                    }
                }
                global.requestAnimationFrame(frame);
            });
        }

        stage.hoverTarget = function () {
            if (!layout) return null;
            return resolved ? layout.hoverFinal : layout.hoverStep;
        };

        stage.onResize = function () {
            measureLayout();
            if (!resolved && layout && st.beam > 0) {
                stage.setBrackets(layout.scan, layout.narrow ? '' : 'Радар-агент · проверка Robokassa', '#38BDF8');
            }
        };

        var startTs = Date.now();
        var fadeDoneRing = 0;
        var ringActive = false;
        stage.ringProgress = function () {
            if (!ringActive || st.op <= 0.05) return null;
            if (resolved) {
                fadeDoneRing = Math.min(1, fadeDoneRing + 0.03);
                return fadeDoneRing >= 1 ? null : { k: 1, op: 0.85 * (1 - fadeDoneRing) };
            }
            var elapsed = (Date.now() - startTs) / 1000;
            return { k: Math.min(0.92, 0.15 + elapsed / 8), op: 0.85 };
        };

        st.beamFn = function (t, origin) {
            if (!layout) return { poly: [[origin.x, origin.y], [origin.x, origin.y], [origin.x, origin.y]], line: [origin.x, origin.y], bar: [origin.x, origin.y, origin.y], scan: null };
            var sc = layout.scan;
            var cyc = 1.65;
            var phase = (t % cyc) / cyc;
            var cx = lerp(sc.l, sc.r, 0.5 - 0.5 * Math.cos(phase * Math.PI * 2));
            return {
                poly: [[origin.x, origin.y], [cx, sc.t + 2], [cx, sc.b - 2]],
                line: [cx, sc.cy],
                bar: [cx, sc.t, sc.b],
                scan: { l: sc.l, t: sc.t, h: sc.b - sc.t, w: cx - sc.l }
            };
        };

        // Pre-position off-screen before drone fly-in so ring/drone never flash at (0,0)
        var preLay = measureLayout();
        st.x = preLay.enterFrom.x;
        st.y = preLay.enterFrom.y;
        st.op = 0;

        // Never display master key before all 3 steps are confirmed (layout space stays reserved)
        var noteEl = document.getElementById('successNote');
        if (keyBox) keyBox.classList.add('sc-slot-hidden');
        if (returnBtn) returnBtn.classList.add('sc-slot-hidden');
        if (noteEl) noteEl.classList.add('sc-slot-hidden');

        // Progressive row entrance & drone fly-in
        var enterPromise = (async function enterAndScan() {
            var tok = stage.token;
            try {
                await stage.wait(140);
                stage.check(tok);
                showStepRow('payment', 'active');
                await stage.wait(380);
                stage.check(tok);
                setStepState('payment', 'done');
                sound.lock();

                await stage.wait(280);
                stage.check(tok);
                showStepRow('key', 'active');

                var lay = measureLayout();
                st.x = lay.enterFrom.x;
                st.y = lay.enterFrom.y;
                st.op = 0;
                st.thrust = 1;
                sound.whoosh(0.8);

                await stage.tween(
                    780,
                    function (t, rawP) {
                        var pos = cubicBezier(
                            lay.enterFrom,
                            { x: lay.enterFrom.x - 40, y: Math.min(lay.enterFrom.y, lay.hoverStep.y) - 70 },
                            { x: lay.hoverStep.x + 30, y: lay.hoverStep.y - 20 },
                            lay.hoverStep,
                            t
                        );
                        st.tilt = lerp(-18, 0, t);
                        st.x = pos.x;
                        st.y = pos.y;
                        st.op = Math.min(1, 3 * rawP);
                        st.thrust = lerp(1, 0.25, t);
                    },
                    EASE.out
                );
                stage.check(tok);
                st.op = 1;
                st.bob = 1;
                stage.idle = true;
                startTs = Date.now();
                ringActive = true;

                lay = measureLayout();
                stage.setBrackets(lay.scan, lay.narrow ? '' : 'Радар-агент · проверка Robokassa', '#38BDF8');
                sound.lock();
                sound.humOn();
                await stage.tween(320, function (t) { st.beam = t; });
                stage.check(tok);
                await stage.wait(450);
            } catch (_) {}
        })();

        async function runCelebration(data) {
            if (celebrating) return;
            celebrating = true;
            await enterPromise;
            var tok = ++stage.token;
            st.op = 1;
            stage.idle = false;
            sound.humOff();

            try {
                // Fade out scanner beam from step 2 & mark step 2 done
                await stage.tween(240, function (t) { st.beam = Math.max(0, st.beam * (1 - t)); });
                stage.check(tok);
                stage.clearScan();
                setStepState('key', 'done');
                sound.lock();

                // Reveal step 3 ("Лицензия автопарка активна") before collecting & docking energy orb
                await stage.wait(220);
                stage.check(tok);
                showStepRow('active', 'active');
                await stage.wait(160);
                stage.check(tok);

                var lay = measureLayout();
                st.carry = true;
                st.orb.s = 0;
                st.orb.op = 0;
                sound.materialize();

                // Extend claws & siphon glowing particles into the energy orb
                await Promise.all([
                    stage.tween(320, function (t) { st.claw = t; }, EASE.out),
                    stage.particles(
                        16,
                        function () {
                            return { x: lerp(lay.scan.l, lay.scan.r, Math.random()), y: lerp(lay.scan.t, lay.scan.b, Math.random()) };
                        },
                        function () { return st.orb; },
                        720
                    ),
                    stage.wait(300).then(function () {
                        return stage.tween(440, function (t) {
                            st.orb.s = t;
                            st.orb.op = Math.min(1, 2 * t);
                        }, EASE.back);
                    })
                ]);
                stage.check(tok);
                await stage.wait(120);

                // Fly curved arc to step 3 & dock orb
                sound.whoosh(0.95);
                await stage.fly(lay.dockApproach, 840, { x1: 22, y1: -50, x2: 55, y2: -70 });
                stage.check(tok);
                await stage.tween(360, function (t) {
                    st.x = lerp(lay.dockApproach.x, lay.dockInsert.x, t);
                    st.y = lerp(lay.dockApproach.y, lay.dockInsert.y, t);
                }, EASE.out);
                stage.check(tok);

                st.carry = false;
                var dropStart = { x: st.orb.x, y: st.orb.y };
                await stage.tween(220, function (t) {
                    st.orb.x = lerp(dropStart.x, lay.ind3.cx, t);
                    st.orb.y = lerp(dropStart.y, lay.ind3.cy, t);
                    st.orb.s = lerp(1, 0.25, t);
                    st.orb.op = 1 - 0.9 * t;
                    st.claw = 1 - t;
                }, EASE.in);
                st.orb.op = 0;

                // Step 3 confirmed! Impact wave, card holo sweep & activate chord
                stage.flash('ok');
                setStepState('active', 'done');
                var ind3El = stepEls.active ? stepEls.active.querySelector('.sc-step-indicator') : null;
                stage.cssAnim(ind3El, 'sc-node-hit', 800);
                stage.wave(lay.ind3.cx, lay.ind3.cy, true);
                stage.cssAnim(stage.holo, 'go', 950);
                sound.activate();

                var dot = document.querySelector('.sc-agent-dot');
                var agentLbl = document.getElementById('scAgentLabel');
                if (dot) dot.classList.add('ok');
                if (agentLbl) agentLbl.textContent = 'Радар-агент: лицензия автопарка активна';
                if (descEl) {
                    descEl.textContent = 'Все проверки пройдены! Генерируем мастер-ключ автопарка...';
                }

                // Pause so user sees all 3 rows confirmed BEFORE master key appears
                await stage.wait(420);
                stage.check(tok);

                // Reveal master key card & decode code with drone particle infusion
                var resolvedCode = (data && data.master_code) ? String(data.master_code).trim().toUpperCase() : fleetCode;
                if (resolvedCode) fleetCode = resolvedCode;
                if (planEl && data) {
                    planEl.textContent = data.plan_type === 'LIFETIME' ? 'Навсегда' : '1 год';
                }
                if (keyTextEl) {
                    keyTextEl.textContent = '•••••-••••-••••';
                }
                if (keyBox) {
                    keyBox.classList.remove('sc-slot-hidden');
                    stage.cssAnim(keyBox, 'sc-btn-charge', 1100);
                }
                sound.charge();

                lay = measureLayout();
                resolved = true;
                var keyCenter = { x: lay.keyBoxRect.cx, y: lay.keyBoxRect.cy };

                await Promise.all([
                    stage.fly(lay.hoverFinal, 640, { x1: -15, y1: -30, x2: 35, y2: -25 }),
                    stage.particles(
                        18,
                        function () {
                            return { x: st.x + (Math.random() - 0.5) * 18, y: st.y + (Math.random() - 0.5) * 18 };
                        },
                        keyCenter,
                        720,
                        'sc-p--go'
                    ),
                    animateKeyDecode(keyTextEl, fleetCode || 'FLEET-XXXX-XXXX', 780),
                    (seatsOdoEl && data && data.seats_total)
                        ? animateOdometer(seatsOdoEl, data.seats_total)
                        : Promise.resolve()
                ]);
                stage.check(tok);

                if (descEl) {
                    descEl.textContent = 'Оплата через Robokassa подтверждена! Чек ФНС (422-ФЗ) отправлен на ваш E-mail.';
                }
                if (returnBtn) {
                    returnBtn.href = fleetCode
                        ? 'index.html?fleet_code=' + encodeURIComponent(fleetCode) + '#fleet'
                        : 'index.html#fleet';
                    returnBtn.classList.remove('sc-slot-hidden');
                }
                if (noteEl) {
                    noteEl.classList.remove('sc-slot-hidden');
                }

                lay = measureLayout();
                stage.wave(lay.keyBoxRect.cx, lay.keyBoxRect.cy, true);
                sound.sparkle();
                stage.starsOver(lay.keyBoxRect);
                await stage.traceBorder(lay.keyBoxRect);
                stage.check(tok);

                st.bob = 1;
                stage.idle = true;
            } catch (_) {}
        }

        var pollAttempts = 0;
        function checkOnce() {
            var query = fleetCode
                ? 'code=' + encodeURIComponent(fleetCode)
                : 'inv_id=' + encodeURIComponent(orderId);
            if (!fleetCode && !orderId) return Promise.resolve(null);
            return fetch(apiBase + '/api/fleet/status?' + query)
                .then(function (r) { return r.ok ? r.json() : null; })
                .catch(function () { return null; });
        }

        function stepPoll() {
            pollAttempts++;
            checkOnce().then(function (data) {
                if (data && data.master_code && !fleetCode) {
                    fleetCode = String(data.master_code).trim().toUpperCase();
                }
                if (data && data.status === 'ACTIVE') {
                    runCelebration(data);
                    return;
                }
                if (pollAttempts < 30) {
                    setTimeout(stepPoll, 2000);
                } else {
                    sound.humOff();
                    stage.clearScan();
                    ringActive = false;
                    stage.idle = false;
                    if (descEl) {
                        descEl.textContent =
                            'Оплата принята. Если статус обновляется дольше обычного, перейдите в раздел управления слотами.';
                    }
                    if (returnBtn) {
                        returnBtn.href = fleetCode
                            ? 'index.html?fleet_code=' + encodeURIComponent(fleetCode) + '#fleet'
                            : 'index.html#fleet';
                        returnBtn.classList.remove('sc-slot-hidden');
                    }
                }
            });
        }

        stepPoll();

        return {
            toggleSound: function () {
                return sound.toggle();
            },
            copyKey: function (btnEl) {
                if (!fleetCode) return;
                if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
                    global.navigator.clipboard.writeText(fleetCode).catch(function () {});
                }
                unlocked = true;
                sound.lock();
                if (btnEl) {
                    stage.cssAnim(btnEl, 'sc-btn-poke', 420);
                    var orig = btnEl.textContent;
                    btnEl.textContent = 'Скопировано!';
                    setTimeout(function () {
                        btnEl.textContent = orig;
                    }, 1800);
                }
            }
        };
    }

    global.SpeedCamFleetAgent = {
        sound: sound,
        animateOdometer: animateOdometer,
        initOrderPage: initOrderPage,
        initSuccessPage: initSuccessPage
    };
})(window);
