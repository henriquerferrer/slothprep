/** Plain letters and digits with single spaces: no accents, case or markup. */
const bare = (text: string) =>
	text
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[*_`~]/g, "")
		.replace(/[’‘]/g, "'")
		.replace(/[\s\p{Pd}]+/gu, " ")
		.trim();
const solid = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "");

/** Whether a name comes up in a text, however it is written there. */
export function mentions(text: string, name: string): boolean {
	const wanted = bare(name);
	if (!solid(wanted)) return false;
	const has = bare(text);
	for (
		let at = has.indexOf(wanted);
		at >= 0;
		at = has.indexOf(wanted, at + 1)
	) {
		const around = `${has[at - 1] ?? " "}${has[at + wanted.length] ?? " "}`;
		if (!/[\p{L}\p{N}]/u.test(around)) return true;
	}
	// Two words written as one, as in an address.
	return (
		wanted.includes(" ") &&
		solid(wanted).length >= 6 &&
		has.split(" ").some((w) => solid(w).includes(solid(wanted)))
	);
}
