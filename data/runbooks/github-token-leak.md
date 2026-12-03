# GitHub token, deploy key or repository exposure

## Signs
A personal access token or deploy key created after a suspicious login, branch protection switched off, a private repository made public, or unusual cloning of private repositories.

## Triage
Check the organisation audit log for who created the token or key and from where. Find which repositories the token can reach. Look for clones and downloads after it was created.

## Containment
Revoke the token or delete the deploy key. If a repository was made public by mistake or by an attacker, make it private again and switch branch protection back on.

## Recovery and follow-up
Assume that anything in a repository that was public, even briefly, has been copied. Rotate every secret found in its history. Turn on secret scanning and push protection.
