"use strict";

/* ======================================================
   COMPLETE 6-PHASE TRACK DATABASE (23 Tracks)
   ====================================================== */
const BEATLES_6_PHASE_TRACKS = [
    // Phase 1: Beatlemania (1964) — Tracks 1-5
    { id: "p1-track-1", num: 1, phaseNum: 1, phaseName: "Phase 1: Beatlemania", phaseEra: "1964", title: "I Want to Hold Your Hand", album: "Meet The Beatles!", year: 1964, duration: "2:24", scale: "G major", chords: ["G", "Em", "C", "D"], vocalLead: "John & Paul", audioFile: "/assets/audio/The Beatles - Come Together.mp3", description: "The breakthrough US hit that launched Beatlemania." },
    { id: "p1-track-2", num: 2, phaseNum: 1, phaseName: "Phase 1: Beatlemania", phaseEra: "1964", title: "She Loves You", album: "Beatles for Sale", year: 1964, duration: "2:22", scale: "E major", chords: ["E", "A", "B7"], vocalLead: "John & Paul", audioFile: null, description: "Iconic 'yeah, yeah, yeah' refrain." },
    { id: "p1-track-3", num: 3, phaseNum: 1, phaseName: "Phase 1: Beatlemania", phaseEra: "1964", title: "A Hard Day's Night", album: "A Hard Day's Night", year: 1964, duration: "2:32", scale: "G major", chords: ["G", "C", "D", "F"], vocalLead: "John Lennon", audioFile: null, description: "Title track from the film and album." },
    { id: "p1-track-4", num: 4, phaseNum: 1, phaseName: "Phase 1: Beatlemania", phaseEra: "1964", title: "Can't Buy Me Love", album: "A Hard Day's Night", year: 1964, duration: "2:16", scale: "C major", chords: ["C", "F", "G"], vocalLead: "Paul McCartney", audioFile: null, description: "Upbeat rocker recorded in Paris." },
    { id: "p1-track-5", num: 5, phaseNum: 1, phaseName: "Phase 1: Beatlemania", phaseEra: "1964", title: "Eight Days a Week", album: "Beatles for Sale", year: 1964, duration: "2:45", scale: "D major", chords: ["D", "G", "A", "Bm"], vocalLead: "John & Paul", audioFile: null, description: "One of the first songs to fade in." },

    // Phase 2: Help! & Rubber Soul (1965) — Tracks 6-9
    { id: "p2-track-6", num: 6, phaseNum: 2, phaseName: "Phase 2: Help! & Rubber Soul", phaseEra: "1965", title: "Help!", album: "Help!", year: 1965, duration: "2:19", scale: "A major", chords: ["A", "D", "E", "F#m"], vocalLead: "John Lennon", audioFile: null, description: "Title track from the film and album." },
    { id: "p2-track-7", num: 7, phaseNum: 2, phaseName: "Phase 2: Help! & Rubber Soul", phaseEra: "1965", title: "Yesterday", album: "Help!", year: 1965, duration: "2:05", scale: "F major", chords: ["F", "Em7", "A7", "Dm", "Bb"], vocalLead: "Paul McCartney", audioFile: null, description: "Most covered song in history." },
    { id: "p2-track-8", num: 8, phaseNum: 2, phaseName: "Phase 2: Help! & Rubber Soul", phaseEra: "1965", title: "In My Life", album: "Rubber Soul", year: 1965, duration: "2:27", scale: "A major", chords: ["A", "E", "F#m", "D", "B7"], vocalLead: "John Lennon", audioFile: null, description: "Paul's baroque piano solo." },
    { id: "p2-track-9", num: 9, phaseNum: 2, phaseName: "Phase 2: Help! & Rubber Soul", phaseEra: "1965", title: "Norwegian Wood", album: "Rubber Soul", year: 1965, duration: "2:05", scale: "E major", chords: ["E", "B7", "G", "D", "A"], vocalLead: "John Lennon", audioFile: null, description: "First Western pop use of sitar." },

    // Phase 3: Revolver & Sgt. Pepper (1966–1967) — Tracks 10-13
    { id: "p3-track-10", num: 10, phaseNum: 3, phaseName: "Phase 3: Revolver & Sgt. Pepper", phaseEra: "1966–1967", title: "Eleanor Rigby", album: "Revolver", year: 1966, duration: "2:08", scale: "E minor", chords: ["Em", "C"], vocalLead: "Paul McCartney", audioFile: null, description: "String octet arrangement, no Beatles instruments." },
    { id: "p3-track-11", num: 11, phaseNum: 3, phaseName: "Phase 3: Revolver & Sgt. Pepper", phaseEra: "1966–1967", title: "Tomorrow Never Knows", album: "Revolver", year: 1966, duration: "3:01", scale: "C major", chords: ["C", "Bb"], vocalLead: "John Lennon", audioFile: null, description: "Tape loops, reversed instruments, drone." },
    { id: "p3-track-12", num: 12, phaseNum: 3, phaseName: "Phase 3: Revolver & Sgt. Pepper", phaseEra: "1966–1967", title: "Lucy in the Sky with Diamonds", album: "Sgt. Pepper's Lonely Hearts Club Band", year: 1967, duration: "3:31", scale: "A major", chords: ["A", "Bb", "C", "G", "D"], vocalLead: "John Lennon", audioFile: null, description: "Psychedelic imagery, Mellotron flutes." },
    { id: "p3-track-13", num: 13, phaseNum: 3, phaseName: "Phase 3: Revolver & Sgt. Pepper", phaseEra: "1966–1967", title: "A Day in the Life", album: "Sgt. Pepper's Lonely Hearts Club Band", year: 1967, duration: "5:33", scale: "G major", chords: ["G", "E7", "Am", "D", "F", "C"], vocalLead: "John & Paul", audioFile: null, description: "Orchestral crescendo and final piano chord." },

    // Phase 4: Magical Mystery Tour & White Album (1967–1968) — Tracks 14-17
    { id: "p4-track-14", num: 14, phaseNum: 4, phaseName: "Phase 4: Magical Mystery & White Album", phaseEra: "1967–1968", title: "All You Need Is Love", album: "Magical Mystery Tour", year: 1967, duration: "3:49", scale: "G major", chords: ["G", "D", "C", "Em", "Am"], vocalLead: "John Lennon", audioFile: null, description: "Our World satellite broadcast, 1967." },
    { id: "p4-track-15", num: 15, phaseNum: 4, phaseName: "Phase 4: Magical Mystery & White Album", phaseEra: "1967–1968", title: "Hello, Goodbye", album: "Magical Mystery Tour", year: 1967, duration: "3:27", scale: "C major", chords: ["C", "Dm", "F", "G"], vocalLead: "Paul McCartney", audioFile: null, description: "UK Christmas number one, 1967." },
    { id: "p4-track-16", num: 16, phaseNum: 4, phaseName: "Phase 4: Magical Mystery & White Album", phaseEra: "1967–1968", title: "While My Guitar Gently Weeps", album: "The Beatles (White Album)", year: 1968, duration: "4:46", scale: "A minor", chords: ["Am", "G", "D", "A", "E"], vocalLead: "George Harrison", audioFile: null, description: "Eric Clapton on lead guitar." },
    { id: "p4-track-17", num: 17, phaseNum: 4, phaseName: "Phase 4: Magical Mystery & White Album", phaseEra: "1967–1968", title: "Blackbird", album: "The Beatles (White Album)", year: 1968, duration: "2:19", scale: "G major", chords: ["G", "Am", "B7", "C"], vocalLead: "Paul McCartney", audioFile: null, description: "Solo acoustic with bird sounds." },

    // Phase 5: Abbey Road & Let It Be (1968–1969) — Tracks 18-21
    { id: "p5-track-18", num: 18, phaseNum: 5, phaseName: "Phase 5: Abbey Road & Let It Be", phaseEra: "1968–1969", title: "Come Together", album: "Abbey Road", year: 1969, duration: "4:19", scale: "D minor", chords: ["Dm", "A", "G", "D"], vocalLead: "John Lennon", audioFile: "/assets/audio/The Beatles - Come Together.mp3", description: "The local audio recording in the WEBZONEBW Soundbox." },
    { id: "p5-track-19", num: 19, phaseNum: 5, phaseName: "Phase 5: Abbey Road & Let It Be", phaseEra: "1968–1969", title: "Something", album: "Abbey Road", year: 1969, duration: "3:03", scale: "C major", chords: ["C", "D", "E7", "A7", "F", "G"], vocalLead: "George Harrison", audioFile: null, description: "Frank Sinatra called it 'the greatest love song ever written.'" },
    { id: "p5-track-20", num: 20, phaseNum: 5, phaseName: "Phase 5: Abbey Road & Let It Be", phaseEra: "1968–1969", title: "Here Comes the Sun", album: "Abbey Road", year: 1969, duration: "3:07", scale: "A major", chords: ["A", "E", "F#m", "D", "B7"], vocalLead: "George Harrison", audioFile: null, description: "Written at Eric Clapton's house." },
    { id: "p5-track-21", num: 21, phaseNum: 5, phaseName: "Phase 5: Abbey Road & Let It Be", phaseEra: "1968–1969", title: "Let It Be", album: "Let It Be", year: 1969, duration: "3:52", scale: "C major", chords: ["C", "G", "Am", "F"], vocalLead: "Paul McCartney", audioFile: null, description: "Title track from the final studio album." },

    // Phase 6: Let It Be Final & Legacy (1970) — Tracks 22-23
    { id: "p6-track-22", num: 22, phaseNum: 6, phaseName: "Phase 6: Let It Be Final", phaseEra: "1970", title: "The Long and Winding Road", album: "Let It Be", year: 1970, duration: "3:39", scale: "Eb major", chords: ["Eb", "Bb", "Cm", "Ab"], vocalLead: "Paul McCartney", audioFile: null, description: "Phil Spector's orchestral overdubs." },
    { id: "p6-track-23", num: 23, phaseNum: 6, phaseName: "Phase 6: Let It Be Final", phaseEra: "1970", title: "Get Back", album: "Let It Be", year: 1970, duration: "3:11", scale: "A major", chords: ["A", "D", "E"], vocalLead: "Paul McCartney", audioFile: null, description: "Rooftop concert, final live performance." }
];

