// Hands microphone sound to the listener, for browsers without a direct way.
class Tap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
    this.port.onmessage = (e) => (this.out = e.data);
  }
  process([input]) {
    const x = input[0];
    if (x && this.out) {
      this.buf.set(x, this.n);
      this.n += x.length;
      if (this.n >= 2048) {
        this.out.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(2048);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("tap", Tap);
