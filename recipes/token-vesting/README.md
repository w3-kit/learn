# token-vesting

Lock SPL tokens in the w3-kit vesting program and release them on a cliff plus
linear schedule.

## What this does

An authority creates a vesting schedule for a beneficiary and a mint, deposits
tokens into a program-owned vault, and anyone can release the amount that has
vested. The schedule lives in `w3-kit/contracts` at `solana/vesting`.

This recipe is Solana-only. The program id below is the localnet id from
`solana/vesting/Anchor.toml` (`EHBdtEnaqTPmQM7sg8pSJD9dofSgH6Q3A6L51KKDS3cL`).
Deploy that program and point the example at the same cluster before sending
transactions. A deploy with a different key needs a new program id.

## Steps

1. `initialize(schedule_id, start_time, duration, cliff_duration, revocable)`
   creates the schedule PDA and the vault token account.
2. `deposit(amount)` moves tokens from the depositor into the vault with
   `transfer_checked`.
3. `release()` moves the releasable amount from the vault to the beneficiary.
   The payer signs. The beneficiary does not have to.

`start_time` must be non-zero, `duration` must be greater than zero, and
`cliff_duration` must be less than or equal to `duration`.

## Cliff and linear unlock

```
if now < start_time + cliff_duration:
    vested = 0
elif now >= start_time + duration:
    vested = total_deposited
else:
    vested = total_deposited * (now - start_time) / duration

releasable = vested - released_amount
```

The linear term starts at `start_time`. When the cliff ends, the beneficiary
can release the tokens that accrued during the cliff. With 1,000,000 tokens,
a duration of 100 seconds, and a cliff of 50 seconds:

| `now`         | releasable |
| ------------- | ---------- |
| `start + 49`  | 0          |
| `start + 50`  | 500,000    |
| `start + 80`  | 800,000    |
| `start + 100` | 1,000,000  |

A deposit made after `start_time` is vested for the time already elapsed.
Deposit the full grant at or before `start_time`.

## Accounts

| Instruction  | Accounts, in program order                                                                           |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| `initialize` | authority (signer), beneficiary, mint, vesting schedule, vault, system program, token program, rent  |
| `deposit`    | depositor (signer), vesting schedule, mint, depositor token account, vault, token program            |
| `release`    | payer (signer), beneficiary, vesting schedule, mint, beneficiary token account, vault, token program |

PDA seeds:

- schedule: `"vesting" + authority + beneficiary + mint + schedule_id` as a little-endian `u64`
- vault: `"vault" + vesting schedule`

`schedule_id` lets one authority create several schedules for the same
beneficiary and mint. Pass the token program that owns the mint (SPL Token or
Token-2022).

## Security notes

- `release` is permissionless. Tokens still go to the beneficiary token account
  whose owner is the schedule beneficiary.
- A revocable schedule can be cancelled by the authority. Vested tokens that
  are still in the vault go to the beneficiary. Unvested tokens return to the
  authority. The schedule then rejects further deposits and releases.
- The localnet program id is not a mainnet or devnet deployment.

## Files

- `solana.tsx`: instruction builders, PDA helpers, and the cliff math
- `token-vesting.learn.md`: how the schedule, cliff, and release fit together
- `example/solana/page.tsx`: wallet page that runs the same component on localnet
