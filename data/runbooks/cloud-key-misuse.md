# Access key and API credential misuse

## Signs
A new access key created by an account that does not normally create keys, a key used from an unfamiliar address, or a key created shortly after a suspicious login.

## Triage
Find who created the key, which permissions it carries, and every action it has performed. Check scheduled rotation records before treating a new key as hostile.

## Containment
Deactivate the key, then delete it once no legitimate service depends on it. Rotate other keys held by the same account.

## Recovery and follow-up
Prefer short-lived credentials. Alert on key creation by privileged accounts.
