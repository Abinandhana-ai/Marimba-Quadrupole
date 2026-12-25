const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const $ = id => document.getElementById(id);

const overlay = $("overlay");
const mainBtn = $("mainBtn");

const W = 960;
const H = 600;

let running = false;
let paused = false;
let gameOver = false;
let currentLevel = 1;
let lastTime = 0;
let elapsed = 0;
let animationFrame = null;

let ions = [];
let collectionBursts = [];
let particles = [];
let dampeners = [];

let focused = 0;
let energy = 100;
let stability = 100;
let activePole = 0;
let alternating = false;
let alternateTimer = 0;
let fieldPulse = 0;
let phaseFlash = 0;

// Player input versions track whether the phase and pole have been selected.
let phaseInputVersion = 0;
let poleInputVersion = 0;
let failurePending = false;

let beamAngle = 0;
let beamTarget = 0;
let crystalOffset = 0;
let crystalOffsetVelocity = 0;
let crystalBalance = 100;
let crystalWarning = false;

let soundEnabled = true;
let audioContext = null;

const levelSettings = {
    1: {
        target: 10,
        energy: 100,
        stability: 100,
        speed: 105,
        dampeners: 0,
        title: "THE FIRST RESONANCE",
        description: "Use a fresh phase change and pole selection to focus each ion through the winding tube."
    },
    2: {
        target: 10,
        energy: 100,
        stability: 100,
        speed: 135,
        dampeners: 3,
        title: "THE OFF-BEAT FINALE",
        description: "Focus 10 drifting ions through the winding tube, avoid three moving off-beat acoustic dampeners, and keep the fragile crystal centered on the tilting beam."
    }
};

const tubePoints = [
    { x: 55, y: 300 },

    { x: 180, y: 300 },
    { x: 270, y: 230 },
    { x: 390, y: 230 },
    { x: 480, y: 330 },
    { x: 590, y: 330 },
    { x: 690, y: 250 },
    { x: 810, y: 250 },
    { x: 900, y: 300 }
];

const poles = [
    { x: 330, y: 185, name: "P1", pitch: 440 },
    { x: 420, y: 275, name: "P2", pitch: 494 },
    { x: 330, y: 365, name: "P3", pitch: 523 },
    { x: 240, y: 275, name: "P4", pitch: 587 }
];

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function playTone(frequency = 440, duration = 0.1) {
    if (!soundEnabled) return;

    try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;

        audioContext ||= new Audio();

        if (audioContext.state === "suspended") {
            audioContext.resume();
        }

        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();

        oscillator.frequency.value = frequency;
        oscillator.type = "sine";

        gain.gain.setValueAtTime(0.035, audioContext.currentTime);
        gain.gain.exponentialRampToValueAtTime(
            0.001,
            audioContext.currentTime + duration
        );

        oscillator.connect(gain);
        gain.connect(audioContext.destination);

        oscillator.start();
        oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
        console.warn("Audio unavailable:", error);
    }
}

function resetLevel(level) {
    currentLevel = level;

    const settings = levelSettings[level];

    focused = 0;
    energy = settings.energy;
    stability = settings.stability;

    elapsed = 0;
    beamAngle = 0;
    beamTarget = 0;
    crystalOffset = 0;
    crystalOffsetVelocity = 0;
    crystalBalance = 100;
    crystalWarning = false;

    activePole = 0;
    alternating = false;
    alternateTimer = 0;
    fieldPulse = 0;
    phaseFlash = 0;

    phaseInputVersion = 0;
    poleInputVersion = 0;
    failurePending = false;

    ions = [];
    collectionBursts = [];
    particles = [];
    dampeners = [];

    for (let i = 0; i < settings.dampeners; i++) {
        dampeners.push({
            id: i,
            x: 470 + i * 130,
            y: 300,
            radius: 19,
            phase: i * 2.1,
            speed: 1.1 + i * 0.25,
            active: true
        });
    }

    for (let i = 0; i < 3; i++) {
        spawnIon(i * 0.8);
    }

    $("levelLabel").textContent = "STAGE 0" + level;

    updateHUD();
}

