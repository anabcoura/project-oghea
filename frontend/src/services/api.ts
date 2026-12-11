export const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    let detail = `Erro HTTP ${response.status}`;
    try {
      const errData = (await response.json()) as {
        detail?:
          | string
          | Array<{ msg?: string }>
          | { msg?: string };
      };
      if (typeof errData?.detail === "string") {
        detail = errData.detail;
      } else if (Array.isArray(errData?.detail)) {
        const firstMessage = errData.detail.find((item) => item?.msg)?.msg;
        if (firstMessage) detail = firstMessage;
      } else if (errData?.detail?.msg) {
        detail = errData.detail.msg;
      }
    } catch {
      // Ignora corpo nao-JSON
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export function getWsUrl(path: string): string {
  const normalizedBase = API_BASE_URL.replace(/\/+$/, "");
  const wsBase = normalizedBase.startsWith("https://")
    ? normalizedBase.replace("https://", "wss://")
    : normalizedBase.replace("http://", "ws://");
  return `${wsBase}${path}`;
}
