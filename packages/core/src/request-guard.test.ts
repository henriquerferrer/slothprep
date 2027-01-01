import { describe, expect, it } from "vitest";
import { isTrustedRequest } from "./request-guard";

const req = (headers: Record<string, string>, method = "GET") =>
	new Request("http://localhost:3100/x", { method, headers });

describe("isTrustedRequest", () => {
	it("accepts the app's own requests", () => {
		expect(
			isTrustedRequest(
				req(
					{
						host: "localhost:3100",
						origin: "http://localhost:3100",
						"sec-fetch-site": "same-origin",
					},
					"POST",
				),
			),
		).toBe(true);
		expect(
			isTrustedRequest(
				req({ host: "127.0.0.1:3100", "sec-fetch-site": "none" }),
			),
		).toBe(true);
	});

	it("accepts a link that opens the app from elsewhere", () => {
		expect(
			isTrustedRequest(
				req({
					host: "localhost:3100",
					"sec-fetch-site": "cross-site",
					"sec-fetch-mode": "navigate",
					"sec-fetch-dest": "document",
				}),
			),
		).toBe(true);
	});

	it.each([
		[
			"another site posting",
			{ host: "localhost:3100", origin: "https://evil.example" },
			"POST",
		],
		[
			"another site reading",
			{
				host: "localhost:3100",
				"sec-fetch-site": "cross-site",
				"sec-fetch-mode": "cors",
			},
			"GET",
		],
		[
			"another local port posting",
			{
				host: "localhost:3100",
				origin: "http://localhost:9999",
				"sec-fetch-site": "same-site",
			},
			"POST",
		],
		[
			"a cross-site form post",
			{
				host: "localhost:3100",
				"sec-fetch-site": "cross-site",
				"sec-fetch-mode": "navigate",
				"sec-fetch-dest": "document",
			},
			"POST",
		],
		[
			"a frame on another site",
			{
				host: "localhost:3100",
				"sec-fetch-site": "cross-site",
				"sec-fetch-mode": "navigate",
				"sec-fetch-dest": "iframe",
			},
			"GET",
		],
		["a rebound DNS name", { host: "evil.example:3100" }, "GET"],
		["no host", {}, "GET"],
	])("rejects %s", (_name, headers, method) => {
		expect(
			isTrustedRequest(req(headers as Record<string, string>, method)),
		).toBe(false);
	});

	it("accepts extra hosts the user names", () => {
		const r = req({ host: "mac.tailnet.example:3100" });
		expect(isTrustedRequest(r, ["mac.tailnet.example"])).toBe(true);
	});
});
