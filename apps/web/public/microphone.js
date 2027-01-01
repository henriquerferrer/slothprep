// Runs next to the audio hardware and hands over what the microphone hears.
class Microphone extends AudioWorkletProcessor {
	constructor() {
		super();
		this.held = new Int16Array(1600);
		this.n = 0;
	}
	process([input]) {
		const samples = input?.[0];
		if (!samples) return true;
		for (const s of samples) {
			this.held[this.n++] = Math.max(-1, Math.min(1, s)) * 32767;
			if (this.n === this.held.length) {
				this.port.postMessage(this.held.slice());
				this.n = 0;
			}
		}
		return true;
	}
}
registerProcessor("microphone", Microphone);