function spawnIon(delay = 0) {
    ions.push({
        x: tubePoints[0].x,
        y: tubePoints[0].y,
        progress: 0,
        offset: (Math.random() - 0.5) * 16,
        offsetVelocity: 0,
        phase: Math.random() * Math.PI * 2,
        focusCharge: 0,
        trail: [],
        delay,
        radius: 5,
        alive: true,

        // Previously selected phase and pole inputs are accepted when
        // the ion reaches the quadrupole chamber.
        chamberEntered: false,
        phaseVersionAtEntry: 0,
        poleVersionAtEntry: 0,
        phaseInputSeen: false,
        poleInputSeen: false,
        controlValidated: false,

        // Prevent one moving dampener from repeatedly damaging
        // the same ion.
        dampenerHits: [],

        wallState: "",
        wallTimer: 0,
        wallDirection: 1
    });
}

function createCollectionBurst(x, y) {
    for (let i = 0; i < 14; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 100;

        collectionBursts.push({
            x: x,
            y: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.6,
            maxLife: 0.6,
            size: 2 + Math.random() * 3
        });
    }
}
function getTubePosition(progress) {
    const segments = tubePoints.length - 1;

    const value = clamp(progress, 0, 0.9999) * segments;
    const index = Math.floor(value);
    const t = value - index;

    const a = tubePoints[index];
    const b = tubePoints[index + 1];

    return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t
    };
}

function isCorrectPole() {
    const positivePhase = alternating;

    return positivePhase
        ? activePole === 0 || activePole === 2
        : activePole === 1 || activePole === 3;
}

function triggerWrongCombination(ion) {
    if (failurePending || !ion || !ion.alive) return;

    failurePending = true;
    ion.wallState = "wrong";
    ion.wallTimer = 0.48;
    ion.wallDirection = Math.sign(ion.offset || 1);

    // Make the ion visibly deflect toward the chamber wall.
    ion.offsetVelocity = ion.wallDirection * 150;

    playTone(145, 0.3);
}

function triggerWallMiss(ion) {
    if (!ion || !ion.alive || ion.wallState) return;

    ion.wallState = "miss";
    ion.wallTimer = 0.34;
    ion.wallDirection = Math.sign(ion.offset || 1);
    ion.offsetVelocity = ion.wallDirection * 120;

    stability = Math.max(0, stability - 12);
    playTone(190, 0.16);
}

function updateIon(ion, dt) {
    if (ion.delay > 0) {
        ion.delay -= dt;
        return;
    }

    // Show a short wall-impact/deflection animation before the ion
    // disappears or the incorrect-combination game over appears.
    if (ion.wallState) {
        ion.wallTimer -= dt;
        ion.y += ion.wallDirection * 155 * dt;
        ion.x -= 28 * dt;

        ion.trail.push({ x: ion.x, y: ion.y });
        if (ion.trail.length > 12) ion.trail.shift();

        if (ion.wallTimer <= 0) {
            ion.alive = false;

            if (ion.wallState === "wrong") {
                finishGame(false, "Incorrect phase and pole combination. The ion struck the chamber wall.");
            }
        }
        return;
    }

    if (failurePending) return;

    const settings = levelSettings[currentLevel];

    ion.progress += dt * settings.speed / 900;
    const position = getTubePosition(ion.progress);

    ion.phase += dt * 3;

    const insideChamber =
        position.x > 190 && position.x < 520;

    // Previously selected controls are valid when the ion enters the chamber.
    // The player does not need to repeat a correct selection at an exact moment.
    if (insideChamber && !ion.chamberEntered) {
        ion.chamberEntered = true;
        ion.phaseVersionAtEntry = phaseInputVersion;
        ion.poleVersionAtEntry = poleInputVersion;
        ion.phaseInputSeen = phaseInputVersion > 0;
        ion.poleInputSeen = poleInputVersion > 0;
    }

    if (insideChamber) {
        if (phaseInputVersion > ion.phaseVersionAtEntry) {
            ion.phaseInputSeen = true;
        }

        if (poleInputVersion > ion.poleVersionAtEntry) {
            ion.poleInputSeen = true;
        }

        // Both controls must be actively used for this ion.
        if (ion.phaseInputSeen && ion.poleInputSeen) {
            if (!isCorrectPole()) {
                triggerWrongCombination(ion);
                return;
            }

            ion.controlValidated = true;
        }

        if (ion.controlValidated) {
            ion.focusCharge = Math.min(1.5, ion.focusCharge + dt * 1.5);

            const pole = poles[activePole];
            const pitchStrength = clamp(pole.pitch / 587, 0.5, 1);

            ion.offsetVelocity +=
                -ion.offset * 22 * pitchStrength * dt;

            ion.offsetVelocity *= Math.pow(0.72, dt * 60);
        } else {
            // Without both controls, the ion drifts away from the
            // centre line and can strike the chamber wall.
            ion.offsetVelocity +=
                Math.sign(ion.offset || 1) * 18 * dt;
        }
    }

    ion.offsetVelocity *= Math.pow(0.90, dt * 60);
    ion.offset += ion.offsetVelocity * dt;
    ion.offset = clamp(ion.offset, -85, 85);

    const wobble = Math.sin(ion.phase) * 1.5;

    ion.x = position.x;
    ion.y = position.y + ion.offset + wobble;

    ion.trail.push({ x: ion.x, y: ion.y });
    if (ion.trail.length > 12) ion.trail.shift();

    // A correctly controlled ion is held near the centre. An
    // uncontrolled ion can hit the chamber wall.
    if (insideChamber && Math.abs(ion.offset) > 76) {
        triggerWallMiss(ion);
        return;
    }

    if (ion.progress >= 1) {
        if (
            ion.controlValidated &&
            ion.focusCharge >= 0.12 &&
            Math.abs(ion.offset) < 68
        ) {
            focused++;

            createCollectionBurst(ion.x, ion.y);

            for (let i = 0; i < 12; i++) {
                particles.push({
                    x: 900,
                    y: 300,
                    vx: (Math.random() - 0.5) * 130,
                    vy: (Math.random() - 0.5) * 130,
                    life: 0.7
                });
            }

            playTone(760, 0.22);
            ion.alive = false;
        } else {
            // An ion without both valid controls strikes the tube wall.
            // It is visibly deflected and never increases the counter.
            triggerWallMiss(ion);
        }
    }
}

