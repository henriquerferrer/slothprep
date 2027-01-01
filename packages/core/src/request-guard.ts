// slothprep runs code and starts processes for whoever can reach its server.
// It listens on this machine only, but any web page the user has open can also
// send requests there, so each request has to come from the app itself.

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostname(host: string): string {
	return host.replace(/:\d+$/, "").toLowerCase();
}

export function isTrustedRequest(
	request: Request,
	extraHosts: readonly string[] = [],
): boolean {
	const h = request.headers;
	const host = h.get("host");
	// An unknown name means DNS was pointed at this machine from outside.
	if (!host) return false;
	const name = hostname(host);
	if (!LOCAL.has(name) && !extraHosts.includes(name)) return false;

	const reading = request.method === "GET" || request.method === "HEAD";
	const origin = h.get("origin");
	if (origin) {
		try {
			if (new URL(origin).host !== host) return false;
		} catch {
			return false;
		}
	}
	const site = h.get("sec-fetch-site");
	if (!site || site === "same-origin" || site === "none") {
		// Browsers send Origin with every write; without either header this is a
		// local tool such as curl, which could reach the files anyway.
		return true;
	}
	return (
		reading &&
		h.get("sec-fetch-mode") === "navigate" &&
		h.get("sec-fetch-dest") === "document"
	);
}
