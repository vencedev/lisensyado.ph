import createClient from "openapi-fetch";
import type { paths } from "./api.types";

export const api = createClient<paths>({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
  credentials: "include",
  fetch: async (request) => {
    const response = await globalThis.fetch(request);
    const path = new URL(request.url).pathname;
    const isPublicAuthRequest =
      path.endsWith("/auth/me") ||
      path.endsWith("/auth/login") ||
      path.endsWith("/auth/login/status") ||
      path.endsWith("/auth/login/cancel") ||
      path.endsWith("/auth/login/email-code") ||
      path.endsWith("/auth/login/email-code/verify") ||
      path.endsWith("/auth/logout") ||
      path.endsWith("/auth/register");

    const onAuthPage =
      typeof window !== "undefined" &&
      (window.location.pathname === "/login" ||
        window.location.pathname === "/register");

    if (
      response.status === 401 &&
      !isPublicAuthRequest &&
      !onAuthPage &&
      typeof window !== "undefined"
    ) {
      window.sessionStorage.setItem("lisensyado-session-ended", "1");
      window.dispatchEvent(new Event("lisensyado:session-ended"));
    }

    return response;
  },
});
