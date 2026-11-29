import { request } from "node:http";
import type { OutgoingHttpHeaders } from "node:http";

export function httpStatus(
  url: string,
  headers: OutgoingHttpHeaders,
  body?: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      { headers, method: body === undefined ? "GET" : "POST" },
      (response) => {
        response.on("error", reject);
        response.on("end", () => resolve(response.statusCode ?? 0));
        response.resume();
      },
    );
    outgoing.on("error", reject);
    outgoing.end(body);
  });
}
