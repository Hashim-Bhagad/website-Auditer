const API_URL = import.meta.env.VITE_API_URL || '';

export async function auditUrl(url) {
  const res = await fetch(`${API_URL}/api/audit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw { status: res.status, ...data };
  }

  return data;
}
