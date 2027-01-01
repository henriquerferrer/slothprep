import { isTrustedRequest } from "@slothprep/core/request-guard";
import { createMiddleware, createStart } from "@tanstack/react-start";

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
	return next();
});

export const startInstance = createStart(() => ({
	requestMiddleware: [onlyThisApp],
}));