function updateDampeners(dt) {
    dampeners.forEach((d, index) => {
        d.phase += dt * d.speed;

        d.x = 570 + Math.sin(d.phase) * 110;
        d.y = 300 + Math.cos(d.phase * 1.3) * 68;

        d.active = Math.sin(d.phase * 2.2) > -0.15;

        if (!d.active) return;

        ions.forEach(ion => {
            if (ion.delay > 0 || !ion.alive || ion.wallState) return;

            // A correctly focused ion is protected from all dampeners.
            if (ion.controlValidated) return;

            const dx = ion.x - d.x;
            const dy = ion.y - d.y;
            const distance = Math.hypot(dx, dy);

            if (
                distance < d.radius + ion.radius + 5 &&
                !ion.dampenerHits.includes(index)
            ) {
                ion.dampenerHits.push(index);
                ion.offsetVelocity += Math.sign(dy || 1) * 55;
                stability = Math.max(0, stability - 6);
                playTone(230, 0.08);
            }
        });
    });
}

function updateCrystal(dt) {
    if (currentLevel < 2) {
        beamAngle = 0;
        beamTarget = 0;
        crystalOffset = 0;
        crystalOffsetVelocity = 0;
        crystalBalance = 100;
        crystalWarning = false;
        return;
    }

    // The player adjusts the beam; small amphitheater vibrations
    // continuously disturb the fragile payload.
    const response = Math.min(1, dt * 5);
    beamAngle += (beamTarget - beamAngle) * response;

    const vibration =
        Math.sin(elapsed * 1.7) * 0.045 +
        Math.sin(elapsed * 2.9) * 0.025;
    const gravityForce = Math.sin(beamAngle + vibration) * 82;

    crystalOffsetVelocity += gravityForce * dt;
    crystalOffsetVelocity *= Math.pow(0.965, dt * 60);
    crystalOffset += crystalOffsetVelocity * dt;

    crystalBalance = clamp(100 - Math.abs(crystalOffset) * 1.45, 0, 100);
    crystalWarning = crystalBalance < 35;

    if (Math.abs(crystalOffset) >= 65) {
        finishGame(false, "CRYSTAL BALANCE LOST — The fragile payload slipped off the tilting beam.");
    }
}

function updateParticles(dt) {
    particles.forEach(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
    });

    particles = particles.filter(p => p.life > 0);
}


