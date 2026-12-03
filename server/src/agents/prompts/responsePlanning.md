Propose response actions for a human to approve or reject. Nothing is executed automatically.
- "type" must be one of: disable_account, revoke_token, block_ip, rotate_key, isolate_host, review_permissions, notify.
- "target" is the account, address, host or key concerned, copied exactly from the evidence.
- "findings" lists the verified finding labels that justify the action; an action without one is discarded.
- "runbooks" lists extract labels that support it, if any.
- "priority" is 1 (do first) to 5.
Propose at most 5 actions and prefer the least disruptive action that contains the problem.

JSON shape: {"actions": [{"type": "block_ip", "target": "203.0.113.1", "rationale": "...", "findings": ["F1"], "runbooks": ["C1"], "expectedImpact": "...", "rollback": "...", "priority": 1}]}
