# Learn: Token vesting

## The schedule

The w3-kit vesting program (`solana/vesting` in the contracts repo) locks SPL
tokens for a beneficiary. One account, `VestingSchedule`, stores the authority,
beneficiary, mint, `start_time`, `duration`, `cliff_duration`, how much has
been deposited, how much has been released, whether the schedule is revocable,
and whether it has been revoked.

The vault is a separate token account. Its authority is the schedule PDA, so
only the program can move the tokens, by signing with the schedule seeds.

## Cliff, then linear from the start

The program reads `Clock::get().unix_timestamp`.

```
cliff_end = start_time + cliff_duration
end = start_time + duration

if now < cliff_end:
    vested = 0
elif now >= end:
    vested = total_deposited
else:
    vested = total_deposited * (now - start_time) / duration
```

Division is integer division. `releasable` is `vested - released_amount`, and
it floors at zero.

The cliff is a gate. The linear term still counts from `start_time`. At the
cliff, the beneficiary can take the share that accrued while the gate was
closed.

The program tests use 1,000,000 base units. With `duration = 100` and
`cliff_duration = 0`, a release at `start + 50` pays 500,000. With
`cliff_duration = 50`, a release at `start + 49` fails with `NothingToRelease`,
and a release at `start + 80` pays 800,000. At the cliff boundary itself
(`start + 50`) the same formula pays 500,000.

`total_deposited` grows on every `deposit`. A deposit at the midpoint of a
schedule with no cliff is already half vested. Put the whole grant in at or
before `start_time` if the beneficiary should wait for the cliff.

## Create, deposit, release

`initialize` checks `start_time != 0`, `duration > 0`, and
`cliff_duration <= duration`. It sets `total_deposited` and `released_amount`
to zero. The authority pays rent for the schedule and the vault. The
beneficiary account is stored as a pubkey. It does not have to exist yet.

`deposit` requires `amount > 0` and a schedule that is not revoked. The
program calls `transfer_checked` from the depositor's token account into the
vault, then adds `amount` to `total_deposited`. The depositor signs. The
schedule PDA is derived from the stored authority, beneficiary, mint, and
`schedule_id`, so a depositor who did not create the schedule still has to
pass those same seeds.

`release` is permissionless. The payer signs and pays the fee. The program
recomputes the releasable amount, requires it to be greater than zero, and
`transfer_checked`s that amount to a token account owned by the beneficiary
for the schedule mint. It then adds the amount to `released_amount`.

Both transfers pass the mint decimals into `transfer_checked`, so the mint
account has to be the schedule mint and the token program has to be the one
that owns that mint. SPL Token and Token-2022 both work.

## Revoke

If `revocable` is true, the authority can `revoke`. The program pays the
beneficiary whatever is vested and still in the vault, returns the unvested
remainder to the authority's token account, sets `revoked`, and adds the
beneficiary's payout to `released_amount`. Later `deposit` and `release` calls
fail with `AlreadyRevoked`. A schedule created with `revocable = false` fails
revoke with `NotRevocable`.

## Addresses

```
schedule = PDA(["vesting", authority, beneficiary, mint, schedule_id_le_bytes])
vault    = PDA(["vault", schedule])
```

`schedule_id` is a `u64`. Using 0, 1, 2, ... creates parallel grants for the
same authority, beneficiary, and mint.

Build the instructions in that account order. Anchor's test client fills in
the system program and the rent sysvar. A raw `initialize` instruction still
lists every account. Its last three accounts are the system program, the
token program, and the rent sysvar.