const PHASE_CONFIGS = [
    { num: 1, name: "Phase 1: Beatlemania", era: "1964", trackIds: ["p1-track-1", "p1-track-2", "p1-track-3", "p1-track-4", "p1-track-5"], color: "linear-gradient(135deg, #ef4444, #b91c1c)", icon: "🔥" },
    { num: 2, name: "Phase 2: Help! & Rubber Soul", era: "1965", trackIds: ["p2-track-6", "p2-track-7", "p2-track-8", "p2-track-9"], color: "linear-gradient(135deg, #f59e0b, #d97706)", icon: "🎤" },
    { num: 3, name: "Phase 3: Revolver & Sgt. Pepper", era: "1966–1967", trackIds: ["p3-track-10", "p3-track-11", "p3-track-12", "p3-track-13"], color: "linear-gradient(135deg, #a855f7, #7c3aed)", icon: "🌈" },
    { num: 4, name: "Phase 4: Magical Mystery & White Album", era: "1967–1968", trackIds: ["p4-track-14", "p4-track-15", "p4-track-16", "p4-track-17"], color: "linear-gradient(135deg, #06b6d4, #0891b2)", icon: "🎪" },
    { num: 5, name: "Phase 5: Abbey Road & Let It Be", era: "1968–1969", trackIds: ["p5-track-18", "p5-track-19", "p5-track-20", "p5-track-21"], color: "linear-gradient(135deg, #0284c7, #082f49)", icon: "🎵" },
    { num: 6, name: "Phase 6: Let It Be Final", era: "1970", trackIds: ["p6-track-22", "p6-track-23"], color: "linear-gradient(135deg, #10b981, #059669)", icon: "⭐" }
];

