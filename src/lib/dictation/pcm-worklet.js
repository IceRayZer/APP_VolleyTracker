// Processeur audio : convertit le micro en PCM 16 bits, mono, 16 kHz, par paquets de 100 ms.
// Le sous-échantillonnage moyenne les échantillons de chaque fenêtre (filtre simple contre le repliement).
/* global sampleRate, AudioWorkletProcessor, registerProcessor */
class Pcm16Capture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.target = o.targetRate || 16000;
    this.chunk = o.chunkSamples || 1600;
    this.ratio = sampleRate / this.target;
    this.buf = new Int16Array(this.chunk);
    this.len = 0;
    this.acc = 0;
    this.count = 0;
    this.need = this.ratio;
    this.port.onmessage = (ev) => {
      if (ev.data === 'flush') this.flush();
    };
  }

  push(value) {
    const v = value > 1 ? 1 : value < -1 ? -1 : value;
    this.buf[this.len++] = v < 0 ? v * 0x8000 : v * 0x7fff;
    if (this.len === this.chunk) this.flush();
  }

  flush() {
    if (this.len === 0) return;
    const out = this.len === this.chunk ? this.buf : this.buf.slice(0, this.len);
    this.port.postMessage(out.buffer, [out.buffer]);
    this.buf = new Int16Array(this.chunk);
    this.len = 0;
  }

  process(inputs) {
    const input = inputs[0];
    const ch = input && input[0];
    if (!ch) return true;
    if (this.ratio === 1) {
      for (let i = 0; i < ch.length; i++) this.push(ch[i]);
      return true;
    }
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i];
      this.count += 1;
      this.need -= 1;
      if (this.need <= 0) {
        this.push(this.acc / this.count);
        this.acc = 0;
        this.count = 0;
        this.need += this.ratio;
      }
    }
    return true;
  }
}

registerProcessor('pcm16-capture', Pcm16Capture);