function update(dt) {
    if (!running || paused || gameOver) return;

    elapsed += dt;
    phaseFlash = Math.max(0, phaseFlash - dt * 2.5);
    fieldPulse = Math.max(0, fieldPulse - dt * 1.8);

    energy = Math.max(0, energy - dt * 0.4);

    // During a wrong-combination impact animation, freeze the other
    // ions and let the offending ion hit the chamber wall.
    if (failurePending) {
        const failedIon = ions.find(ion => ion.wallState === "wrong");
        if (failedIon) updateIon(failedIon, dt);
        updateParticles(dt);
        updateHUD();
        return;
    }

    ions.forEach(ion => updateIon(ion, dt));
    updateDampeners(dt);
    ions = ions.filter(ion => ion.alive);

    updateCrystal(dt);
    if (gameOver) return;
    updateParticles(dt);

    collectionBursts.forEach(particle => {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.life -= dt;
        particle.vx *= 0.97;
        particle.vy *= 0.97;
    });

    collectionBursts = collectionBursts.filter(
        particle => particle.life > 0
    );

    // Maintain up to three ions in flight until the target is reached.
    if (
        ions.length < 3 &&
        focused + ions.length < levelSettings[currentLevel].target
    ) {
        spawnIon();
    }

    stability = clamp(stability, 0, 100);
    energy = clamp(energy, 0, 100);

    if (stability <= 0 || energy <= 0) {
        finishGame(false, "Focus stability or field energy was depleted.");
        return;
    }

    if (focused >= levelSettings[currentLevel].target) {
        finishGame(true);
        return;
    }

    updateHUD();
}

function drawBackground() {
    ctx.fillStyle = "#081827";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#183047";
    ctx.lineWidth = 1;

    for (let x = 0; x < W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
    }

    for (let y = 0; y < H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
    }

    ctx.fillStyle = "#112b3e";
    ctx.beginPath();
    ctx.arc(330, 275, 125, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#38556c";
    ctx.lineWidth = 2;
    ctx.stroke();
}

function drawAmphitheater() {
    ctx.strokeStyle = "#233d52";
    ctx.lineWidth = 4;

    for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(330, 275, 150 + i * 18, Math.PI, Math.PI * 2);
        ctx.stroke();
    }

    ctx.fillStyle = "#d5b16c";
    ctx.font = "12px Orbitron";
    ctx.fillText("MARIMBA AMPHITHEATER", 45, 55);

    ctx.fillStyle = "#7b99b1";
    ctx.font = "11px Rajdhani";
    ctx.fillText("QUADRUPOLE FIELD CHAMBER", 45, 75);
}

function drawTube() {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.beginPath();

    tubePoints.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
    });

    ctx.strokeStyle = "#07101b";
    ctx.lineWidth = 37;
    ctx.stroke();

    ctx.strokeStyle = "#46647c";
    ctx.lineWidth = 26;
    ctx.stroke();

    ctx.strokeStyle = "#1d3448";
    ctx.lineWidth = 18;
    ctx.stroke();

    ctx.setLineDash([7, 10]);
    ctx.strokeStyle = "#8ab8d0";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#a8d5e8";
    ctx.beginPath();
    ctx.arc(900, 300, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#17334a";
    ctx.beginPath();
    ctx.arc(900, 300, 9, 0, Math.PI * 2);
    ctx.fill();
}

