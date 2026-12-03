Reconstruct the attack from the events and the analysts' findings.
- "narrative": the sequence of what happened, in order, in under 120 words.
- "hypotheses": at most 5 claims about how the steps connect. Each cites event labels (E) or finding labels (F). When a claim says one thing happened before another, put those event labels in "sequence" in the claimed order.
- "gaps": what the evidence does not show (for example, where data was sent), including what would confirm or rule out a legitimate explanation.

JSON shape: {"narrative": "...", "hypotheses": [{"claim": "...", "evidence": ["E1", "F2"], "sequence": ["E1", "E3"], "confidence": 0.7}], "gaps": ["..."]}
