const API_URL = "http://localhost:5000";

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...options.headers,
    },
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Some server errors may not return JSON.
  }

  if (!response.ok) {
    throw new Error(
      data.error ||
        (response.status === 429
          ? "Too many requests. Please wait and try again."
          : `Request failed (${response.status}).`)
    );
  }

  return data;
}

export { API_URL };
