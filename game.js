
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

let beamAngle = 0;
let beamTarget = 0;
let crystalOffset = 0;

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
        description: "Alternate four-pole fields and focus drifting ions through the winding tube."
    },
    2: {
        target: 10,
        energy: 100,
        stability: 100,
        speed: 135,
        dampeners: 3,
        title: "THE OFF-BEAT FINALE",
        description: "Focus ions, avoid moving acoustic dampeners and balance the fragile crystal."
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

    activePole = 0;
    alternating = false;
    alternateTimer = 0;
    fieldPulse = 0;

    ions = [];
    particles = [];
    dampeners = [];

    for (let i = 0; i < settings.dampeners; i++) {
        dampeners.push({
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
        offset: (Math.random() - 0.5) * 28,
        offsetVelocity: 0,
        phase: Math.random() * Math.PI * 2,
        focusCharge: 0,
        trail: [],
        delay,
        radius: 5,
        alive: true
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

    const correctPole = positivePhase
        ? activePole === 0 || activePole === 2
        : activePole === 1 || activePole === 3;

    return correctPole;
}


function updateIon(ion, dt) {
    if (ion.delay > 0) {
        ion.delay -= dt;
        return;
    }

    const settings = levelSettings[currentLevel];

    ion.progress += dt * settings.speed / 900;

    const position = getTubePosition(ion.progress);

    ion.phase += dt * 3;

    ion.offsetVelocity += -ion.offset * 1.2 * dt;

    const insideChamber =
        position.x > 190 && position.x < 520;

    if (insideChamber) {
        const matched = isCorrectPole();
        const pole = poles[activePole];

        const pitchStrength = clamp(
            pole.pitch / 587,
            0.5,
            1
        );

        if (matched) {
            // Correct pole and phase: build focus charge.
            ion.focusCharge = Math.min(
                1.5,
                ion.focusCharge + dt
            );

            ion.offsetVelocity +=
                -ion.offset * 10 * pitchStrength * dt;

            ion.offsetVelocity *= 0.94;

        } else {
            // Wrong field: lose focus charge.
            ion.focusCharge = Math.max(
                0,
                ion.focusCharge - dt * 0.8
            );

            ion.offsetVelocity +=
                Math.sign(ion.offset || 1) *
                20 * pitchStrength * dt;
        }
    }

    ion.offsetVelocity *= Math.pow(0.90, dt * 60);

    ion.offset += ion.offsetVelocity * dt;

    ion.offset = clamp(ion.offset, -85, 85);

    const wobble = Math.sin(ion.phase) * 1.5;

    ion.x = position.x;
    ion.y = position.y + ion.offset + wobble;

    ion.trail.push({
        x: ion.x,
        y: ion.y
    });

    if (ion.trail.length > 12) {
        ion.trail.shift();
    }

    if (Math.abs(ion.offset) > 42) {
        stability -= dt * 8;
    }

    if (ion.progress >= 1) {

        // An ion needs both correct field control
        // and a stable path to reach the exit.
        if (
            ion.focusCharge >= 0.5 &&
            Math.abs(ion.offset) < 45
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

        } else {
            stability -= 8;
            playTone(150, 0.25);
        }

        ion.alive = false;
    }
}

function updateDampeners(dt) {
    dampeners.forEach(d => {
        d.phase += dt * d.speed;

        d.x = 570 + Math.sin(d.phase) * 110;
        d.y = 300 + Math.cos(d.phase * 1.3) * 68;

        d.active = Math.sin(d.phase * 2.2) > -0.15;

        if (!d.active) return;

        ions.forEach(ion => {
            if (ion.delay > 0 || !ion.alive) return;

            const dx = ion.x - d.x;
            const dy = ion.y - d.y;

            const distance = Math.hypot(dx, dy);

            if (distance < d.radius + ion.radius + 5) {
                ion.offsetVelocity += Math.sign(dy || 1) * 35;
                stability -= dt * 10;
            }
        });
    });
}

function updateCrystal(dt) {
    beamAngle +=
        (beamTarget - beamAngle) * Math.min(1, dt * 4);

    crystalOffset = Math.sin(beamAngle) * 45;

    if (currentLevel !== 2) return;

    const angle = Math.abs(beamAngle);

    if (angle > 0.24) stability -= dt * 17;
    if (angle > 0.45) stability -= dt * 25;

    stability = clamp(stability, 0, 100);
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

    energy -= dt * 0.4;

    updateDampeners(dt);

    ions.forEach(ion => updateIon(ion, dt));
    ions = ions.filter(ion => ion.alive);

    updateCrystal(dt);
    updateParticles(dt);

    // Update ion collection burst particles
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

    if (
        ions.length < 3 &&
        focused < levelSettings[currentLevel].target
    ) {
        spawnIon();
    }

    stability = clamp(stability, 0, 100);
    energy = clamp(energy, 0, 100);

    if (stability <= 0 || energy <= 0) {
        finishGame(false);
        return;
    }

    if (focused >= levelSettings[currentLevel].target) {
        if (
            currentLevel === 1 ||
            Math.abs(beamAngle) < 0.18
        ) {
            finishGame(true);
            return;
        }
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
    const x = 770;
    const y = 445;

    const beamWarning = Math.abs(beamAngle) > 0.18;
    const warningPulse = 0.5 + Math.sin(elapsed * 7) * 0.5;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(beamAngle);

    // Beam warning glow
    if (beamWarning) {
        ctx.shadowBlur = 12 + warningPulse * 15;
        ctx.shadowColor = "#ff5b65";
        ctx.strokeStyle = "#ff5b65";
    } else {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#d5e5ed";
    }

    ctx.fillStyle = "#9ab2c4";
    ctx.fillRect(-100, -5, 200, 10);

    ctx.strokeRect(-100, -5, 200, 10);

    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(-20, 55);
    ctx.lineTo(20, 55);
    ctx.closePath();

    ctx.fillStyle = "#4a687d";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(crystalOffset, -9);
    ctx.lineTo(crystalOffset + 17, -31);
    ctx.lineTo(crystalOffset, -52);
    ctx.lineTo(crystalOffset - 17, -31);
    ctx.closePath();

    ctx.fillStyle = "#a5eaff";
    ctx.shadowBlur = 18;
    ctx.shadowColor = "#5bd9ff";
    ctx.fill();

    ctx.shadowBlur = 0;

    ctx.strokeStyle = "#e1faff";
    ctx.stroke();

    ctx.restore();

    ctx.fillStyle = beamWarning ? "#ff737b" : "#e9bd71";
    ctx.font = "11px Orbitron";
    ctx.fillText("CRYSTAL BALANCE", 690, 520);

    if (beamWarning) {
        ctx.save();

        ctx.globalAlpha = 0.5 + warningPulse * 0.5;
        ctx.fillStyle = "#ff5b65";
        ctx.font = "11px Orbitron";
        ctx.fillText("! BEAM UNSTABLE !", 700, 540);

        ctx.restore();
    }
}

function drawCrystalBeam() {
    const x = 770;
    const y = 445;

    const beamWarning = Math.abs(beamAngle) > 0.18;
    const warningPulse = 0.5 + Math.sin(elapsed * 7) * 0.5;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(beamAngle);

    // Beam warning glow
    if (beamWarning) {
        ctx.shadowBlur = 12 + warningPulse * 15;
        ctx.shadowColor = "#ff5b65";
        ctx.strokeStyle = "#ff5b65";
    } else {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#d5e5ed";
    }

    ctx.fillStyle = "#9ab2c4";
    ctx.fillRect(-100, -5, 200, 10);

    ctx.strokeRect(-100, -5, 200, 10);

    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(-20, 55);
    ctx.lineTo(20, 55);
    ctx.closePath();

    ctx.fillStyle = "#4a687d";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(crystalOffset, -9);
    ctx.lineTo(crystalOffset + 17, -31);
    ctx.lineTo(crystalOffset, -52);
    ctx.lineTo(crystalOffset - 17, -31);
    ctx.closePath();

    ctx.fillStyle = "#a5eaff";
    ctx.shadowBlur = 18;
    ctx.shadowColor = "#5bd9ff";
    ctx.fill();

    ctx.shadowBlur = 0;

    ctx.strokeStyle = "#e1faff";
    ctx.stroke();

    ctx.restore();

    ctx.fillStyle = beamWarning ? "#ff737b" : "#e9bd71";
    ctx.font = "11px Orbitron";
    ctx.fillText("CRYSTAL BALANCE", 690, 520);

    if (beamWarning) {
        ctx.save();

        ctx.globalAlpha = 0.5 + warningPulse * 0.5;
        ctx.fillStyle = "#ff5b65";
        ctx.font = "11px Orbitron";
        ctx.fillText("! BEAM UNSTABLE !", 700, 540);

        ctx.restore();
    }
}

function drawCrystalBeam() {
    const x = 770;
    const y = 445;

    const beamWarning = Math.abs(beamAngle) > 0.18;
    const warningPulse = 0.5 + Math.sin(elapsed * 7) * 0.5;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(beamAngle);

    // Beam warning glow
    if (beamWarning) {
        ctx.shadowBlur = 12 + warningPulse * 15;
        ctx.shadowColor = "#ff5b65";
        ctx.strokeStyle = "#ff5b65";
    } else {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#d5e5ed";
    }

    ctx.fillStyle = "#9ab2c4";
    ctx.fillRect(-100, -5, 200, 10);

    ctx.strokeRect(-100, -5, 200, 10);

    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(-20, 55);
    ctx.lineTo(20, 55);
    ctx.closePath();

    ctx.fillStyle = "#4a687d";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(crystalOffset, -9);
    ctx.lineTo(crystalOffset + 17, -31);
    ctx.lineTo(crystalOffset, -52);
    ctx.lineTo(crystalOffset - 17, -31);
    ctx.closePath();

    ctx.fillStyle = "#a5eaff";
    ctx.shadowBlur = 18;
    ctx.shadowColor = "#5bd9ff";
    ctx.fill();

    ctx.shadowBlur = 0;

    ctx.strokeStyle = "#e1faff";
    ctx.stroke();

    ctx.restore();

    ctx.fillStyle = beamWarning ? "#ff737b" : "#e9bd71";
    ctx.font = "11px Orbitron";
    ctx.fillText("CRYSTAL BALANCE", 690, 520);

    if (beamWarning) {
        ctx.save();

        ctx.globalAlpha = 0.5 + warningPulse * 0.5;
        ctx.fillStyle = "#ff5b65";
        ctx.font = "11px Orbitron";
        ctx.fillText("! BEAM UNSTABLE !", 700, 540);

        ctx.restore();
    }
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

    // Ion Focus Lock Indicator
    const focusLocked = stability >= 75 && ionCount > 0;

    ctx.save();

    ctx.font = "13px Orbitron";
    ctx.textAlign = "center";

    ctx.fillStyle = focusLocked ? "#80e7a5" : "#8194a5";

    ctx.shadowBlur = focusLocked ? 15 : 0;
    ctx.shadowColor = "#80e7a5";

    ctx.fillText(
        focusLocked ? "◆ FOCUS LOCK ACTIVE ◆" : "FOCUS LOCK: SEARCHING",
        480,
        55
    );

    ctx.restore();

    if (currentLevel === 2) {
        ctx.fillStyle = "#f19a9c";
        ctx.font = "11px Orbitron";
        ctx.fillText("OFF-BEAT DAMPENERS ACTIVE", 610, 55);
    }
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

    // Counter animation when collection count changes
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
    // Low energy warning
if (energy <= 25) {
    $("energyValue").style.color = "#ff626f";
    $("energyValue").style.textShadow =
        "0 0 12px rgba(255, 98, 111, 0.8)";
} else {
    $("energyValue").style.color = "";
    $("energyValue").style.textShadow = "";
}
    $("stabilityValue").textContent = Math.round(stability) + "%";
    // Critical stability warning
if (stability <= 25) {
    $("stabilityValue").style.color = "#ff626f";
    $("stabilityValue").style.textShadow =
        "0 0 12px rgba(255, 98, 111, 0.8)";

    $("message").textContent = "⚠ CRITICAL STABILITY!";
} else {
    $("stabilityValue").style.color = "";
    $("stabilityValue").style.textShadow = "";
}

    $("stabilityBar").style.width = stability + "%";

    $("beamValue").textContent =
        (beamAngle * 57.3).toFixed(1) + "°";

    $("beamBar").style.width =
        Math.max(0, 100 - Math.abs(beamAngle) * 130) + "%";

    $("activePole").textContent = poles[activePole].name;
    $("pitchValue").textContent = poles[activePole].pitch + " Hz";

    document.querySelectorAll(".pole").forEach((button, index) => {
        button.classList.toggle("active", index === activePole);
    });

    $("balanceHint").textContent = currentLevel === 1
        ? "Crystal balance monitoring."
        : "Keep the beam close to level to protect the crystal.";

    $("message").textContent = isCorrectPole()
        ? "FOCUSING FIELD ACTIVE"
        : "FIELD NEEDS ADJUSTMENT";
}


function finishGame(won) {
    running = false;
    gameOver = true;

    // Golden celebration particles on victory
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
            : "EXPERIMENT<br>SUCCESSFUL"
        : "EXPERIMENT<br>FAILED";

    $("overlayText").textContent = won
        ? currentLevel === 1
            ? "First resonance achieved. Stage 02 introduces moving acoustic dampeners and crystal balancing."
            : "All ions focused successfully. The crystal remained balanced through the finale."
        : "The experiment lost stability. Adjust the quadrupole field and try again.";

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

    playTone(poles[index].pitch, 0.08);

    updateHUD();
    render();
}
function alternateField() {
    if (!running || paused || gameOver) return;

    alternating = !alternating;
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

    if (currentLevel === 2 && running && !paused) {
        if (event.key === "ArrowLeft") {
            event.preventDefault();
            beamTarget = clamp(beamTarget - 0.08, -0.55, 0.55);
        }

        if (event.key === "ArrowRight") {
            event.preventDefault();
            beamTarget = clamp(beamTarget + 0.08, -0.55, 0.55);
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

    if (
        currentLevel === 2 &&
        running &&
        !paused &&
        x > 650 &&
        y > 390
    ) {
        beamTarget = clamp((x - 770) / 180, -0.55, 0.55);
    }
});

// Initial screen.
resetLevel(1);
render();