/* ======================================================
   WEB AUDIO SYNTH ENGINE — Polyphonic playback for tracks without MP3s
   ====================================================== */
class SoundboxSynthEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.bassFilter = null;
        this.trebleFilter = null;
        this.lowpassFilter = null;
        this.convolver = null;
        this.reverbGain = null;
        this.crackleNode = null;
        this.panner = null;
        this.activeOscillators = new Map();
        this.volume = 0.75;
        this.tempoMultiplier = 1.0;
        this.pitchShift = 0;
        this.bassGain = 3;
        this.trebleGain = 2;
        this.cutoffFreq = 12000;
        this.reverbWet = 0.25;
        this.crackleLevel = 0.12;
        this.stereoPan = 0;
        this.isInitialized = false;
        this.waveform = "auto";
    }

    async init() {
        if (this.isInitialized) return;
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContext({ sampleRate: 48000 });

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);

        // EQ chain
        this.bassFilter = this.ctx.createBiquadFilter();
        this.bassFilter.type = "lowshelf";
        this.bassFilter.frequency.value = 150;
        this.bassFilter.gain.value = this.bassGain;

        this.trebleFilter = this.ctx.createBiquadFilter();
        this.trebleFilter.type = "highshelf";
        this.trebleFilter.frequency.value = 3500;
        this.trebleFilter.gain.value = this.trebleGain;

        this.lowpassFilter = this.ctx.createBiquadFilter();
        this.lowpassFilter.type = "lowpass";
        this.lowpassFilter.frequency.value = this.cutoffFreq;

        // Reverb
        this.reverbGain = this.ctx.createGain();
        this.reverbGain.gain.value = this.reverbWet;

        this.masterGain.connect(this.bassFilter);
        this.bassFilter.connect(this.trebleFilter);
        this.trebleFilter.connect(this.lowpassFilter);
        this.lowpassFilter.connect(this.reverbGain);
        this.reverbGain.connect(this.masterGain);

        // Stereo pan
        this.panner = this.ctx.createStereoPanner();
        this.panner.pan.value = this.stereoPan;
        this.lowpassFilter.connect(this.panner);
        this.panner.connect(this.masterGain);

        this.isInitialized = true;

        // Resume context if suspended
        if (this.ctx.state === "suspended") {
            await this.ctx.resume();
        }
    }

    getWaveformForPhase(phaseNum) {
        if (this.waveform !== "auto") return this.waveform;
        if (phaseNum <= 2) return "triangle";      // Mersey beat / warm folk
        if (phaseNum === 3) return "sawtooth";    // Psychedelic / Mellotron
        if (phaseNum === 4) return "sine";        // Chamber strings
        return "square";                          // 1970 overdrive
    }

    noteToFrequency(note) {
        const notes = { C: 0, Cm: 0, D: 2, Dm: 2, E: 4, Em: 4, F: 5, Fm: 5, G: 7, Gm: 7, A: 9, Am: 9, B: 11, Bm: 11 };
        const octave = 4;
        const base = 440;
        const semitones = notes[note] || 0;
        return base * Math.pow(2, (semitones + (octave - 4) * 12) / 12) * Math.pow(2, this.pitchShift / 12);
    }

    playNote(note, duration, startTime = 0, phaseNum = 1) {
        if (!this.ctx) return;

        const freq = this.noteToFrequency(note);
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = this.getWaveformForPhase(phaseNum);
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime + startTime);

        gain.gain.setValueAtTime(0.15, this.ctx.currentTime + startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + startTime + duration);

        osc.connect(gain);
        gain.connect(this.panner || this.masterGain);

        osc.start(this.ctx.currentTime + startTime);
        osc.stop(this.ctx.currentTime + startTime + duration + 0.1);
    }

    playTrack(track, onProgress, onEnded) {
        if (!this.ctx) {
            this.init().then(() => this.playTrack(track, onProgress, onEnded));
            return;
        }

        const phaseNum = track.phaseNum || 1;
        const chords = track.chords || ["C"];
        const duration = 4; // 4 seconds per chord cycle
        const chordDuration = duration / chords.length;

        let elapsed = 0;
        const interval = setInterval(() => {
            if (elapsed >= duration) {
                clearInterval(interval);
                if (onEnded) onEnded();
                return;
            }
            const chordIndex = Math.floor(elapsed / chordDuration) % chords.length;
            this.playNote(chords[chordIndex], chordDuration, 0, phaseNum);
            elapsed += chordDuration;
            if (onProgress) onProgress(elapsed, duration);
        }, chordDuration * 1000);

        // Store interval for stop
        this._currentInterval = interval;
    }

    stop() {
        if (this._currentInterval) {
            clearInterval(this._currentInterval);
            this._currentInterval = null;
        }
    }

    setVolume(v) { this.volume = v; if (this.masterGain) this.masterGain.gain.value = v; }
    setTempoMultiplier(v) { this.tempoMultiplier = v; }
    setPitchShift(v) { this.pitchShift = v; }
    setBassGain(v) { this.bassGain = v; if (this.bassFilter) this.bassFilter.gain.value = v; }
    setTrebleGain(v) { this.trebleGain = v; if (this.trebleFilter) this.trebleFilter.gain.value = v; }
    setFilterCutoff(v) { this.cutoffFreq = v; if (this.lowpassFilter) this.lowpassFilter.frequency.value = v; }
    setReverbWet(v) { this.reverbWet = v; if (this.reverbGain) this.reverbGain.gain.value = v; }
    setCrackleLevel(v) { this.crackleLevel = v; }
    setStereoPan(v) { this.stereoPan = v; if (this.panner) this.panner.pan.value = v; }
    setWaveform(w) { this.waveform = w; }
}