function drawQuadrupole() {
    ctx.save();
    ctx.translate(330, 275);

    ctx.strokeStyle = alternating ? "#e7b76d" : "#67c6e9";
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.7;

    for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 2);

        ctx.beginPath();
        ctx.ellipse(0, -75, 24, 48, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
    }

    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.fillStyle = "#132d43";
    ctx.fill();

    ctx.strokeStyle = "#a2c9dc";
    ctx.stroke();

    ctx.fillStyle = "#f1ca83";
    ctx.font = "11px Orbitron";
    ctx.textAlign = "center";
    ctx.fillText("Q", 0, 4);

    // Two-node quadrupole network: the nodes alternate with the field phase.
    ctx.save();
    ctx.strokeStyle = alternating ? "#e9bd71" : "#72d7ed";
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.moveTo(-48, 0);
    ctx.lineTo(48, 0);
    ctx.stroke();

    [
        { x: -48, label: "N1" },
        { x: 48, label: "N2" }
    ].forEach(node => {
        ctx.beginPath();
        ctx.arc(node.x, 0, 9, 0, Math.PI * 2);
        ctx.fillStyle = alternating ? "#e9bd71" : "#72d7ed";
        ctx.fill();
        ctx.strokeStyle = "#eafaff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "#071827";
        ctx.font = "7px Orbitron";
        ctx.textAlign = "center";
        ctx.fillText(node.label, node.x, 2.5);
    });
    ctx.restore();

    if (fieldPulse > 0) {
        ctx.save();
        ctx.globalAlpha = fieldPulse * 0.65;
        ctx.strokeStyle = alternating ? "#e7b76d" : "#67c6e9";
        ctx.lineWidth = 4 + fieldPulse * 5;
        ctx.shadowBlur = 25;
        ctx.shadowColor = ctx.strokeStyle;

        ctx.beginPath();
        ctx.arc(0, 0, 55 + (1 - fieldPulse) * 75, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
    }
    // Phase transition flash
if (phaseFlash > 0) {
    ctx.save();

    ctx.globalAlpha = phaseFlash * 0.35;
    ctx.fillStyle = alternating ? "#e9bd71" : "#72d7ed";
    ctx.shadowBlur = 30;
    ctx.shadowColor = ctx.fillStyle;

    ctx.beginPath();
    ctx.arc(0, 0, 100 + (1 - phaseFlash) * 45, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}
    ctx.restore();

    poles.forEach((pole, index) => {
        const selected = activePole === index;

        const phaseMatch = alternating
            ? index === 0 || index === 2
            : index === 1 || index === 3;

        const active = selected && phaseMatch;
        if (active) {
    ctx.save();

    const pulse = 0.5 + Math.sin(elapsed * 5) * 0.5;

    ctx.beginPath();
    ctx.arc(
        pole.x,
        pole.y,
        23 + pulse * 8,
        0,
        Math.PI * 2
    );

    ctx.strokeStyle = "#80e7a5";
    ctx.globalAlpha = 0.25 + pulse * 0.35;
    ctx.lineWidth = 3;
    ctx.shadowBlur = 20;
    ctx.shadowColor = "#80e7a5";
    ctx.stroke();

    ctx.restore();
}

        ctx.beginPath();
        ctx.arc(pole.x, pole.y, selected ? 19 : 13, 0, Math.PI * 2);

        ctx.fillStyle = active
            ? "#80e7a5"
            : selected
                ? "#f1c87f"
                : phaseMatch
                    ? "#67c6e9"
                    : "#426f8c";

        ctx.shadowBlur = selected ? 24 : phaseMatch ? 13 : 5;
        ctx.shadowColor = active ? "#80e7a5" : "#67c6e9";
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = selected ? "#ffffff" : "#8ab8d0";
        ctx.lineWidth = selected ? 2 : 1;
        ctx.stroke();

        ctx.fillStyle = "#071827";
        ctx.font = "10px Orbitron";
        ctx.textAlign = "center";
        ctx.fillText(pole.name, pole.x, pole.y + 4);
    });

    ctx.textAlign = "left";

    ctx.fillStyle = isCorrectPole() ? "#80e7a5" : "#f18b91";
    ctx.font = "11px Orbitron";
    ctx.fillText(
        isCorrectPole() ? "FOCUSING FIELD" : "DEFLECTING FIELD",
        245,
        425
    );
}

function drawIons() {
    ions.forEach(ion => {
        if (ion.delay > 0) return;

        ion.trail.forEach((point, index) => {
            const alpha = (index + 1) / ion.trail.length;

            ctx.beginPath();
            ctx.arc(point.x, point.y, 2 + alpha * 2, 0, Math.PI * 2);

            ctx.fillStyle = `rgba(74, 223, 255, ${alpha * 0.45})`;
            ctx.fill();
        });

        ctx.beginPath();
        ctx.arc(ion.x, ion.y, ion.radius, 0, Math.PI * 2);

        ctx.fillStyle = "#80e7ff";
        ctx.shadowBlur = 18;
        ctx.shadowColor = "#4adfff";
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = "#d5faff";
        ctx.lineWidth = 1;
        ctx.stroke();
    });
}
function drawCollectionBursts() {
    collectionBursts.forEach(particle => {
        const alpha = particle.life / particle.maxLife;

        ctx.save();

        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#e9bd71";
        ctx.shadowBlur = 15;
        ctx.shadowColor = "#e9bd71";

        ctx.beginPath();
        ctx.arc(
            particle.x,
            particle.y,
            particle.size,
            0,
            Math.PI * 2
        );
        ctx.fill();

        ctx.restore();
    });
}

function drawDampeners() {
    dampeners.forEach(d => {
        ctx.save();
        ctx.translate(d.x, d.y);

        const pulse = 0.5 + Math.sin(elapsed * 6 + d.x) * 0.5;

        ctx.strokeStyle = d.active ? "#f18b91" : "#6e6476";
        ctx.fillStyle = d.active ? "#542c40" : "#273448";
        ctx.lineWidth = 3;

        // Warning pulse ring
        if (d.active) {
            ctx.save();

            ctx.globalAlpha = 0.3 + pulse * 0.5;
            ctx.strokeStyle = "#ff6878";
            ctx.lineWidth = 2 + pulse * 2;
            ctx.shadowBlur = 15 + pulse * 12;
            ctx.shadowColor = "#ff6878";

            ctx.beginPath();
            ctx.arc(
                0,
                0,
                d.radius + 8 + pulse * 10,
                0,
                Math.PI * 2
            );
            ctx.stroke();

            ctx.restore();
        }

        ctx.beginPath();
        ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
        ctx.moveTo(0, -12);
        ctx.lineTo(0, 12);
        ctx.stroke();

        ctx.restore();
    });
}



function drawCrystalBeam() {
    // Level 1 is the introductory quadrupole lesson; the fragile
    // crystal-beam challenge begins in Level 2.
    if (currentLevel < 2) return;

    const x = 770;
    const y = 442;
    const beamLength = 148;

    ctx.save();

    // Support and central pivot.
    ctx.fillStyle = "#56758a";
    ctx.fillRect(x - 6, y + 5, 12, 35);
    ctx.fillStyle = "#d5b16c";
    ctx.beginPath();
    ctx.arc(x, y + 5, 10, 0, Math.PI * 2);
    ctx.fill();

    // Tilting beam and payload.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(beamAngle);

    ctx.shadowBlur = 12;
    ctx.shadowColor = "#e9bd71";
    ctx.fillStyle = "#d5b16c";
    ctx.fillRect(-beamLength / 2, -5, beamLength, 10);
    ctx.shadowBlur = 0;

    ctx.fillStyle = "#f1d69e";
    ctx.fillRect(-beamLength / 2 - 3, -9, 6, 18);
    ctx.fillRect(beamLength / 2 - 3, -9, 6, 18);

    ctx.save();
    ctx.translate(crystalOffset, -20);
    ctx.shadowBlur = 20;
    ctx.shadowColor = "#72e6ff";
    ctx.fillStyle = "#8cecff";
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(12, -3);
    ctx.lineTo(8, 12);
    ctx.lineTo(-8, 12);
    ctx.lineTo(-12, -3);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#e8fcff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Live crystal balance meter.
    ctx.textAlign = "center";
    ctx.font = "11px Orbitron";
    ctx.fillStyle = crystalWarning ? "#ff777f" : "#d5e5ed";
    ctx.fillText("CRYSTAL BALANCE", x, 390);

    ctx.fillStyle = "#243d50";
    ctx.fillRect(x - 75, 490, 150, 9);
    const balanceColor =
        crystalBalance > 60 ? "#80e7a5" :
        crystalBalance > 35 ? "#e9bd71" : "#ff626f";
    ctx.fillStyle = balanceColor;
    ctx.shadowBlur = 10;
    ctx.shadowColor = balanceColor;
    ctx.fillRect(x - 75, 490, 150 * crystalBalance / 100, 9);
    ctx.shadowBlur = 0;

    ctx.font = "10px Rajdhani";
    ctx.fillStyle = "#b8cbd8";
    ctx.fillText(`BALANCE ${Math.round(crystalBalance)}%`, x, 515);
    ctx.restore();
}

function drawParticles() {
    particles.forEach(p => {
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = "#f5ce87";
        ctx.fillRect(p.x, p.y, 3, 3);
    });

    ctx.globalAlpha = 1;
}


function drawHUD() {
    ctx.fillStyle = "#b2c8d8";
    ctx.font = "12px Orbitron";

    ctx.fillText(
        alternating ? "FIELD: POSITIVE PHASE" : "FIELD: NEGATIVE PHASE",
        45,
        110
    );

    ctx.fillStyle = alternating ? "#e9bd71" : "#72d7ed";
    ctx.beginPath();
    ctx.arc(260, 106, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#8eaabd";
    ctx.font = "12px Rajdhani";
    ctx.fillText("ION SOURCE", 55, 330);
    ctx.fillText("FOCUS EXIT", 840, 330);

    // Use the real game counter, not an undefined DOM variable.
    const focusLocked = stability >= 75 && focused > 0;

    ctx.save();
    ctx.font = "13px Orbitron";
    ctx.textAlign = "center";
    ctx.fillStyle = focusLocked ? "#80e7a5" : "#8194a5";
    ctx.shadowBlur = focusLocked ? 15 : 0;
    ctx.shadowColor = "#80e7a5";

    ctx.fillText(
        focusLocked ? "◆ FOCUS LOCK ACTIVE ◆" : "FOCUS LOCK: WAITING",
        480,
        55
    );
    ctx.restore();

    if (currentLevel >= 2) {
        ctx.fillStyle = "#f19a9c";
        ctx.font = "11px Orbitron";
        ctx.fillText(`${dampeners.length} OFF-BEAT DAMPENERS`, 610, 55);
    }

    ctx.fillStyle = "#b8cbd8";
    ctx.font = "10px Rajdhani";
    ctx.textAlign = "center";
    ctx.fillText(
        currentLevel >= 2
            ? "ION CONTROL: SPACE + POLE  |  CRYSTAL BALANCE: A / D"
            : "WHEN AN ION ENTERS: CHANGE PHASE + SELECT A POLE",
        480,
        575
    );
    ctx.textAlign = "left";
}

function render() {
    ctx.clearRect(0, 0, W, H);

    drawBackground();
    drawAmphitheater();
    drawTube();
    drawQuadrupole();
    drawIons();
    drawCollectionBursts();
    drawDampeners();
    drawCrystalBeam();
    drawParticles();
    drawHUD();
}



function updateHUD() {
    const ionCounter = $("ionCount");

    ionCounter.textContent =
        `${focused} / ${levelSettings[currentLevel].target}`;

    if (ionCounter.dataset.lastCount !== String(focused)) {
        ionCounter.dataset.lastCount = String(focused);

        ionCounter.style.transition = "transform 0.2s ease, color 0.2s ease";
        ionCounter.style.transform = "scale(1.2)";
        ionCounter.style.color = "#e9bd71";

        setTimeout(() => {
            ionCounter.style.transform = "scale(1)";
            ionCounter.style.color = "";
        }, 220);
    }

    $("energyValue").textContent = Math.round(energy) + "%";
    $("energyValue").style.color = energy <= 25 ? "#ff626f" : "";
    $("energyValue").style.textShadow =
        energy <= 25 ? "0 0 12px rgba(255, 98, 111, 0.8)" : "";

    $("stabilityValue").textContent = Math.round(stability) + "%";
    $("stabilityValue").style.color = stability <= 25 ? "#ff626f" : "";
    $("stabilityValue").style.textShadow =
        stability <= 25 ? "0 0 12px rgba(255, 98, 111, 0.8)" : "";

    $("stabilityBar").style.width = stability + "%";

    $("beamValue").textContent = currentLevel >= 2
        ? Math.round(crystalBalance) + "%"
        : "N/A";
    $("beamBar").style.width = (currentLevel >= 2 ? crystalBalance : 0) + "%";

    $("activePole").textContent = poles[activePole].name;
    $("pitchValue").textContent = poles[activePole].pitch + " Hz";

    document.querySelectorAll(".pole").forEach((button, index) => {
        button.classList.toggle("active", index === activePole);
    });

    $("balanceHint").textContent = currentLevel >= 2
        ? "A / D or LEFT / RIGHT: Keep the crystal centered on the tilting beam."
        : "Alternate the field and select the matching pole to focus each ion.";

    if (currentLevel >= 2 && crystalWarning) {
        $("message").textContent = "⚠ CRYSTAL DRIFT — CORRECT THE BEAM WITH A / D!";
    } else if (stability <= 25) {
        $("message").textContent = "⚠ CRITICAL FOCUS STABILITY!";
    } else if (failurePending) {
        $("message").textContent = "INCORRECT PHASE + POLE COMBINATION!";
    } else if (isCorrectPole()) {
        $("message").textContent = "FIELD MATCHED — APPLY BOTH CONTROLS FOR EACH ION";
    } else {
        $("message").textContent = "SELECT THE MATCHING POLE FOR THE ACTIVE PHASE";
    }
}

function finishGame(won, reason = "") {
    if (gameOver) return;

    running = false;
    gameOver = true;
    failurePending = false;

    if (won) {
        for (let i = 0; i < 70; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 60 + Math.random() * 180;

            particles.push({
                x: 480,
                y: 280,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1.5
            });
        }
    }

    overlay.classList.remove("hidden");

    $("overlayTitle").innerHTML = won
        ? currentLevel === 1
            ? "STAGE 01<br>COMPLETED"
            : "STAGE 02<br>COMPLETED"
        : "EXPERIMENT<br>FAILED";

    $("overlayText").textContent = won
        ? currentLevel === 1
            ? "All 10 ions focused. Stage 02 introduces moving off-beat dampeners and the fragile crystal-balancing challenge."
            : "All 10 ions focused and the crystal payload remained centered on the tilting beam."
        : reason || "The experiment lost focus stability. Adjust the quadrupole field and try again.";

    mainBtn.textContent = won && currentLevel === 1
        ? "ENTER STAGE 02"
        : "RETRY EXPERIMENT";

    playTone(won ? 680 : 120, 0.4);
}

function startGame() {
    if (gameOver) {
        if (
            currentLevel === 1 &&
            focused >= levelSettings[1].target
        ) {
            resetLevel(2);
        } else {
            resetLevel(currentLevel);
        }
    }

    overlay.classList.add("hidden");

    gameOver = false;
    running = true;
    paused = false;

    $("pauseBtn").textContent = "PAUSE";

    lastTime = performance.now();

    if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
    }

    animationFrame = requestAnimationFrame(loop);
}

function loop(timestamp) {
    if (!running) {
        render();
        animationFrame = null;
        return;
    }

    const dt = Math.min((timestamp - lastTime) / 1000, 0.04);
    lastTime = timestamp;

    if (!paused) {
        update(dt);
    }

    render();

    if (running) {
        animationFrame = requestAnimationFrame(loop);
    } else {
        animationFrame = null;
    }
}

function selectPole(index) {
    if (!running || paused || gameOver) return;
    if (index < 0 || index > 3) return;

    activePole = index;
    poleInputVersion++;

    playTone(poles[index].pitch, 0.08);

    updateHUD();
    render();
}
function alternateField() {
    if (!running || paused || gameOver) return;

    alternating = !alternating;
    phaseInputVersion++;
    phaseFlash = 1;
    fieldPulse = 1;
    alternateTimer = 0;

    energy = Math.max(0, energy - 0.3);

    playTone(alternating ? 620 : 310, 0.12);

    updateHUD();
    render();
}

function togglePause() {
    if (!running || gameOver) return;

    paused = !paused;

    $("pauseBtn").textContent = paused ? "RESUME" : "PAUSE";

    if (!paused) {
        lastTime = performance.now();
    }

    render();
}

function restartGame() {
    if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
        animationFrame = null;
    }

    resetLevel(1);

    running = false;
    paused = false;
    gameOver = false;

    overlay.classList.remove("hidden");

    $("overlayTitle").innerHTML = "MARIMBA<br>QUADRUPOLE";
    $("overlayText").textContent = levelSettings[1].description;

    mainBtn.textContent = "START EXPERIMENT";
    $("pauseBtn").textContent = "PAUSE";

    render();
}

