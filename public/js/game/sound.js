import { recall, remember } from './store.js';

/** Short sound effects, synthesised so there is nothing to download. */
class Sound {
    constructor() {
        this.muted = recall('muted', '0') === '1';
        // Browsers only allow sound after the player has touched the page.
        const wake = () => {
            this.context ||= new AudioContext();
            this.context.resume();
        };
        ['pointerdown', 'keydown'].forEach((name) => window.addEventListener(name, wake, { once: true }));
    }

    toggle() {
        this.muted = !this.muted;
        remember('muted', this.muted ? '1' : '0');
        this.play('click');
        return this.muted;
    }

    tone(frequency, start, length, { type = 'sine', volume = 0.12, slide = 1 } = {}) {
        const { context } = this;
        const at = context.currentTime + start;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, at);
        oscillator.frequency.exponentialRampToValueAtTime(frequency * slide, at + length);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(volume, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(at);
        oscillator.stop(at + length + 0.02);
    }

    noise(start, length, cutoff, volume) {
        const { context } = this;
        const at = context.currentTime + start;
        if (!this.hiss) {
            this.hiss = context.createBuffer(1, context.sampleRate, context.sampleRate);
            const data = this.hiss.getChannelData(0);
            for (let i = 0; i < data.length; i++) {
                data[i] = Math.random() * 2 - 1;
            }
        }
        const source = context.createBufferSource();
        source.buffer = this.hiss;
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(cutoff, at);
        filter.frequency.exponentialRampToValueAtTime(cutoff * 0.25, at + length);
        const gain = context.createGain();
        gain.gain.setValueAtTime(volume, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        source.connect(filter).connect(gain).connect(context.destination);
        source.start(at, 0, length);
    }

    play(name) {
        if (this.muted || !this.context) {
            return;
        }
        ({
            click: () => this.tone(520, 0, 0.05, { type: 'triangle', volume: 0.05 }),
            build: () => { this.noise(0, 0.22, 900, 0.22); this.tone(120, 0, 0.18, { volume: 0.22, slide: 0.5 }); this.tone(660, 0.16, 0.12, { type: 'triangle', volume: 0.05 }); },
            road: () => this.noise(0, 0.35, 1600, 0.16),
            upgrade: () => [523, 659, 784].forEach((f, i) => this.tone(f, i * 0.075, 0.2, { type: 'triangle', volume: 0.08 })),
            demolish: () => { this.noise(0, 0.6, 700, 0.3); this.tone(90, 0, 0.4, { volume: 0.2, slide: 0.4 }); },
            land: () => { this.noise(0, 0.25, 2400, 0.08); this.tone(392, 0.05, 0.16, { type: 'triangle', volume: 0.07 }); this.tone(587, 0.15, 0.2, { type: 'triangle', volume: 0.07 }); },
            refuse: () => { this.tone(196, 0, 0.12, { type: 'triangle', volume: 0.1 }); this.tone(165, 0.1, 0.16, { type: 'triangle', volume: 0.1 }); },
            rank: () => [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.42, { type: 'triangle', volume: 0.1 })),
        })[name]?.();
    }
}

export const sound = new Sound();
