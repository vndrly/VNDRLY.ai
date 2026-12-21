export async function catalogRequest<T>(
  path: string,
  body?: unknown,
  method = "POST",
  key?: string,
): Promise<T> {
  const response = await fetch(
    `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api${path}`,
    {
      credentials: "include",
      ...(body === undefined
        ? {}
        : {
            method,
            headers: {
              "Content-Type": "application/json",
              ...(key ? { "Idempotency-Key": key } : {}),
            },
            body: JSON.stringify(body),
          }),
    },
  );
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.error ?? result.code ?? "Unable to save. Refresh and try again.",
    );
  return result;
}
