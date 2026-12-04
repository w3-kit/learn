# Pin to IPFS

## The name is the contents

IPFS does not have a "file at this path on this server" address. It hashes
the bytes, and that hash is the address. Change one byte and you get a
different address. Two people who pin the same bytes are holding the same
name, on purpose.

That name is a CID (Content Identifier). You will see two shapes:

- CIDv0 starts with `Qm`. It is the older base58 form. A lot of early NFT
  metadata still uses it.
- CIDv1, the way this recipe asks Pinata and Kubo to hash new files, starts
  with `bafy` (UnixFS) or `bafkrei` (raw). It is base32, so it survives in
  URLs without case mistakes.

The contract should store `ipfs://<cid>`. That string does not name a
company. Any gateway, or any node, can fetch it.

```
ipfs://<cid>
```

A gateway URL is a normal HTTPS link that asks some operator to fetch that
CID for you:

```
https://ipfs.io/ipfs/<cid>
https://<your-gateway>/ipfs/<cid>
```

`gatewayUrl` builds that path URL. The default host is `https://ipfs.io`.
It is for the browser.
If you write the gateway host into the NFT, you have pinned the file to one
company's DNS. When that host goes away, the token URI breaks even though
the CID is fine. Storacha's `w3s.link` gateway is the recent example. It
stopped serving content on 2026-05-31. Tokens that stored `ipfs://` kept
working on any other gateway. Tokens that stored `https://w3s.link/ipfs/...`
did not.

## Adding is not pinning

An IPFS node can hold a block for a while and then drop it. Garbage
collection deletes anything the node is not pinning. "It uploaded" and "it
will still be there in a year" are different events.

Three calls in this recipe cover the difference:

1. `uploadToPinata` sends the bytes to Pinata's public network and Pinata
   pins them. You get a CID and a file id. The file id is how you delete
   the pin later. Pinata's delete route takes that id, not the CID.
2. `addToKubo` sends the bytes to your own `ipfs daemon`. You get a CID. The
   bytes live as long as that daemon pins them and stays online.
3. `pinCidWithPsa` tells a pinning service, Filebase in the sample, to fetch
   a CID that is already on the network and pin it. The body is
   `{ "cid": "bafy..." }`. There are no bytes in the request. If nobody
   online has the CID, the pin sits in `queued` or goes `failed`.

The order for a new NFT is: upload the image, put that CID in the metadata
JSON, upload the JSON, store the JSON CID in the contract. If you want a
second company to keep the bytes, pin both CIDs through the pinning API
after the first upload has made them reachable.

## What the metadata file looks like

ERC-721 does not define the JSON on chain. It defines `tokenURI`, and
marketplaces agreed on a document:

```json
{
  "name": "Sunrise #1",
  "description": "A dawn sky, stored by CID.",
  "image": "ipfs://<image-cid>",
  "attributes": [{ "trait_type": "Sky", "value": "Clear" }]
}
```

`image` is itself an `ipfs://` URI, not a gateway URL, for the same reason
the token URI is. `buildErc721Metadata` refuses a missing name or
description and refuses an image value that is not a CID. Attributes are
optional. Pass them through when you have them. Do not invent traits to
fill the array.

Upload the image first so you know its CID, then build this JSON, then
upload the JSON. The contract's `tokenURI` is the JSON CID, not the image
CID.

## Pinata, Kubo, and the pinning API

Pinata's current upload is `POST https://uploads.pinata.cloud/v3/files`
with `multipart/form-data` and `Authorization: Bearer <jwt>`. The response
envelope is `{ "data": { "id", "cid", "name", "size", ... } }`. This recipe
reads `data.cid`. Files larger than 100 MB need Pinata's resumable (TUS)
upload. The sample is the single-request path, which is the right one for
an image and a metadata document.

The form field `network` matters. If you leave it out, Pinata treats the
upload as private. A public gateway cannot read a private CID, so a token
minted from it looks broken. `uploadToPinata` sends `network=public` unless
you pass `private` on purpose. `cid_version=v1` asks for a `bafy` / `bafkrei`
CID.

To pin a CID Pinata does not have yet:

```
POST https://api.pinata.cloud/v3/files/public/pin_by_cid
{ "cid": "bafy...", "name": "sunrise.json" }
```

