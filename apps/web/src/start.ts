import { isTrustedRequest } from "@slothprep/core/request-guard";
import { createMiddleware, createStart } from "@tanstack/react-start";

// Pasted text, such as a diagram with a picture in it, must not make the browser
// call another address.
const ONLY_FROM_HERE = [
	"img-src 'self' data: blob:",
	"media-src 'self' data: blob:",
	"font-src 'self' data:",
	"style-src 'self' 'unsafe-inline'",
	"connect-src 'self' ws://localhost:* ws://127.0.0.1:*",
	"frame-src 'self'",
	"object-src 'none'",
	"base-uri 'none'",
	"frame-ancestors 'none'",
].join("; ");

const onlyThisApp = createMiddleware().server(async ({ next, request }) => {
	const extra = (process.env.SLOTHPREP_ALLOWED_HOSTS ?? "")
		.split(",")
		.map((h) => h.trim().toLowerCase())
		.filter(Boolean);
	if (!isTrustedRequest(request, extra)) {
		return new Response("This address is not allowed to use slothprep.", {
			status: 403,
		});
	}
	const result = await next();
	result.response.headers.set("Content-Security-Policy", ONLY_FROM_HERE);
	return result;
});

export const startInstance = createStart(() => ({
	requestMiddleware: [onlyThisApp],
}));
