import type { NextFunction, Request, Response } from "express";

function localAuthority(value: string | undefined): string | null {
  if (!value || !/^(127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/i.test(value)) {
    return null;
  }
  const url = URL.parse(`http://${value}`);
  if (!url || url.port === "0") {
    return null;
  }
  return url.host;
}

export function protectHttp(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
      "connect-src 'self'; object-src 'none'; base-uri 'none'; " +
      "frame-ancestors 'none'; form-action 'self'",
  );

  const authority = localAuthority(request.headers.host);
  const origin = request.headers.origin;
  // Прокси разработки сохраняет Host браузера. Заголовки X-Forwarded-* не участвуют.
  if (
    !authority ||
    (origin !== undefined && origin !== `http://${authority}`) ||
    request.headers["sec-fetch-site"] === "cross-site"
  ) {
    response.status(403).json({
      statusCode: 403,
      message: "Источник запроса не разрешён.",
    });
    return;
  }

  if (request.method === "POST" && !request.is("application/json")) {
    response.status(415).json({
      statusCode: 415,
      message: "Используйте Content-Type application/json.",
    });
    return;
  }
  next();
}
