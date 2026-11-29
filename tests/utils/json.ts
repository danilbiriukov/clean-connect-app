export async function readJson<T = Record<string, unknown>>(
  response: Response,
): Promise<T> {
  const data: unknown = await response.json();
  return data as T;
}
