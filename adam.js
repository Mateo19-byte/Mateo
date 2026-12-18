// 1. Grab elements from index.html
const openBtn   = document.getElementById("adam-open");
const closeBtn  = document.getElementById("adam-close");
const panel     = document.getElementById("adam-panel");
const canvas    = document.getElementById("adam-canvas");
const statusEl  = document.getElementById("adam-status");
const micBtn    = document.getElementById("adam-mic");
const ctx       = canvas.getContext("2d");

// 2. Adam's 4 smooth visual states
const STATES = {
    idle:      { spinSpeed: 0.36, waveSpeed: 2.0, waveAmp: 0.022, scale: 1.00, pulseAmp: 0.014, pulseFreq: 1.3 },
    listening: { spinSpeed: 0.60, waveSpeed: 2.8, waveAmp: 0.036, scale: 1.05, pulseAmp: 0.024, pulseFreq: 2.3 },
    thinking:  { spinSpeed: 1.35, waveSpeed: 4.2, waveAmp: 0.032, scale: 0.92, pulseAmp: 0.028, pulseFreq: 3.9 },
    speaking:  { spinSpeed: 0.55, waveSpeed: 3.6, waveAmp: 0.055, scale: 1.04, pulseAmp: 0.042, pulseFreq: 7.5 }
};

let state      = "idle";
let current    = { ...STATES.idle };
let viewWidth  = 0;
let viewHeight = 0;
let frameId    = null;
let lastTime   = 0;
let spinAngle  = 0;
let waveTime   = 0;
let thinkTimer = null;

function lerp(from, to, factor) {
    return from + (to - from) * factor;
}

function setState(nextState, label) {
    state = STATES[nextState] ? nextState : "idle";
    statusEl.textContent = label || state;
    micBtn.classList.toggle("is-active", state === "listening");
    micBtn.textContent = state === "listening" ? "Stop" : "Talk";
}

// 3. One tiny round soft-white dot stamp (crisp circles + super fast!)
const dotSprite = document.createElement("canvas");
dotSprite.width  = 16;
dotSprite.height = 16;
const sctx = dotSprite.getContext("2d");
const dotGrad = sctx.createRadialGradient(8, 8, 1.5, 8, 8, 7.5);
dotGrad.addColorStop(0,    "rgba(255, 255, 255, 1)");
dotGrad.addColorStop(0.65, "rgba(255, 255, 255, 0.92)");
dotGrad.addColorStop(1,    "rgba(255, 255, 255, 0)");
sctx.fillStyle = dotGrad;
sctx.fillRect(0, 0, 16, 16);

// 4. Deterministic 3D fractal noise (fBM) — creates the cloth-like folds
function hash3(ix, iy, iz) {
    const s = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
    return s - Math.floor(s);
}

function smooth(t) {
    return t * t * (3 - 2 * t);
}

function noise3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);

    return lerp(
        lerp(
            lerp(hash3(ix, iy, iz),     hash3(ix + 1, iy, iz),     fx),
            lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx),
            fy
        ),
        lerp(
            lerp(hash3(ix, iy, iz + 1),     hash3(ix + 1, iy, iz + 1),     fx),
            lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx),
            fy
        ),
        fz
    ) * 2 - 1;
}

function fbm(x, y, z, octaves) {
    let val = 0, amp = 0.5, freq = 1;
    for (let o = 0; o < octaves; o++) {
        val += noise3(x * freq, y * freq, z * freq) * amp;
        freq *= 2.08;
        amp  *= 0.5;
    }
    return val;
}