/* ======================================================
   GLOBAL PLAYER STATE
   ====================================================== */
const state = {
    tracks: BEATLES_6_PHASE_TRACKS,
    phases: PHASE_CONFIGS,
    currentTrackIndex: 0,
    currentFilter: "all",
    isPlaying: false,
    currentTrack: null,
    engine: new SoundboxSynthEngine(),
    audioElement: null,
    useSynth: false,
    progressInterval: null,
    trackDuration: 4
};

/* ======================================================
   DOM HELPERS
   ====================================================== */
const $ = id => document.getElementById(id);
const formatTime = seconds => {
    seconds = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/* ======================================================
   RENDER FUNCTIONS
   ====================================================== */
function renderPhasesNavigator() {
    const bar = $("phasesTimelineBar");
    if (!bar) return;
    bar.innerHTML = PHASE_CONFIGS.map((p, idx) => `
        <button type="button" class="phase-pill ${idx === 0 ? "active" : ""}" data-phase="${p.num}" title="${p.name} (${p.era})">
            ${p.icon} ${p.name}
        </button>
    `).join("");

    bar.querySelectorAll(".phase-pill").forEach(pill => {
        pill.addEventListener("click", () => {
            const phaseNum = parseInt(pill.dataset.phase);
            filterByPhase(phaseNum);
            bar.querySelectorAll(".phase-pill").forEach(p => p.classList.remove("active"));
            pill.classList.add("active");
        });
    });
}

function renderTrackTable() {
    const tbody = $("trackTableBody");
    if (!tbody) return;

    const filtered = state.currentFilter === "all"
        ? state.tracks
        : state.tracks.filter(t => t.phaseNum === parseInt(state.currentFilter));

    tbody.innerHTML = filtered.map((track, idx) => {
        const isActive = state.currentTrack && state.currentTrack.id === track.id;
        const hasMp3 = track.audioFile && !state.useSynth;
        const typeBadge = hasMp3
            ? '<span class="track-type-badge track-type-badge--mp3" title="Actual MP3 audio file">💿 MP3</span>'
            : '<span class="track-type-badge track-type-badge--synth" title="Web Audio synth (no MP3 file)">⚡ Synth</span>';
        return `
            <tr class="${isActive ? "active-track" : ""}" data-track-id="${track.id}">
                <td><span class="track-num">${track.num}</span></td>
                <td>
                    <div class="track-title">${track.title}${typeBadge}</div>
                    <div style="font-size: 11px; color: var(--text-muted); font-family: monospace;">${track.chords.join(" • ")}</div>
                </td>
                <td><span class="track-album">${track.album}</span></td>
                <td><span class="track-year">${track.year}</span></td>
                <td><span class="track-duration">${track.duration}</span></td>
                <td style="text-align: right;">
                    <button type="button" class="track-play-btn" data-action="play-track" data-track-id="${track.id}" title="Play ${track.title}">
                        ${isActive && state.isPlaying ? "⏸" : "▶"}
                    </button>
                </td>
            </tr>
        `;
    }).join("");

    // Update stats
    if ($("activePlCount")) $("activePlCount").textContent = `${filtered.length} Tracks`;
}

function renderPlaylistsGrid() {
    const grid = $("playlistsGrid");
    if (!grid) return;

    grid.innerHTML = PHASE_CONFIGS.map(phase => {
        const tracks = phase.trackIds.map(id => state.tracks.find(t => t.id === id)).filter(Boolean);
        return `
            <div class="playlist-card" data-action="filter-phase" data-phase-num="${phase.num}">
                <div class="playlist-card-header">
                    <div class="playlist-badge" style="background:${phase.color}">${phase.icon}</div>
                    <div class="playlist-info">
                        <h4>${phase.name}</h4>
                        <p>${phase.era} • ${tracks.length} tracks</p>
                    </div>
                </div>
                <div class="playlist-card-meta">
                    <span>${tracks.map(t => t.year).join("–")}</span>
                    <span>▶ Play Phase</span>
                </div>
            </div>
        `;
    }).join("");
}

function renderSoundFilesList() {
    const list = $("soundFilesList");
    if (!list) return;

    const files = PHASE_CONFIGS.map((p, idx) => {
        const track = state.tracks.find(t => t.phaseNum === p.num);
        return {
            id: `file-stem-p${p.num}`,
            name: track ? track.audioFile || `Phase ${p.num} Synth Stem` : `Phase ${p.num} Stem`,
            label: track ? `${track.title} — ${p.name}` : `Phase ${p.num} — ${p.name}`,
            phaseNum: p.num,
            era: p.era,
            type: track && track.audioFile ? "MP3 Audio" : "Synth Stem",
            duration: track ? track.duration : "Synth",
            preset: {}
        };
    });

    list.innerHTML = files.map(f => `
        <div class="tool-action-card" data-action="play-sound" data-file-id="${f.id}" style="cursor:pointer;">
            <div class="tool-action-icon">💽</div>
            <div>
                <strong>${f.label}</strong>
                <div style="font-size: 11px; color: var(--text-muted);">${f.type} • ${f.duration}</div>
            </div>
        </div>
    `).join("");
}

/* ======================================================
   PLAYER CONTROLS
   ====================================================== */
function updateNowPlayingUI(track) {
    if (!track) return;

    if ($("npTitle")) $("npTitle").textContent = track.title;
    if ($("npAlbum")) $("npAlbum").textContent = `Album: ${track.album} (${track.year})`;
    if ($("npEra")) $("npEra").textContent = `${track.phaseName} • ${track.phaseEra}`;
    if ($("npChords")) $("npChords").textContent = `Chords: ${track.chords.join(" • ")}`;
    if ($("npAlbumArt")) $("npAlbumArt").textContent = "🎵";
    if ($("npBtnPlayPause")) {
        $("npBtnPlayPause").innerHTML = state.isPlaying ? "⏸" : "▶";
    }
    if ($("diagActiveSong")) $("diagActiveSong").textContent = `${track.num}. ${track.title}`;
    if ($("diagActivePhase")) $("diagActivePhase").textContent = `${track.phaseName} (${track.phaseEra})`;

    // Highlight active row in track table
    document.querySelectorAll(".track-table tr").forEach(row => {
        row.classList.toggle("active-track", row.dataset.trackId === track.id);
    });
    // Update play buttons in table
    document.querySelectorAll(".track-play-btn").forEach(btn => {
        const id = btn.closest("tr").dataset.trackId;
        btn.innerHTML = (id === track.id && state.isPlaying) ? "⏸" : "▶";
    });

    // Show now playing bar
    if ($("nowPlayingBar")) $("nowPlayingBar").hidden = false;
}

function playTrackById(trackId) {
    const track = state.tracks.find(t => t.id === trackId);
    if (!track) return;

    state.currentTrack = track;
    state.currentTrackIndex = state.tracks.indexOf(track);

    // Stop previous
    state.engine.stop();
    if (state.audioElement) {
        state.audioElement.pause();
        state.audioElement = null;
    }

    // If track has MP3 file, use HTML5 Audio; otherwise use synth
    if (track.audioFile && !state.useSynth) {
        state.audioElement = new Audio(track.audioFile);
        state.audioElement.volume = state.engine.volume;
        state.audioElement.play().catch(e => console.error("Audio play error:", e));
        state.audioElement.onended = () => {
            stopPlayback();
        };
        state.trackDuration = 30; // fallback for progress
    } else {
        state.engine.playTrack(track,
            (progress, total) => {
                if ($("npProgressFill")) {
                    const pct = (progress / total) * 100;
                    $("npProgressFill").style.width = `${Math.min(pct, 100)}%`;
                }
                if ($("npTimeCurrent")) $("npTimeCurrent").textContent = formatTime(progress);
                if ($("npTimeTotal")) $("npTimeTotal").textContent = formatTime(total);
            },
            () => {
                stopPlayback();
            }
        );
        state.trackDuration = 4;
    }

    state.isPlaying = true;
    updateNowPlayingUI(track);
    startProgressTimer();
}

function playTrackByIndex(index) {
    if (index < 0 || index >= state.tracks.length) return;
    playTrackById(state.tracks[index].id);
}

function playNext() {
    const nextIndex = (state.currentTrackIndex + 1) % state.tracks.length;
    playTrackByIndex(nextIndex);
}

function playPrev() {
    const prevIndex = (state.currentTrackIndex - 1 + state.tracks.length) % state.tracks.length;
    playTrackByIndex(prevIndex);
}

function togglePlayPause() {
    if (!state.currentTrack) {
        // Start with first track
        playTrackByIndex(0);
        return;
    }
    state.isPlaying = !state.isPlaying;
    if ($("npBtnPlayPause")) $("npBtnPlayPause").innerHTML = state.isPlaying ? "⏸" : "▶";
    if ($("npAlbumArt")) $("npAlbumArt").classList.toggle("spinning", state.isPlaying);
    if ($("audioVisualizer")) $("audioVisualizer").classList.toggle("active", state.isPlaying);

    if (state.currentTrack.audioFile && !state.useSynth) {
        // MP3 track (e.g., Come Together)
        if (state.audioElement) {
            if (state.isPlaying) state.audioElement.play();
            else state.audioElement.pause();
        }
    } else {
        // Synth track fallback (other 22 tracks)
        if (state.isPlaying) {
            state.engine.playTrack(state.currentTrack);
        } else {
            state.engine.stop();
        }
    }
}

function startProgressTimer() {
    if (state.progressInterval) clearInterval(state.progressInterval);
    state.progressInterval = setInterval(() => {
        if (!state.isPlaying || !state.currentTrack) return;
        if ($("npProgressFill")) {
            // Simulate progress for synth tracks
        }
    }, 500);
}

function filterByPhase(phaseNum) {
    state.currentFilter = String(phaseNum);
    renderTrackTable();

    // Update filter pills
    document.querySelectorAll(".filter-pill").forEach(pill => {
        const isActive = pill.dataset.phase === state.currentFilter;
        pill.classList.toggle("active", isActive);
    });

    // Scroll tracklist into view
    const section = $("activeTracklistSection");
    if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
}

function playSoundFile(fileId) {
    const fileIndex = parseInt(fileId.replace("file-stem-p", "")) - 1;
    const phase = PHASE_CONFIGS[fileIndex];
    if (!phase) return;
    const track = state.tracks.find(t => t.phaseNum === phase.num);
    if (track) playTrackById(track.id);
}

function playMasterAll() {
    playTrackByIndex(0);
}

function stopPlayback() {
    state.isPlaying = false;
    state.engine.stop();
    if (state.audioElement) {
        state.audioElement.pause();
        state.audioElement = null;
    }
    if ($("npBtnPlayPause")) $("npBtnPlayPause").innerHTML = "▶";
    if ($("npAlbumArt")) $("npAlbumArt").classList.remove("spinning");
    if ($("audioVisualizer")) $("audioVisualizer").classList.remove("active");
    if ($("npProgressFill")) $("npProgressFill").style.width = "0%";
    if ($("npTimeCurrent")) $("npTimeCurrent").textContent = "0:00";
    if ($("nowPlayingBar")) $("nowPlayingBar").hidden = true;
    if (state.progressInterval) {
        clearInterval(state.progressInterval);
        state.progressInterval = null;
    }
}

/* ======================================================
   SLIDERS & EQ CONTROLS
   ====================================================== */
function setupSliders() {
    const sliders = {
        sliderMasterVolume: (v) => setPlaybackVolume(v / 100),
        sliderTempo: (v) => { state.engine.setTempoMultiplier(v / 100); $("valTempoBadge").textContent = `${(v / 100).toFixed(2)}x`; },
        sliderPitch: (v) => { state.engine.setPitchShift(parseInt(v)); $("valPitchBadge").textContent = `${v} st (Original)`; },
        sliderBass: (v) => { state.engine.setBassGain(parseFloat(v)); $("valBassBadge").textContent = `${v} dB`; },
        sliderTreble: (v) => { state.engine.setTrebleGain(parseFloat(v)); $("valTrebleBadge").textContent = `${v} dB`; },
        sliderCutoff: (v) => { state.engine.setFilterCutoff(parseInt(v)); $("valCutoffBadge").textContent = `${(v / 1000).toFixed(1)} kHz`; },
        sliderReverb: (v) => { state.engine.setReverbWet(v / 100); $("valReverbBadge").textContent = `${v}%`; },
        sliderCrackle: (v) => { state.engine.setCrackleLevel(v / 100); $("valCrackleBadge").textContent = `${v}%`; },
        sliderStereo: (v) => { state.engine.setStereoPan(v / 100); $("valStereoBadge").textContent = v > 0 ? `${v}% Right` : v < 0 ? `${Math.abs(v)}% Left` : "Center"; }
    };

    Object.entries(sliders).forEach(([id, handler]) => {
        const el = $(id);
        const badgeId = `val${id.replace("slider", "")}Badge`;
        if (el) {
            el.addEventListener("input", () => {
                handler(el.value);
                const badge = $(badgeId);
                if (badge && id !== "sliderTempo" && id !== "sliderPitch" && id !== "sliderBass" && id !== "sliderTreble" && id !== "sliderCutoff" && id !== "sliderReverb" && id !== "sliderCrackle" && id !== "sliderStereo" && id !== "sliderMasterVolume") {
                    badge.textContent = el.value;
                }
            });
        }
    });

    // Master volume special
    const mv = $("sliderMasterVolume");
    if (mv) mv.addEventListener("input", () => {
        setPlaybackVolume(mv.value / 100);
        $("valVolumeBadge").textContent = `${mv.value}%`;
    });
}

function setPlaybackVolume(volume) {
    const normalizedVolume = Math.max(0, Math.min(1, Number(volume) || 0));
    state.engine.setVolume(normalizedVolume);
    if (state.audioElement) state.audioElement.volume = normalizedVolume;
}

/* ======================================================
   EVENT LISTENERS
   ====================================================== */
function setupEventListeners() {
    // Now playing controls
    const npPlay = $("npBtnPlayPause");
    if (npPlay) npPlay.addEventListener("click", togglePlayPause);
    const npPrev = $("npBtnPrev");
    if (npPrev) npPrev.addEventListener("click", playPrev);
    const npNext = $("npBtnNext");
    if (npNext) npNext.addEventListener("click", playNext);

    // Volume slider in now playing bar
    const npVol = $("npVolumeSlider");
    if (npVol) npVol.addEventListener("input", () => {
        setPlaybackVolume(npVol.value / 100);
        const mv = $("sliderMasterVolume");
        if (mv) mv.value = npVol.value;
        $("valVolumeBadge").textContent = `${npVol.value}%`;
    });

    // Progress bar click
    const progressTrack = $("npProgressTrack");
    if (progressTrack) {
        progressTrack.addEventListener("click", (e) => {
            const rect = progressTrack.getBoundingClientRect();
            const pct = (e.clientX - rect.left) / rect.width;
            // For synth, just seek visually; real seek would need audio element
            if ($("npProgressFill")) $("npProgressFill").style.width = `${Math.round(pct * 100)}%`;
        });
    }

    // Master play all
    const btnMaster = $("btnPlayMasterAll");
    if (btnMaster) btnMaster.addEventListener("click", playMasterAll);

    // Filter arrows
    const leftArrow = $("playlistArrowLeft");
    const rightArrow = $("playlistArrowRight");
    const pillsContainer = document.querySelector(".playlist-filter-pills");
    if (leftArrow && pillsContainer) leftArrow.addEventListener("click", () => pillsContainer.scrollBy({ left: -120, behavior: "smooth" }));
    if (rightArrow && pillsContainer) rightArrow.addEventListener("click", () => pillsContainer.scrollBy({ left: 120, behavior: "smooth" }));

    // Settings drawer
    const drawerOverlay = $("settingsDrawerOverlay");
    const drawer = $("settingsSliderDrawer");
    const btnCloseDrawer = $("btnDrawerClose");
    const tabBtns = document.querySelectorAll(".drawer-tab-btn");
    const tabPanels = document.querySelectorAll(".drawer-tab-panel");

    // Open drawer when clicking phase pill or any track (optional)
    if (btnCloseDrawer && drawerOverlay) {
        btnCloseDrawer.addEventListener("click", () => {
            drawer.classList.remove("open");
            drawerOverlay.setAttribute("aria-hidden", "true");
        });
        drawerOverlay.addEventListener("click", () => {
            drawer.classList.remove("open");
            drawerOverlay.setAttribute("aria-hidden", "true");
        });
    }

    // Tab switching
    tabBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            tabBtns.forEach(b => {
                b.classList.remove("active");
                b.setAttribute("aria-selected", "false");
            });
            tabPanels.forEach(p => p.classList.remove("active"));
            btn.classList.add("active");
            btn.setAttribute("aria-selected", "true");
            const panel = $(btn.dataset.tab);
            if (panel) panel.classList.add("active");
        });
    });

    // File upload
    const fileInput = $("audioFileInput");
    if (fileInput) {
        fileInput.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const banner = $("customFileActiveBanner");
            const nameText = $("customFileNameText");
            if (banner) banner.style.display = "flex";
            if (nameText) nameText.textContent = `🎵 ${file.name}`;
            state.useSynth = false;

            // Create audio element for uploaded file
            state.engine.stop();
            if (state.audioElement) state.audioElement.pause();
            state.audioElement = new Audio(URL.createObjectURL(file));
            state.audioElement.volume = state.engine.volume;
            state.audioElement.play().catch(e => console.error("Upload play error:", e));
            state.currentTrack = {
                id: "upload-1", num: 999, phaseNum: 0, phaseName: "Custom Upload", phaseEra: "—",
                title: file.name, album: "Custom Upload", year: new Date().getFullYear(),
                duration: "—", scale: "—", chords: ["Custom"], vocalLead: "—", audioFile: URL.createObjectURL(file),
                description: "User uploaded audio file"
            };
            state.isPlaying = true;
            updateNowPlayingUI(state.currentTrack);
        });
    }

    const btnResetSynth = $("btnResetToSynth");
    if (btnResetSynth) btnResetSynth.addEventListener("click", () => {
        const banner = $("customFileActiveBanner");
        if (banner) banner.style.display = "none";
        state.useSynth = true;
        state.engine.stop();
        if (state.audioElement) {
            state.audioElement.pause();
            state.audioElement = null;
        }
    });

    // Export chords
    const btnExportChords = $("btnExportChords");
    if (btnExportChords) btnExportChords.addEventListener("click", () => {
        const data = state.tracks.map(t => ({ id: t.id, num: t.num, title: t.title, chords: t.chords, scale: t.scale, phase: t.phaseName }));
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "beatles-23-tracks-chords.json";
        a.click();
        URL.revokeObjectURL(url);
    });

    // Export settings
    const btnExportSettings = $("btnExportSettings");
    if (btnExportSettings) btnExportSettings.addEventListener("click", () => {
        const settings = {
            volume: state.engine.volume,
            tempo: state.engine.tempoMultiplier,
            pitch: state.engine.pitchShift,
            bass: state.engine.bassGain,
            treble: state.engine.trebleGain,
            cutoff: state.engine.cutoffFreq,
            reverb: state.engine.reverbWet,
            crackle: state.engine.crackleLevel,
            pan: state.engine.stereoPan,
            waveform: state.engine.waveform
        };
        const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "soundbox-synth-preset.json";
        a.click();
        URL.revokeObjectURL(url);
    });

    // Reset all sliders
    const btnResetSliders = $("btnResetAllSliders");
    if (btnResetSliders) btnResetSliders.addEventListener("click", () => {
        const defaults = { sliderMasterVolume: 75, sliderTempo: 100, sliderPitch: 0, sliderBass: 3, sliderTreble: 2, sliderCutoff: 12000, sliderReverb: 25, sliderCrackle: 12, sliderStereo: 0 };
        Object.entries(defaults).forEach(([id, val]) => {
            const el = $(id);
            if (el) el.value = val;
        });
        setPlaybackVolume(0.75);
        state.engine.setTempoMultiplier(1.0);
        state.engine.setPitchShift(0);
        state.engine.setBassGain(3);
        state.engine.setTrebleGain(2);
        state.engine.setFilterCutoff(12000);
        state.engine.setReverbWet(0.25);
        state.engine.setCrackleLevel(0.12);
        state.engine.setStereoPan(0);
        $("valVolumeBadge").textContent = "75%";
        $("valTempoBadge").textContent = "1.00x";
        $("valPitchBadge").textContent = "0 st (Original)";
        $("valBassBadge").textContent = "+3.0 dB";
        $("valTrebleBadge").textContent = "+2.0 dB";
        $("valCutoffBadge").textContent = "12.0 kHz";
        $("valReverbBadge").textContent = "25%";
        $("valCrackleBadge").textContent = "12%";
        $("valStereoBadge").textContent = "Center";
    });

    // Guide modal
    const btnGuideClose = $("btnGuideModalClose");
    const btnGuideDismiss = $("btnGuideModalDismiss");
    const guideModal = $("soundGuideModal");
    const guideOverlay = $("guideModalOverlay");
    if (btnGuideClose && guideModal) btnGuideClose.addEventListener("click", () => { guideModal.style.display = "none"; });
    if (btnGuideDismiss && guideModal) btnGuideDismiss.addEventListener("click", () => { guideModal.style.display = "none"; });
    if (guideOverlay) guideOverlay.addEventListener("click", () => { guideModal.style.display = "none"; });
}

