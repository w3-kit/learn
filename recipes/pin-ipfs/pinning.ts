// Server module. Import it from a route handler or a script.
// Do not mark this file as a client component. Next.js turns those exports
// into client references, and a server call then throws.

const PINATA_UPLOADS = "https://uploads.pinata.cloud/v3/files";
const PINATA_FILES = "https://api.pinata.cloud/v3/files/public";

// Filebase implements the IPFS Pinning Service API. Other PSA providers
// use the same JSON at their own pins collection.
export const FILEBASE_PINS = "https://api.filebase.io/v1/ipfs/pins";

export interface PinataFile {
  id: string;
  name: string;
  cid: string;
  size: number;
  number_of_files: number;
  mime_type: string;
}

export interface PinataPinRequest {
  id: string;
  cid: string;
  status: string;
}

export interface PsaPinStatus {
  requestid: string;
  status: "queued" | "pinning" | "pinned" | "failed";
  created: string;
  pin: {
    cid: string;
    name?: string;
  };
}

export function jsonFile(value: unknown, filename: string): File {
  return new File([JSON.stringify(value)], filename, { type: "application/json" });
}

async function pinataData<T>(response: Response): Promise<T> {
  const text = await response.text();
  let body: { data?: T } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: T };
    } catch {
      throw new Error(`Pinata returned non-JSON (${response.status})`);
    }
  }
  if (!response.ok || body.data === undefined) {
    throw new Error(`Pinata request failed (${response.status}): ${text.slice(0, 180)}`);
  }
  return body.data;
}

// ★ network must be "public" for NFT metadata. Pinata defaults an omitted
//    network field to private, and a public gateway cannot read a private CID.
export async function uploadToPinata(
  file: File,
  jwt: string,
  options?: { name?: string; network?: "public" | "private" },
): Promise<PinataFile> {
  const form = new FormData();
  form.append("file", file);
  form.append("network", options?.network ?? "public");
  form.append("cid_version", "v1");
  if (options?.name) form.append("name", options.name);

  const response = await fetch(PINATA_UPLOADS, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form,
  });
  return pinataData<PinataFile>(response);
}

export async function uploadJsonToPinata(
  value: unknown,
  filename: string,
  jwt: string,
): Promise<PinataFile> {
  return uploadToPinata(jsonFile(value, filename), jwt, { name: filename });
}

// `id` on the result is a pin request id, not a file id. Cancel it with
// cancelPinataPinByCid while it is queued. After it finishes, look up the
// file id with pinataFilesByCid and call deletePinataFile.
export async function pinCidOnPinata(
  cid: string,
  jwt: string,
  name?: string,
): Promise<PinataPinRequest> {
  const response = await fetch(`${PINATA_FILES}/pin_by_cid`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ cid, ...(name ? { name } : {}) }),
  });
  return pinataData(response);
}

export async function pinataFilesByCid(cid: string, jwt: string): Promise<PinataFile[]> {
  const url = new URL(PINATA_FILES);
  url.searchParams.set("cid", cid);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${jwt}` },
  });
  const data = await pinataData<{ files: PinataFile[] }>(response);
  return data.files;
}

// Deletes a finished file by the id from pinataFilesByCid.
export async function deletePinataFile(fileId: string, jwt: string): Promise<void> {
  const response = await fetch(`${PINATA_FILES}/${fileId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${jwt}` },
  });
  if (!response.ok) {
    throw new Error(`Pinata delete failed (${response.status})`);
  }
}

// Cancels a queued pin_by_cid request. The id comes from pinCidOnPinata.
export async function cancelPinataPinByCid(requestId: string, jwt: string): Promise<void> {
  const response = await fetch(`${PINATA_FILES}/pin_by_cid/${requestId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${jwt}` },
  });
  if (!response.ok) {
    throw new Error(`Pinata cancel failed (${response.status})`);
  }
}

// Local Kubo node. `ipfs daemon` serves this API on 127.0.0.1:5001.
export async function addToKubo(file: File, apiUrl = "http://127.0.0.1:5001"): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const base = apiUrl.replace(/\/$/, "");
  const response = await fetch(`${base}/api/v0/add?cid-version=1`, {
    method: "POST",
    body: form,
  });
  if (!response.ok) throw new Error(`Kubo add failed (${response.status})`);
  const body = (await response.json()) as { Hash?: string };
  if (!body.Hash) throw new Error("Kubo response is missing Hash");
  return body.Hash;
}

// Pin a CID that already exists on the network. Filebase returns 202.
export async function pinCidWithPsa(
  pinsUrl: string,
  token: string,
  cid: string,
  name?: string,
): Promise<PsaPinStatus> {
  const response = await fetch(pinsUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ cid, ...(name ? { name } : {}) }),
  });
  if (response.status !== 202 && response.status !== 200) {
    const detail = (await response.text()).slice(0, 180);
    throw new Error(`Pinning service rejected ${cid} (${response.status}): ${detail}`);
  }
  return (await response.json()) as PsaPinStatus;
}

export async function deletePsaPin(
  pinsUrl: string,
  token: string,
  requestId: string,
): Promise<void> {
  const response = await fetch(`${pinsUrl.replace(/\/$/, "")}/${requestId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status !== 202 && response.status !== 200) {
    throw new Error(`Unpin failed (${response.status})`);
  }
}
