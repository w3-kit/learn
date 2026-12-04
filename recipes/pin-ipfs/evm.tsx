"use client";

import { useState } from "react";
import { buildErc721Metadata, gatewayUrl } from "./metadata";

export function NftMetadataForm() {
  const [name, setName] = useState("Sunrise #1");
  const [description, setDescription] = useState("A dawn sky, stored by CID.");
  const [imageCid, setImageCid] = useState("");
  const [gateway, setGateway] = useState("https://ipfs.io");

  const preview = (() => {
    if (!imageCid.trim()) return { metadata: null, imageGateway: "", error: null };
    try {
      return {
        metadata: buildErc721Metadata({ name, description, imageCid }),
        imageGateway: gatewayUrl(imageCid, gateway),
        error: null,
      };
    } catch (err) {
      return {
        metadata: null,
        imageGateway: "",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  })();

  return (
    <div>
      <h2>NFT metadata</h2>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
      <input
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Description"
      />
      <input
        value={imageCid}
        onChange={(e) => setImageCid(e.target.value)}
        placeholder="Image CID (bafy... or Qm...)"
      />
      <input
        value={gateway}
        onChange={(e) => setGateway(e.target.value)}
        placeholder="Gateway origin"
      />
      {preview.error && <p>Error: {preview.error}</p>}
      {preview.metadata && (
        <div>
          <p>Image URI: {preview.metadata.image}</p>
          <p>Gateway: {preview.imageGateway}</p>
          <pre>{JSON.stringify(preview.metadata, null, 2)}</pre>
          <p>
            Upload this JSON from a server route with uploadJsonToPinata in pinning.ts.
            Pin the same CID on a second provider with pinCidWithPsa.
          </p>
        </div>
      )}
    </div>
  );
}