The `id` in that response is a queued request id, not a file id.
`pinataFilesByCid` stays empty until the pin finishes, so it cannot cancel
the request. Cancel a queued request with
`DELETE /v3/files/public/pin_by_cid/<id>`. After the pin finishes, list
files with `?cid=` and delete the file id with
`DELETE /v3/files/public/<file id>`.

Kubo, the Go IPFS node, exposes:

```
POST http://127.0.0.1:5001/api/v0/add?cid-version=1
```

The body is multipart. One file comes back as `{ "Hash": "<cid>", "Name", "Size" }`.
Keep the API on localhost. An open 5001 port lets the internet add files
to your machine.

Filebase speaks the [IPFS Pinning Service API](https://ipfs.github.io/pinning-services-api-spec/).
The pins collection is `https://api.filebase.io/v1/ipfs/pins`. Create
returns 202 and a status object whose CID sits at `pin.cid`. Delete is
`DELETE /pins/<requestid>` and also returns 202. The same JSON works for
any provider that implements the spec. The token is a bearer token from
that provider. Filebase issues it per bucket.

A 401 from either host, with no token, is what you want before you send a
secret: the route exists and it demands auth. Both did that when this
recipe was written.

## web3.storage is closed

web3.storage was the free default in older NFT tutorials. It became
Storacha. On 2026-04-03 Storacha announced that the developer upload
service was shutting down. Uploads stopped on 2026-04-15. The w3s.link
gateway stopped on 2026-05-31. The old `@web3-storage/w3up-client` and
`@storacha/client` packages talk to a service that no longer accepts data.

Do not port those snippets forward. If you still have the original files,
upload them again with Pinata or Kubo. If you only have the CID and some
node still has the bytes, `pinCidWithPsa` or `pinCidOnPinata` is enough.
The contract does not need a new URI when the CID stays the same.

NFT.Storage Classic stopped taking uploads on 2024-06-30. That was a
separate shutdown, about two years before Storacha. Treat old nft.storage
examples as historical.

## What you pay for

You pay a pinner so the CID survives after your laptop sleeps. The bill is
storage, and sometimes bandwidth on a dedicated gateway. Public gateways
such as `ipfs.io` are free and shared, which means they throttle, and they
are not a promise that your file stays pinned.

A local Kubo node is free while it runs. It is not a backup. When the
process stops, the network has your CID only if another pin exists.

Pinata and Filebase both publish current prices on their own sites. Those
numbers move, so this recipe does not copy them. Compare a plan by three
questions: how much stored data, whether the gateway is dedicated, and
whether you can pin a CID you did not upload there. The third one is how
you leave a provider without reminting.

## A full mint, in order

```ts
import { buildErc721Metadata } from "./metadata";
import {
  uploadToPinata,
  uploadJsonToPinata,
  pinCidWithPsa,
  FILEBASE_PINS,
} from "./pinning";

const image = new File([imageBytes], "sunrise.png", { type: "image/png" });
const pinnedImage = await uploadToPinata(image, process.env.PINATA_JWT!, {
  name: "sunrise.png",
});

const metadata = buildErc721Metadata({
  name: "Sunrise #1",
  description: "A dawn sky, stored by CID.",
  imageCid: pinnedImage.cid,
  attributes: [{ trait_type: "Sky", value: "Clear" }],
});

const pinnedJson = await uploadJsonToPinata(
  metadata,
  "sunrise.json",
  process.env.PINATA_JWT!,
);

// Second copy. Filebase fetches the CID from the network. It does not receive the bytes here.
await pinCidWithPsa(
  FILEBASE_PINS,
  process.env.FILEBASE_TOKEN!,
  pinnedJson.cid,
  "sunrise.json",
);

// tokenURI = ipfs:// + pinnedJson.cid
```

Run that where the environment variables exist. `pinning.ts` has no
`"use client"` directive, so a route handler can import it. The React form
in `evm.tsx` only previews the JSON. It never sees the token.

## References

- Pinata upload and the `{ data: { cid } }` envelope:
  https://docs.pinata.cloud/files/uploading-files
- Pinata delete by file id: https://docs.pinata.cloud/files/deleting-files
- IPFS Pinning Service API:
  https://ipfs.github.io/pinning-services-api-spec/
- Filebase pins collection: https://docs.filebase.com/api-documentation/ipfs-pinning-service-api
- Storacha shutdown notice (2026-04-03), with the 2026-04-15 upload cutoff
  and the 2026-05-31 gateway cutoff.