// Pole buttons.
document.querySelectorAll(".pole").forEach(button => {
    button.addEventListener("click", () => {
        selectPole(Number(button.dataset.pole));
    });
});

// Main controls.
$("alternateBtn").addEventListener("click", alternateField);
$("pauseBtn").addEventListener("click", togglePause);
$("restartBtn").addEventListener("click", restartGame);

$("soundBtn").addEventListener("click", () => {
    soundEnabled = !soundEnabled;

    $("soundBtn").textContent =
        soundEnabled ? "SOUND: ON" : "SOUND: OFF";
});

mainBtn.addEventListener("click", startGame);

// Keyboard controls.
window.addEventListener("keydown", event => {
    if (event.code === "Space") {
        event.preventDefault();

        if (!event.repeat) {
            alternateField();
        }

        return;
    }

    if (event.key >= "1" && event.key <= "4") {
        selectPole(Number(event.key) - 1);
    }


    if (currentLevel >= 2 && running && !paused && !gameOver) {
        const key = event.key.toLowerCase();
        if (key === "arrowleft" || key === "a") {
            event.preventDefault();
            beamTarget = clamp(beamTarget - 0.035, -0.38, 0.38);
        } else if (key === "arrowright" || key === "d") {
            event.preventDefault();
            beamTarget = clamp(beamTarget + 0.035, -0.38, 0.38);
        }
    }

    if (event.key.toLowerCase() === "p") {
        togglePause();
    }
});

// Mouse controls.
canvas.addEventListener("click", event => {
    const rect = canvas.getBoundingClientRect();

    const x = (event.clientX - rect.left) * W / rect.width;
    const y = (event.clientY - rect.top) * H / rect.height;

    poles.forEach((pole, index) => {
        if (Math.hypot(x - pole.x, y - pole.y) < 25) {
            selectPole(index);
        }
    });
});

// Initial screen.
resetLevel(1);
render();