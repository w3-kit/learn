"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { useState } from "react";

/**
 * Localnet program id from w3-kit/contracts `solana/vesting`.
 * `declare_id!` in programs/vesting/src/lib.rs and `[programs.localnet]` in Anchor.toml.
 * Replace this after a deploy that uses a different key.
 */
export const VESTING_PROGRAM_ID = new PublicKey("EHBdtEnaqTPmQM7sg8pSJD9dofSgH6Q3A6L51KKDS3cL");

/** Anchor 1.0 sighash: sha256("global:<instruction>")[..8]. */
const INITIALIZE_DISCRIMINATOR = Uint8Array.from([175, 175, 109, 31, 13, 152, 155, 237]);
const DEPOSIT_DISCRIMINATOR = Uint8Array.from([242, 35, 198, 137, 82, 225, 242, 182]);
const RELEASE_DISCRIMINATOR = Uint8Array.from([253, 249, 15, 206, 28, 127, 193, 241]);
const REVOKE_DISCRIMINATOR = Uint8Array.from([170, 23, 31, 34, 133, 173, 93, 242]);

const ACCOUNT_DISCRIMINATOR_LEN = 8;

export type VestingScheduleData = {
  authority: PublicKey;
  beneficiary: PublicKey;
  mint: PublicKey;
  startTime: bigint;
  duration: bigint;
  cliffDuration: bigint;
  totalDeposited: bigint;
  releasedAmount: bigint;
  revocable: boolean;
  revoked: boolean;
  scheduleId: bigint;
};

export type VestingParams = {
  authority: PublicKey;
  beneficiary: PublicKey;
  mint: PublicKey;
  scheduleId: bigint;
  tokenProgram?: PublicKey;
};

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u64le(value: bigint): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, value, true);
  return out;
}

function readU64(bytes: Uint8Array, offset: number): bigint {
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
  return view.getBigUint64(0, true);
}

/**
 * Field order matches `VestingSchedule` in programs/vesting/src/state.rs.
 * The first 8 bytes are the Anchor account discriminator.
 */
export function decodeVestingSchedule(data: Uint8Array): VestingScheduleData {
  const bytes = Uint8Array.from(data);
  let offset = ACCOUNT_DISCRIMINATOR_LEN;
  const readPubkey = () => {
    const key = new PublicKey(bytes.subarray(offset, offset + 32));
    offset += 32;
    return key;
  };

  const authority = readPubkey();
  const beneficiary = readPubkey();
  const mint = readPubkey();
  const startTime = readU64(bytes, offset);
  offset += 8;
  const duration = readU64(bytes, offset);
  offset += 8;
  const cliffDuration = readU64(bytes, offset);
  offset += 8;
  const totalDeposited = readU64(bytes, offset);
  offset += 8;
  const releasedAmount = readU64(bytes, offset);
  offset += 8;
  const revocable = bytes[offset] === 1;
  offset += 1;
  const revoked = bytes[offset] === 1;
  offset += 1;
  const scheduleId = readU64(bytes, offset);

  return {
    authority,
    beneficiary,
    mint,
    startTime,
    duration,
    cliffDuration,
    totalDeposited,
    releasedAmount,
    revocable,
    revoked,
    scheduleId,
  };
}

/** Same formula as `compute_vested_amount` in instructions/release.rs. */
export function vestedAmount(
  schedule: Pick<VestingScheduleData, "startTime" | "duration" | "cliffDuration" | "totalDeposited">,
  now: bigint,
): bigint {
  const cliffEnd = schedule.startTime + schedule.cliffDuration;
  const end = schedule.startTime + schedule.duration;
  if (now < cliffEnd) return 0n;
  if (now >= end) return schedule.totalDeposited;
  const elapsed = now - schedule.startTime;
  return (schedule.totalDeposited * elapsed) / schedule.duration;
}

/** `releasable = vested - released_amount`, floored at zero. */
export function releasableAmount(
  schedule: Pick<
    VestingScheduleData,
    "startTime" | "duration" | "cliffDuration" | "totalDeposited" | "releasedAmount"
  >,
  now: bigint,
): bigint {
  const vested = vestedAmount(schedule, now);
  if (vested <= schedule.releasedAmount) return 0n;
  return vested - schedule.releasedAmount;
}

export function deriveVestingAddresses(
  params: VestingParams,
  programId: PublicKey = VESTING_PROGRAM_ID,
): { vestingSchedule: PublicKey; vault: PublicKey } {
  const [vestingSchedule] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("vesting"),
      params.authority.toBuffer(),
      params.beneficiary.toBuffer(),
      params.mint.toBuffer(),
      Buffer.from(u64le(params.scheduleId)),
    ],
    programId,
  );
  const [vault] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), vestingSchedule.toBuffer()],
    programId,
  );
  return { vestingSchedule, vault };
}

function account(pubkey: PublicKey, isSigner: boolean, isWritable: boolean) {
  return { pubkey, isSigner, isWritable };
}