// 5. Match canvas pixels to screen sharpness
function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewWidth  = window.innerWidth;
    viewHeight = window.innerHeight;
    canvas.width  = Math.round(viewWidth * dpr);
    canvas.height = Math.round(viewHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// 6. Build ONE single domain-warped dot-sphere (exact cloth-fold geometry of 1374.jpg)
function buildSphere() {
    const dots = [];
    const lats = 96;
    const lons = 120;

    for (let i = 1; i < lats; i++) {
        const lat = -Math.PI * 0.5 + (i / lats) * Math.PI;
        const y0 = Math.sin(lat);
        const rr0 = Math.cos(lat);
        const poleFade = Math.min(1, rr0 / 0.24);

        for (let j = 0; j < lons; j++) {
            const lon = (j / lons) * Math.PI * 2;
            const x0 = rr0 * Math.cos(lon);
            const z0 = rr0 * Math.sin(lon);

            const nx = x0 * 3.1, ny = y0 * 3.1, nz = z0 * 3.1;
            const n1 = fbm(nx + 1.1, ny - 0.8, nz + 2.3, 4);
            const n2 = fbm(nx * 2.2 - 3.2, ny * 2.2 + 1.7, nz * 2.2 - 0.5, 3);

            // Sideways domain warp bends rows into organic curved folds & veins
            const wx = fbm(nx + 5.2, ny, nz, 2) * 0.08;
            const wy = fbm(nx, ny + 5.2, nz, 2) * 0.08;
            const wz = fbm(nx, ny, nz + 5.2, 2) * 0.08;

            const px = x0 + wx, py = y0 + wy, pz = z0 + wz;
            const plen = Math.sqrt(px * px + py * py + pz * pz);

            const spray = Math.random() < 0.24
                ? Math.pow(Math.random(), 1.8) * 0.12 * (Math.random() < 0.78 ? 1 : -0.4)
                : 0;

            dots.push({
                x: px / plen,
                y: py / plen,
                z: pz / plen,
                baseR: 1 + n1 * 0.14 + n2 * 0.068,
                n1: n1,
                poleFade: poleFade,
                spray: spray,
                spraySize: Math.random() * 0.6,
                isSpark: Math.random() < 0.0018,
                phase: Math.random() * Math.PI * 2
            });
        }
    }
    return dots;
}

const sphereDots = buildSphere();

// 7. Draw one frame
function drawFrame(now) {
    const dt = lastTime ? Math.min((now - lastTime) * 0.001, 0.05) : 0;
    lastTime = now;

    const target = STATES[state];
    current.spinSpeed = lerp(current.spinSpeed, target.spinSpeed, 0.08);
    current.waveSpeed = lerp(current.waveSpeed, target.waveSpeed, 0.08);
    current.waveAmp   = lerp(current.waveAmp,   target.waveAmp,   0.08);
    current.scale     = lerp(current.scale,     target.scale,     0.08);
    current.pulseAmp  = lerp(current.pulseAmp,  target.pulseAmp,  0.08);
    current.pulseFreq = lerp(current.pulseFreq, target.pulseFreq, 0.08);

    spinAngle += current.spinSpeed * dt;
    waveTime  += current.waveSpeed * dt;

    ctx.clearRect(0, 0, viewWidth, viewHeight);

    const time     = now * 0.001;
    const minSide  = Math.min(viewWidth, viewHeight);
    const centerX  = viewWidth * 0.5;
    const centerY  = viewHeight * 0.5;
    const breathe  = 1 + Math.sin(time * current.pulseFreq) * current.pulseAmp;
    const radius   = minSide * 0.34 * current.scale * breathe;
    const dotScale = Math.max(0.75, Math.min(1.4, minSide / 640));
    const camera   = 4.6;

    // Spin around Y + gentle 3D sway around X so edge ribbons fold smoothly in view
    const tilt = Math.sin(spinAngle * 0.42) * 0.16;
    const cosY = Math.cos(spinAngle), sinY = Math.sin(spinAngle);
    const cosX = Math.cos(tilt),      sinX = Math.sin(tilt);

    // "screen" keeps tonal silver-gray fold ribbons instead of blowing out pure white
    ctx.globalCompositeOperation = "screen";

    for (let i = 0; i < sphereDots.length; i++) {
        const d = sphereDots[i];

        // 3D rotation
        const rx = d.x * cosY + d.z * sinY;
        const rz0 = -d.x * sinY + d.z * cosY;
        const ry = d.y * cosX - rz0 * sinX;
        const rz = d.y * sinX + rz0 * cosX;

        // Flowing wave ripple across the folded surface
        const liveWave =
            Math.sin(d.x * 5 + d.y * 3 + waveTime) * current.waveAmp +
            Math.cos(d.z * 6 - waveTime * 0.8) * (current.waveAmp * 0.5);

        const rim = Math.max(0, 1 - Math.abs(rz));
        let r = d.baseR + liveWave;
        let extraFade = 1;

        if (rim > 0.62 && d.spray !== 0) {
            r += d.spray;
            extraFade = Math.max(0.25, 1 - Math.abs(d.spray) * 4.5);
        }

        const persp = camera / (camera - rz * r);
        const sx = centerX + rx * r * radius * persp;
        const sy = centerY + ry * r * radius * persp;

        const peak = Math.max(0, Math.min(1, (d.n1 + 0.35) * 1.15));
        let alpha = (0.24 + peak * 0.14 + Math.pow(rim, 2.4) * (0.40 + peak * 0.44))
            * (0.38 + 0.62 * d.poleFade)
            * extraFade;
        let size = 0.96 + Math.pow(rim, 2.2) * 0.56;

        if (rim > 0.62 && d.spray !== 0) {
            size = 0.8 + d.spraySize;
        }
        if (d.isSpark) {
            alpha = 0.72 + 0.28 * Math.sin(time * 2.5 + d.phase);
            size = 1.65;
        }

        const dSize = size * 2.5 * dotScale;
        ctx.globalAlpha = Math.max(0, Math.min(0.95, alpha));
        ctx.drawImage(dotSprite, sx - dSize * 0.5, sy - dSize * 0.5, dSize, dSize);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
}

// 8. Voice output
function speak(text) {
    if (!("speechSynthesis" in window)) {
        setState("idle", text);
        return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate  = 1.0;
    utterance.pitch = 0.92;

    utterance.onstart = function () { setState("speaking", text); };
    utterance.onend   = function () { setState("idle", "Idle"); };
    utterance.onerror = function () { setState("idle", text); };

    window.speechSynthesis.speak(utterance);
}

// 9. Starter command brain
function handleCommand(rawText) {
    const text = rawText.trim();
    const lower = text.toLowerCase();

    if (lower.indexOf("time") !== -1) {
        speak("It is " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + ".");
    } else if (lower.indexOf("date") !== -1 || lower.indexOf("day") !== -1) {
        speak("Today is " + new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) + ".");
    } else if (lower.indexOf("who are you") !== -1 || lower.indexOf("your name") !== -1) {
        speak("I am Adam, running inside Mateo.");
    } else if (lower.indexOf("search ") === 0) {
        const query = text.slice(7).trim();
        speak("Searching Google for " + query + ".");
        setTimeout(function () {
            window.location.href = "https://www.google.com/search?q=" + encodeURIComponent(query);
        }, 1200);
    } else if (lower.indexOf("close") !== -1 || lower.indexOf("goodbye") !== -1) {
        closeAdam();
    } else {
        setState("thinking", "Thinking...");
        clearTimeout(thinkTimer);
        thinkTimer = setTimeout(function () {
            speak("I heard " + text + ". My full AI brain comes in the next lesson.");
        }, 900);
    }
}

// 10. Voice input (Chrome & Edge)
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRec) {
    recognition = new SpeechRec();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = function () {
        setState("listening", "Listening...");
    };

    recognition.onresult = function (event) {
        const heard = event.results[0][0].transcript;
        setState("thinking", heard);
        handleCommand(heard);
    };

    recognition.onerror = function (event) {
        if (event.error === "no-speech") {
            setState("idle", "No speech heard. Try again.");
        } else if (event.error === "network") {
            setState("idle", "Speech needs a stronger internet connection.");
        } else {
            setState("idle", "Mic error: " + event.error);
        }
    };

    recognition.onend = function () {
        if (state === "listening") setState("idle", "Idle");
    };
}

micBtn.addEventListener("click", function () {
    if (!recognition) {
        setState("idle", "Voice input needs Chrome or Edge.");
        return;
    }
    if (state === "listening") {
        recognition.stop();
        return;
    }
    window.speechSynthesis && window.speechSynthesis.cancel();
    try {
        recognition.start();
    } catch (error) {
        setState("idle", "Could not start microphone.");
    }
});

// 11. Animation & open/close controls
function loop(now) {
    drawFrame(now);
    frameId = requestAnimationFrame(loop);
}

function start() {
    if (frameId !== null) return;
    lastTime = performance.now();
    frameId = requestAnimationFrame(loop);
}

function stop() {
    clearTimeout(thinkTimer);
    if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (recognition && state === "listening") recognition.stop();
}

function closeAdam() {
    panel.hidden = true;
    stop();
    setState("idle", "Idle");
}

openBtn.addEventListener("click", function () {
    panel.hidden = false;
    resizeCanvas();
    setState("idle", "Idle");
    start();
});

closeBtn.addEventListener("click", closeAdam);

document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !panel.hidden) closeAdam();
});

window.addEventListener("resize", function () {
    if (!panel.hidden) resizeCanvas();
});