/* ======================================================
   INITIALIZATION
   ====================================================== */
document.addEventListener("DOMContentLoaded", () => {
    renderPhasesNavigator();
    renderTrackTable();
    renderPlaylistsGrid();
    renderSoundFilesList();
    setupSliders();
    setupEventListeners();

    if ($("nowPlayingBar")) $("nowPlayingBar").hidden = !state.isPlaying;
    if ($("npBtnPlayPause")) $("npBtnPlayPause").textContent = state.isPlaying ? "⏸" : "▶";

    // Data-action event delegation (replaces inline onclick handlers)
    document.addEventListener("click", (event) => {
        const target = event.target.closest("[data-action]");
        if (!target) return;
        const action = target.getAttribute("data-action");

        if (action === "play-track") {
            const trackId = target.getAttribute("data-track-id");
            if (trackId) playTrackById(trackId);
        }

        if (action === "filter-phase") {
            const phaseNum = target.getAttribute("data-phase-num");
            if (phaseNum) filterByPhase(parseInt(phaseNum, 10));
        }

        if (action === "play-sound") {
            const fileId = target.getAttribute("data-file-id");
            if (fileId) playSoundFile(fileId);
        }
    });

    // Set initial now playing to first track (not playing yet)
    const first = state.tracks[0];
    if (first) {
        if ($("npTitle")) $("npTitle").textContent = "Select a track to play";
        if ($("npAlbum")) $("npAlbum").textContent = `Ready — ${first.title}`;
        if ($("npEra")) $("npEra").textContent = `${first.phaseName}`;
    }
});
