import { HEARING_RATE } from "@slothprep/core/spoken";

const WHY: Record<string, string> = {
	NotAllowedError:
		"The browser may not use the microphone. Allow it in the address bar and try again, or type your answer.",
	NotFoundError:
		"No microphone was found. Connect one and try again, or type your answer.",
	NotReadableError:
		"Another program is using the microphone. Close it and try again, or type your answer.",
};

/** So long without a single sample is no silence. */
const DEAD_MS = 5000;

/** Sent together: often enough to react, seldom enough to keep up. */
const PIECE = HEARING_RATE / 5;

export type Microphone = Awaited<ReturnType<typeof openMicrophone>>;

export async function openMicrophone() {
	// Browsers hide it on pages that came over an open network.
	if (!navigator.mediaDevices) {
		throw new Error(
			"The browser gives the microphone only to localhost and https addresses. Open slothprep there, or type your answer.",
		);
	}
	let stream: MediaStream;
	try {
		stream = await navigator.mediaDevices.getUserMedia({
			audio: {
				channelCount: 1,
				echoCancellation: true,
				noiseSuppression: true,
				autoGainControl: true,
			},
		});
	} catch (e) {
		throw new Error(
			WHY[(e as DOMException).name] ??
				"The microphone did not start. Try again, or type your answer.",
		);
	}
	// Nothing is played, so it must not depend on the speakers. Browsers that do
	// not know this option pass over it.
	const context = new AudioContext({
		sampleRate: HEARING_RATE,
		sinkId: { type: "none" },
	} as AudioContextOptions);
	const close = () => {
		for (const track of stream.getTracks()) track.stop();
		void context.close().catch(() => {});
	};
	let held: Int16Array[] = [];
	let heard = 0;
	let recording = false;
	let loud = 0;
	let lost = false;
	let wake = () => {};
	const pause = () => {
		recording = false;
		loud = 0;
		wake();
	};
	for (const track of stream.getTracks()) {
		// Only when it goes away by itself: unplugged, or no longer allowed.
		track.addEventListener("ended", () => {
			lost = true;
			pause();
		});
	}
	try {
		await context.audioWorklet.addModule("/microphone.js");
		const tap = new AudioWorkletNode(context, "microphone");
		tap.port.onmessage = ({ data }: MessageEvent<Int16Array>) => {
			if (!recording) return;
			held.push(data);
			heard += data.length;
			let sum = 0;
			for (const s of data) sum += (s / 32768) ** 2;
			loud = Math.sqrt(sum / data.length);
			wake();
		};
		context.createMediaStreamSource(stream).connect(tap);
		// Silent, but what leads nowhere is not run.
		tap.connect(context.destination);
		await context.resume();
	} catch {
		close();
		throw new Error(
			"This browser could not record. Try Chrome or Safari, or type your answer.",
		);
	}
	const size = () => held.reduce((n, h) => n + h.length, 0);

	return {
		record() {
			held = [];
			heard = 0;
			recording = true;
		},
		/** The rest can still be taken. */
		pause,
		/** It went away while it was open. */
		lost: () => lost,
		/** What came since the last call, or null when it is over. */
		async take(): Promise<Int16Array | null> {
			while (recording && size() < PIECE) {
				const alive = await new Promise<boolean>((r) => {
					const dead = setTimeout(() => r(false), DEAD_MS);
					wake = () => {
						clearTimeout(dead);
						r(true);
					};
				});
				if (!alive) {
					throw new Error(
						"No sound comes from the microphone. Choose another one in the settings of your computer, or type your answer.",
					);
				}
			}
			if (size() === 0) return null;
			const all = new Int16Array(size());
			let at = 0;
			for (const h of held) {
				all.set(h, at);
				at += h.length;
			}
			held = [];
			return all;
		},
		/** How long this recording is, in seconds. */
		seconds: () => heard / HEARING_RATE,
		/** From 0 to 1, for showing that it hears something. */
		level: () => Math.min(1, loud * 6),
		close,
	};
}

export function toBase64(samples: Int16Array): string {
	const bytes = new Uint8Array(
		samples.buffer,
		samples.byteOffset,
		samples.byteLength,
	);
	let text = "";
	for (let i = 0; i < bytes.length; i += 8192) {
		text += String.fromCharCode(...bytes.subarray(i, i + 8192));
	}
	return btoa(text);
}
