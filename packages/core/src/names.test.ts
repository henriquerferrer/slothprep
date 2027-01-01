import { expect, it } from "vitest";
import { mentions } from "./names";

it.each([
	"Blue Heron",
	"blue  heron",
	"Blue\u00a0Heron",
	"Blue **Heron**",
	"**Blue** Heron",
	"Blue-Heron",
	"Blue\nHeron",
	"Blue Heron's dock",
	"blueheron.example",
])("finds Blue Heron in %j", (text) => {
	expect(mentions(text, "Blue Heron")).toBe(true);
});

it("ignores accents and never matches inside a word", () => {
	for (const t of ["Zoe Quill", "Zoe\u0308 Quill", "ZOË QUILL"]) {
		expect(mentions(t, "Zoë Quill")).toBe(true);
	}
	expect(mentions("The analysis is done", "Ana")).toBe(false);
	expect(mentions("A blue bird, a heron", "Blue Heron")).toBe(false);
	expect(mentions("Anything", " ")).toBe(false);
});
