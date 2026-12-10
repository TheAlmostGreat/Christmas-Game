import type { ChristmasEnvironment } from './GameEnvironment';

export const environmentPalette: Record<ChristmasEnvironment, { sky: string; floor: string; trim: string }> = {
    forest: { sky: '#C0DCD5', floor: '#EDF4EC', trim: '#1F7A4D' },
    ice: { sky: '#9ACFE6', floor: '#BCE9F3', trim: '#8FD3E8' },
    kitchen: { sky: '#F5DEBE', floor: '#FFF4E0', trim: '#D7263D' },
    workshop: { sky: '#DABDA1', floor: '#D7A76B', trim: '#1F7A4D' },
    village: { sky: '#B7CDDE', floor: '#DBCDC0', trim: '#D7263D' },
    sky: { sky: '#242F5C', floor: '#899BC7', trim: '#F2B134' }
};

export function paintEnvironmentTexture(paint: Pick<CanvasRenderingContext2D,
    'fillStyle' | 'strokeStyle' | 'lineWidth' | 'fillRect' | 'beginPath' | 'moveTo' | 'lineTo' | 'stroke' | 'bezierCurveTo'>,
theme: ChristmasEnvironment): void {
    paint.fillStyle = environmentPalette[theme].floor; paint.fillRect(0, 0, 256, 256);
    if (theme === 'kitchen') {
        for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
            paint.fillStyle = (x + y) % 2 ? '#D7263D' : '#FFF4E0';
            paint.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
        }
    } else if (theme === 'workshop' || theme === 'village') {
        paint.strokeStyle = theme === 'workshop' ? '#9F713F' : '#B5A391';
        paint.lineWidth = 2;
        for (let y = 0; y < 256; y += 32) {
            paint.beginPath(); paint.moveTo(0, y); paint.lineTo(256, y); paint.stroke();
            for (let x = (y % 64 ? 64 : 0); x < 256; x += 128) {
                paint.beginPath(); paint.moveTo(x, y); paint.lineTo(x, y + 32); paint.stroke();
            }
        }
        if (theme === 'workshop') {
            paint.strokeStyle = '#B88752'; paint.lineWidth = 1;
            for (let y = 5; y < 256; y += 8) {
                paint.beginPath(); paint.moveTo(0, y); paint.bezierCurveTo(80, y - 4, 170, y + 4, 256, y); paint.stroke();
            }
        }
    } else {
        paint.strokeStyle = theme === 'ice' ? '#EAFBFF' : theme === 'sky' ? '#F2B134' : '#CEDFD2';
        paint.lineWidth = theme === 'ice' ? 2 : 1;
        for (let i = 0; i < 48; i++) {
            const x = (i * 67) % 256, y = (i * 43) % 256;
            paint.beginPath();
            if (theme === 'sky') { paint.moveTo(x - 3, y); paint.lineTo(x + 3, y); paint.moveTo(x, y - 3); paint.lineTo(x, y + 3); }
            else { paint.moveTo(x, y); paint.lineTo(x + 9, y - 5); paint.lineTo(x + 14, y + 3); }
            paint.stroke();
        }
    }
}
