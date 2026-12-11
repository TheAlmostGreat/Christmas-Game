/** Keep at least one render pixel per CSS pixel, while respecting high-density displays. */
export function penguinRushPixelRatio(deviceRatio: number, scale: number): number {
    return Math.max(1, Math.min(2, deviceRatio || 1) * scale);
}

/** Adjust only the rush's rendering resolution, never its simulation or timing. */
export class PenguinRushResolution {
    private previous: number | undefined;
    private elapsed = 0;
    private samples = 0;
    private fastWindows = 0;
    private scale = 1;

    sample(time: number, visible: boolean): number | undefined {
        if (!visible || this.previous === undefined || time <= this.previous || time - this.previous > 250) {
            this.previous = visible ? time : undefined;
            this.elapsed = 0; this.samples = 0; this.fastWindows = 0;
            return undefined;
        }

        this.elapsed += time - this.previous;
        this.previous = time;
        if (++this.samples < 60) return undefined;
        const average = this.elapsed / this.samples;
        this.elapsed = 0; this.samples = 0;
        if (average > 36) {
            this.fastWindows = 0;
            if (this.scale > .75) return this.scale = Math.max(.75, this.scale - .25);
        } else if (average < 28) {
            if (++this.fastWindows >= 3 && this.scale < 1) {
                this.fastWindows = 0;
                return this.scale = Math.min(1, this.scale + .25);
            }
        } else this.fastWindows = 0;
        return undefined;
    }
}

/** Smooth noisy host-clock samples without reversing the visible wave. */
export class PenguinRushClock {
    private local: number | undefined;
    private host = 0;

    sample(local: number, offset: number): number {
        if (this.local === undefined || local < this.local || local - this.local > 1_000) {
            this.local = local;
            return this.host = local - offset;
        }
        const elapsed = local - this.local;
        this.local = local;
        const predicted = this.host + elapsed;
        const error = local - offset - predicted;
        return this.host = predicted + Math.max(-elapsed * .1, Math.min(elapsed * .1, error));
    }
}
