# Brute force and password spraying

## Signs
Many failed logins for one account from one address in a few minutes suggest password guessing. Failed logins for many different accounts from one address suggest password spraying. A successful login straight after a run of failures means a password was probably guessed.

## Triage
Confirm whether the successful login came from the same address as the failures. Check whether the account holder recognises the address and the time. Review everything the account did after the successful login.

## Containment
Block the source address at the identity provider or firewall. If any login succeeded, reset the password, end active sessions and require multi-factor authentication before the account is used again. Do not disable an account only because it was targeted and no login succeeded; that lets an attacker lock users out at will.

## Recovery and follow-up
Enable multi-factor authentication and login rate limits. Check other accounts for logins from the same address.
