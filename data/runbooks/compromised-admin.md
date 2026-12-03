# Compromised administrator account

## Signs
An administrator signs in from an unusual address or country, then creates accounts, grants admin rights, reads secrets or creates access keys. New privileged accounts created right after a suspicious login are a common persistence method.

## Triage
List every account, permission change and key created by the administrator since the suspicious login. Treat each one as untrusted until the real owner confirms it. Check whether secrets files were opened.

## Containment
Disable the compromised administrator account and any account it created. Revoke its sessions, tokens and keys. Review permissions granted during the incident and remove those that were not requested.

## Recovery and follow-up
Rotate every secret the account could read, because reading a secret must be assumed to mean it was copied. Restore the administrator only after a password reset and hardware-based multi-factor enrolment.
