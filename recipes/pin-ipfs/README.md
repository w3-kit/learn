# Pin to IPFS

Build ERC-721 metadata and pin the bytes so the CID keeps resolving.

## What this does

IPFS names a file by its contents. The CID is the name. A CID does not stay
online by itself. Somebody has to pin it. This recipe uploads bytes to
Pinata, adds the same bytes to a local Kubo node, and pins an existing CID
through the IPFS Pinning Service API (Filebase). It also builds the JSON
that ERC-721 `tokenURI` should point at, and turns a CID into an `ipfs://`
URI or a gateway URL.

web3.storage and its successor Storacha are not in the code. Storacha shut
uploads off on 2026-04-15 and stopped serving the w3s.link gateway on
2026-05-31. A recipe that posted to those hosts would fail. The CID of
anything you already uploaded there is still valid. Pin that CID somewhere
that is still up.

## Two ways to get a CID, one way to replicate it

| Path                             | Sends the bytes?                      | Needs                               | Gets you                                     |
| -------------------------------- | ------------------------------------- | ----------------------------------- | -------------------------------------------- |
| Pinata `POST /v3/files`          | Yes                                   | `PINATA_JWT`                        | A public CIDv1 and a Pinata file id          |
| Kubo `POST /api/v0/add`          | Yes, to your node                     | `ipfs daemon` on port 5001          | A CID only your node has, until someone pins |
| Pinning Service API `POST /pins` | No. The CID must already be reachable | Filebase token, or any PSA provider | A second pin of a CID you already created    |

Pinata's upload defaults to the private network when you omit `network`.
Private CIDs do not resolve on a public gateway. The recipe always sends
`network=public` for NFT files.

## Metadata

`buildErc721Metadata` writes the JSON marketplaces read:

```json
{
  "name": "Sunrise #1",
  "description": "A dawn sky, stored by CID.",
  "image": "ipfs://bafy..."
}
```

Put that `ipfs://` URI in the contract. Build a gateway URL only at read
time, in the app. The gateway host is not part of the token.

## Security notes

- The Pinata JWT and the Filebase token are secrets. Read them from the server environment. A `NEXT_PUBLIC_` prefix publishes them in the browser bundle.
- Pinning a CID does not check that you like the bytes. Fetch and hash them yourself if the CID came from someone else.
- Deleting a pin drops your copy. It does not delete the CID. Anyone else who pinned it can still serve it.
- `https://ipfs.io` is a public gateway. It rate-limits. Use it to debug. Use your own gateway in a product.
- Treat a CID that fails the recipe's check as unusable. The check accepts a bare CIDv0 (`Qm...`) or the CIDv1 forms Pinata and Kubo return (`bafy...`, `bafkrei...`). It does not accept a directory path such as `ipfs://<cid>/1.png`. This recipe uploads one file and gets one CID.

## Files

- `metadata.ts`: CID check, `ipfs://` URIs, gateway URLs, ERC-721 JSON
- `pinning.ts`: Pinata v3 upload, Kubo add, and pinning-service pin and unpin. Import this from a server route or a script.
- `evm.tsx`: metadata preview form
- `example/evm/page.tsx`: runnable form that previews metadata and gateway URLs
- `pin-ipfs.learn.md`: content addressing, pinning, and what happened to web3.storage
