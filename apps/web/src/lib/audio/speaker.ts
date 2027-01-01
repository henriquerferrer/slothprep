import { SPEECH_RATE } from "@slothprep/core/spoken";

/** Plays sound that arrives in parts, without gaps. */
export function openSpeaker() {
	const context = new AudioContext({ sampleRate: SPEECH_RATE });
	let playing = new Set<AudioBufferSourceNode>();
	let until = 0;
	let silent = false;
	let wake = () => {};

	return {
		/** False when the browser wants a click before it lets a page speak. */
		async ready(): Promise<boolean> {
			silent = false;
			await Promise.race([
				context.resume(),
				new Promise((r) => setTimeout(r, 500)),
			]);
			return context.state === "running";
		},
		play(pcm: string) {
			if (silent) return;
			const bytes = Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0));
			const samples = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
			const buffer = context.createBuffer(
				1,
				Math.max(1, samples.length),
				SPEECH_RATE,
			);
			buffer.copyToChannel(
				Float32Array.from(samples, (s) => s / 32768),
				0,
			);
			const source = context.createBufferSource();
			source.buffer = buffer;
			source.connect(context.destination);
			until = Math.max(until, context.currentTime + 0.05);
			source.start(until);
			until += buffer.duration;
			playing.add(source);
			source.onended = () => {
				playing.delete(source);
				if (playing.size === 0) wake();
			};
		},
		/** Waits until everything so far has been heard. */
		async done() {
			while (playing.size > 0) {
				await new Promise<void>((r) => {
					wake = r;
				});
			}
		},
		/** Stops, and drops what still comes, until the next `ready`. */
		stop() {
			silent = true;
			until = 0;
			for (const source of playing) source.stop();
			playing = new Set();
			wake();
		},
		close() {
			silent = true;
			void context.close().catch(() => {});
		},
	};
}
