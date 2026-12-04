export interface NftAttribute {
  trait_type: string;
  value: string | number;
}

export interface Erc721Metadata {
  name: string;
  description: string;
  image: string;
  external_url?: string;
  attributes?: NftAttribute[];
}

// CIDv0 (Qm...) and the CIDv1 forms Pinata and Kubo return for cid version 1.
const CID_RE = /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|bafy[a-z2-7]+|bafkrei[a-z2-7]+)$/;

export function ipfsUri(cid: string): string {
  const trimmed = cid.trim();
  if (trimmed.startsWith("ipfs://")) {
    const bare = trimmed.slice("ipfs://".length);
    if (!CID_RE.test(bare)) throw new Error(`Not a CID: ${trimmed}`);
    return trimmed;
  }
  if (!CID_RE.test(trimmed)) throw new Error(`Not a CID: ${trimmed}`);
  return `ipfs://${trimmed}`;
}

// Store ipfs:// in the token URI. Use a gateway only when a browser has to fetch it.
export function gatewayUrl(cidOrUri: string, gateway = "https://ipfs.io", path = ""): string {
  const bare = cidOrUri.trim().replace(/^ipfs:\/\//, "");
  if (!CID_RE.test(bare)) throw new Error(`Not a CID: ${cidOrUri}`);
  const base = gateway.replace(/\/$/, "");
  const extra = path ? `/${path.replace(/^\//, "")}` : "";
  return `${base}/ipfs/${bare}${extra}`;
}

export function buildErc721Metadata(input: {
  name: string;
  description: string;
  imageCid: string;
  externalUrl?: string;
  attributes?: NftAttribute[];
}): Erc721Metadata {
  const name = input.name.trim();
  const description = input.description.trim();
  if (!name) throw new Error("NFT name is required");
  if (!description) throw new Error("NFT description is required");
  return {
    name,
    description,
    image: ipfsUri(input.imageCid),
    ...(input.externalUrl ? { external_url: input.externalUrl } : {}),
    ...(input.attributes && input.attributes.length > 0
      ? { attributes: input.attributes }
      : {}),
  };
}