function vestingIx(data: Uint8Array, keys: ReturnType<typeof account>[], programId = VESTING_PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys,
    data: Buffer.from(data),
  });
}

/** Account order matches `Initialize` in instructions/initialize.rs. */
export function buildInitializeInstruction(
  params: VestingParams & {
    startTime: bigint;
    duration: bigint;
    cliffDuration: bigint;
    revocable: boolean;
  },
  programId: PublicKey = VESTING_PROGRAM_ID,
): TransactionInstruction {
  const tokenProgram = params.tokenProgram ?? TOKEN_PROGRAM_ID;
  const { vestingSchedule, vault } = deriveVestingAddresses(params, programId);
  const data = concatBytes([
    INITIALIZE_DISCRIMINATOR,
    u64le(params.scheduleId),
    u64le(params.startTime),
    u64le(params.duration),
    u64le(params.cliffDuration),
    Uint8Array.from([params.revocable ? 1 : 0]),
  ]);

  return vestingIx(
    data,
    [
      account(params.authority, true, true),
      account(params.beneficiary, false, false),
      account(params.mint, false, false),
      account(vestingSchedule, false, true),
      account(vault, false, true),
      account(SystemProgram.programId, false, false),
      account(tokenProgram, false, false),
      account(SYSVAR_RENT_PUBKEY, false, false),
    ],
    programId,
  );
}

/** Account order matches `Deposit` in instructions/deposit.rs. */
export function buildDepositInstruction(
  params: VestingParams & { depositor: PublicKey; depositorTokenAccount: PublicKey; amount: bigint },
  programId: PublicKey = VESTING_PROGRAM_ID,
): TransactionInstruction {
  const tokenProgram = params.tokenProgram ?? TOKEN_PROGRAM_ID;
  const { vestingSchedule, vault } = deriveVestingAddresses(params, programId);
  return vestingIx(
    concatBytes([DEPOSIT_DISCRIMINATOR, u64le(params.amount)]),
    [
      account(params.depositor, true, true),
      account(vestingSchedule, false, true),
      account(params.mint, false, false),
      account(params.depositorTokenAccount, false, true),
      account(vault, false, true),
      account(tokenProgram, false, false),
    ],
    programId,
  );
}

/** Account order matches `Release` in instructions/release.rs. The payer signs. */
export function buildReleaseInstruction(
  params: VestingParams & { payer: PublicKey; beneficiaryTokenAccount: PublicKey },
  programId: PublicKey = VESTING_PROGRAM_ID,
): TransactionInstruction {
  const tokenProgram = params.tokenProgram ?? TOKEN_PROGRAM_ID;
  const { vestingSchedule, vault } = deriveVestingAddresses(params, programId);
  return vestingIx(
    RELEASE_DISCRIMINATOR,
    [
      account(params.payer, true, true),
      account(params.beneficiary, false, false),
      account(vestingSchedule, false, true),
      account(params.mint, false, false),
      account(params.beneficiaryTokenAccount, false, true),
      account(vault, false, true),
      account(tokenProgram, false, false),
    ],
    programId,
  );
}

/** Account order matches `Revoke` in instructions/revoke.rs. */
export function buildRevokeInstruction(
  params: VestingParams & { authorityTokenAccount: PublicKey; beneficiaryTokenAccount: PublicKey },
  programId: PublicKey = VESTING_PROGRAM_ID,
): TransactionInstruction {
  const tokenProgram = params.tokenProgram ?? TOKEN_PROGRAM_ID;
  const { vestingSchedule, vault } = deriveVestingAddresses(params, programId);
  return vestingIx(
    REVOKE_DISCRIMINATOR,
    [
      account(params.authority, true, true),
      account(vestingSchedule, false, true),
      account(params.mint, false, false),
      account(params.authorityTokenAccount, false, true),
      account(params.beneficiaryTokenAccount, false, true),
      account(vault, false, true),
      account(tokenProgram, false, false),
    ],
    programId,
  );
}

function associatedTokenAccount(mint: PublicKey, owner: PublicKey, tokenProgram: PublicKey) {
  return getAssociatedTokenAddressSync(mint, owner, false, tokenProgram, ASSOCIATED_TOKEN_PROGRAM_ID);
}

