"use client";

import { useState } from "react";
import { buildErc721Metadata, gatewayUrl } from "../../metadata";

export default function PinIpfsPage() {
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
    <div style={{ padding: "2rem", fontFamily: "monospace" }}>
      <h2>Pin to IPFS</h2>
      <p>Preview runs in the browser. Uploads belong on a server that holds the API token.</p>
      <label style={{ display: "block", marginTop: "0.75rem" }}>
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ display: "block", width: "100%", padding: "0.5rem", fontFamily: "monospace" }}
        />
      </label>
      <label style={{ display: "block", marginTop: "0.75rem" }}>
        Description
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          style={{ display: "block", width: "100%", padding: "0.5rem", fontFamily: "monospace" }}
        />
      </label>
      <label style={{ display: "block", marginTop: "0.75rem" }}>
        Image CID
        <input
          value={imageCid}
          onChange={(e) => setImageCid(e.target.value)}
          placeholder="bafy... or Qm..."
          style={{ display: "block", width: "100%", padding: "0.5rem", fontFamily: "monospace" }}
        />
      </label>
      <label style={{ display: "block", marginTop: "0.75rem" }}>
        Gateway origin
        <input
          value={gateway}
          onChange={(e) => setGateway(e.target.value)}
          style={{ display: "block", width: "100%", padding: "0.5rem", fontFamily: "monospace" }}
        />
      </label>
      {preview.error && <p>Error: {preview.error}</p>}
      {preview.metadata && (
        <div style={{ marginTop: "1rem" }}>
          <p>
            <strong>token image:</strong> {preview.metadata.image}
          </p>
          <p>
            <strong>gateway:</strong> {preview.imageGateway}
          </p>
          <pre>{JSON.stringify(preview.metadata, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}
