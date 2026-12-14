// A small FFT for tests that check a pitch: the frequency of the loudest component of some samples.

/** In-place radix-2 FFT of `re` and `im` (their length a power of two). */
function fft(re: Float64Array, im: Float64Array): void {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
        const angle = (-2 * Math.PI) / len;
        for (let i = 0; i < n; i += len) {
            for (let k = 0; k < len / 2; k++) {
                const wr = Math.cos(angle * k), wi = Math.sin(angle * k);
                const a = i + k, b = i + k + len / 2;
                const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
                re[b] = re[a] - xr; im[b] = im[a] - xi;
                re[a] += xr; im[a] += xi;
            }
        }
    }
}

/**
 * The frequency, in hertz, of the loudest component of `samples` (taken at `rate`) between `from` and `to` hertz,
 * to a small fraction of a bin: a Hann window, zero padding to 2^18 points and a parabola through the peak.
 */
export function loudestFrequency(samples: ArrayLike<number>, rate: number, from = 20, to = 5000): number {
    const size = 1 << 18;
    const re = new Float64Array(size), im = new Float64Array(size);
    const n = Math.min(samples.length, size);
    for (let i = 0; i < n; i++) re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
    fft(re, im);
    const mag = (k: number) => Math.hypot(re[k], im[k]);
    const lo = Math.max(1, Math.floor((from * size) / rate)), hi = Math.min(size / 2 - 1, Math.ceil((to * size) / rate));
    let best = lo;
    for (let k = lo; k <= hi; k++) if (mag(k) > mag(best)) best = k;
    const a = Math.log(mag(best - 1) + 1e-300), b = Math.log(mag(best) + 1e-300), c = Math.log(mag(best + 1) + 1e-300);
    const shift = (0.5 * (a - c)) / (a - 2 * b + c);
    return ((best + (Number.isFinite(shift) ? shift : 0)) * rate) / size;
}