export function TokenVesting() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [beneficiary, setBeneficiary] = useState("");
  const [mint, setMint] = useState("");
  const [scheduleId, setScheduleId] = useState("0");
  const [startTime, setStartTime] = useState(() => String(Math.floor(Date.now() / 1000) + 60));
  const [duration, setDuration] = useState("3600");
  const [cliffDuration, setCliffDuration] = useState("600");
  const [amount, setAmount] = useState("1000000");
  const [revocable, setRevocable] = useState(true);
  const [status, setStatus] = useState("");
  const [preview, setPreview] = useState("");

  const paramsOrStatus = (): VestingParams | null => {
    if (!publicKey) {
      setStatus("Connect a wallet on the same cluster as the vesting program.");
      return null;
    }
    try {
      return {
        authority: publicKey,
        beneficiary: new PublicKey(beneficiary),
        mint: new PublicKey(mint),
        scheduleId: BigInt(scheduleId),
      };
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Invalid schedule inputs");
      return null;
    }
  };

  const send = async (tx: Transaction) => {
    if (!publicKey) return;
    const signature = await sendTransaction(tx, connection);
    await connection.confirmTransaction(signature, "confirmed");
    setStatus(`Confirmed ${signature}`);
  };

  const handleInitialize = async () => {
    const params = paramsOrStatus();
    if (!params) return;
    try {
      const tx = new Transaction().add(
        buildInitializeInstruction({
          ...params,
          startTime: BigInt(startTime),
          duration: BigInt(duration),
          cliffDuration: BigInt(cliffDuration),
          revocable,
        }),
      );
      await send(tx);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "initialize failed");
    }
  };

  const handleDeposit = async () => {
    const params = paramsOrStatus();
    if (!params || !publicKey) return;
    try {
      const tokenProgram = TOKEN_PROGRAM_ID;
      const depositorTokenAccount = associatedTokenAccount(params.mint, publicKey, tokenProgram);
      const tx = new Transaction().add(
        createAssociatedTokenAccountIdempotentInstruction(
          publicKey,
          depositorTokenAccount,
          publicKey,
          params.mint,
          tokenProgram,
        ),
        buildDepositInstruction({
          ...params,
          depositor: publicKey,
          depositorTokenAccount,
          amount: BigInt(amount),
        }),
      );
      await send(tx);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "deposit failed");
    }
  };

  const handleRelease = async () => {
    const params = paramsOrStatus();
    if (!params || !publicKey) return;
    try {
      const tokenProgram = TOKEN_PROGRAM_ID;
      const beneficiaryTokenAccount = associatedTokenAccount(params.mint, params.beneficiary, tokenProgram);
      const tx = new Transaction().add(
        createAssociatedTokenAccountIdempotentInstruction(
          publicKey,
          beneficiaryTokenAccount,
          params.beneficiary,
          params.mint,
          tokenProgram,
        ),
        buildReleaseInstruction({
          ...params,
          payer: publicKey,
          beneficiaryTokenAccount,
        }),
      );
      await send(tx);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "release failed");
    }
  };

  const handlePreview = async () => {
    const params = paramsOrStatus();
    if (!params) return;
    try {
      const { vestingSchedule } = deriveVestingAddresses(params);
      const info = await connection.getAccountInfo(vestingSchedule);
      if (!info) {
        setPreview("Schedule account not found.");
        return;
      }
      const schedule = decodeVestingSchedule(info.data);
      const slot = await connection.getSlot();
      const blockTime = await connection.getBlockTime(slot);
      const now = BigInt(blockTime ?? Math.floor(Date.now() / 1000));
      setPreview(
        `vested ${vestedAmount(schedule, now)}, releasable ${releasableAmount(schedule, now)}, deposited ${schedule.totalDeposited}, released ${schedule.releasedAmount}`,
      );
    } catch (error) {
      setPreview(error instanceof Error ? error.message : "preview failed");
    }
  };

  return (
    <div>
      <h2>Token vesting</h2>
      <p>Connected: {publicKey?.toBase58() ?? "no wallet"}</p>
      <p>Program: {VESTING_PROGRAM_ID.toBase58()}</p>
      <label>
        Beneficiary{" "}
        <input value={beneficiary} onChange={(event) => setBeneficiary(event.target.value)} />
      </label>
      <label>
        Mint <input value={mint} onChange={(event) => setMint(event.target.value)} />
      </label>
      <label>
        Schedule id <input value={scheduleId} onChange={(event) => setScheduleId(event.target.value)} />
      </label>
      <label>
        Start (unix) <input value={startTime} onChange={(event) => setStartTime(event.target.value)} />
      </label>
      <label>
        Duration (seconds) <input value={duration} onChange={(event) => setDuration(event.target.value)} />
      </label>
      <label>
        Cliff (seconds) <input value={cliffDuration} onChange={(event) => setCliffDuration(event.target.value)} />
      </label>
      <label>
        Deposit amount <input value={amount} onChange={(event) => setAmount(event.target.value)} />
      </label>
      <label>
        <input type="checkbox" checked={revocable} onChange={(event) => setRevocable(event.target.checked)} /> Revocable
      </label>
      <div>
        <button type="button" onClick={handleInitialize} disabled={!publicKey}>
          Create schedule
        </button>
        <button type="button" onClick={handleDeposit} disabled={!publicKey}>
          Deposit
        </button>
        <button type="button" onClick={handleRelease} disabled={!publicKey}>
          Release vested
        </button>
        <button type="button" onClick={handlePreview} disabled={!publicKey}>
          Preview unlock
        </button>
      </div>
      {status ? <p>{status}</p> : null}
      {preview ? <p>{preview}</p> : null}
    </div>
  );
}
