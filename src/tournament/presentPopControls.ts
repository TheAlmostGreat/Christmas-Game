/** A held tilt selects once; centering or reversing arms the next step. */
export class PresentPopStick {
    private direction = 0;

    sample(x: number): -1 | 1 | null {
        const next = Math.abs(x) < .35 ? 0 : x < 0 ? -1 : 1;
        if (next === this.direction) return null;
        this.direction = next;
        return next || null;
    }

    reset(): void { this.direction = 0; }
}
