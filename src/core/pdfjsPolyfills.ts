/**
 * Modern pdfjs-dist 6.x relies on the ES2025 Uint8Array helpers
 * (`toHex` / `toBase64` / `fromBase64`). Older Chromium/Node/jsdom hosts
 * still lack them, so install small spec-compatible fallbacks before loading
 * the PDF chunk. Existing native implementations are left untouched.
 */
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function installPdfJsTypedArrayPolyfills(): void {
  const proto = Uint8Array.prototype as unknown as Record<string, unknown>;
  if (typeof proto.toHex !== "function") {
    Object.defineProperty(proto, "toHex", {
      configurable: true,
      writable: true,
      value(this: Uint8Array): string {
        let out = "";
        for (let i = 0; i < this.length; i++) out += this[i].toString(16).padStart(2, "0");
        return out;
      },
    });
  }
  if (typeof proto.toBase64 !== "function") {
    Object.defineProperty(proto, "toBase64", {
      configurable: true,
      writable: true,
      value(this: Uint8Array): string {
        let out = "";
        for (let i = 0; i < this.length; i += 3) {
          const b0 = this[i];
          const b1 = i + 1 < this.length ? this[i + 1] : 0;
          const b2 = i + 2 < this.length ? this[i + 2] : 0;
          out += BASE64_ALPHABET[b0 >> 2];
          out += BASE64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
          out += i + 1 < this.length ? BASE64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : "=";
          out += i + 2 < this.length ? BASE64_ALPHABET[b2 & 63] : "=";
        }
        return out;
      },
    });
  }
  const ctor = Uint8Array as unknown as {fromBase64?: (input: string) => Uint8Array};
  if (typeof ctor.fromBase64 !== "function") {
    Object.defineProperty(ctor, "fromBase64", {
      configurable: true,
      writable: true,
      value(input: string): Uint8Array {
        const clean = String(input ?? "").replace(/[^A-Za-z0-9+/]/g, "");
        const len = clean.length;
        const out = new Uint8Array(Math.floor((len * 3) / 4));
        let outIdx = 0;
        for (let i = 0; i < len; i += 4) {
          const n0 = BASE64_ALPHABET.indexOf(clean[i]);
          const n1 = BASE64_ALPHABET.indexOf(clean[i + 1] ?? "A");
          const n2 = BASE64_ALPHABET.indexOf(clean[i + 2] ?? "A");
          const n3 = BASE64_ALPHABET.indexOf(clean[i + 3] ?? "A");
          if (outIdx < out.length) out[outIdx++] = (n0 << 2) | (n1 >> 4);
          if (i + 2 < len && outIdx < out.length) out[outIdx++] = ((n1 & 15) << 4) | (n2 >> 2);
          if (i + 3 < len && outIdx < out.length) out[outIdx++] = ((n2 & 3) << 6) | n3;
        }
        return outIdx === out.length ? out : out.slice(0, outIdx);
      },
    });
  }
}
