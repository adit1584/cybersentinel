// A stand-in model for tests. It answers from the prompt it is given and deliberately misbehaves,
// so the guard rails around a real model can be checked. It says nothing about real model quality.

/** Label of the first evidence line whose text matches. */
const labelOf = (prompt, pattern) =>
  prompt
    .split('\n')
    .find((l) => /^E\d+ \|/.test(l) && pattern.test(l))
    ?.split(' ')[0];

export const WRONG_IP_CLAIM = 'The attacker at 10.9.9.9 guessed the password';
export const FAKE_ID_CLAIM = 'A hidden implant was installed';
export const UNSUPPORTED_CLAIM = 'UNSUPPORTED: customer data was sold';

export function scriptedAnswers(prompt) {
  const failed = labelOf(prompt, /login_failed/);
  const success = labelOf(prompt, /login_success/);
  const transfer = labelOf(prompt, /data_transfer/);
  return {
    master: () => ({ questions: ['How did the attacker get in?'] }),
    logAnalysis: () => ({
      findings: [
        { claim: 'alice had repeated failed logins from 203.0.113.45', evidence: [failed] },
        { claim: 'alice then logged in successfully from 203.0.113.45', evidence: [success] },
        { claim: FAKE_ID_CLAIM, evidence: ['E999', 'event:00000000-0000-0000-0000-000000000000'] },
        { claim: WRONG_IP_CLAIM, evidence: [failed] },
        { claim: UNSUPPORTED_CLAIM, evidence: [transfer] },
      ],
    }),
    threatIntel: () => ({
      findings: [{ claim: 'Guidance says to block the source address', evidence: ['C1', failed] }],
    }),
    correlation: () => {
      const revising = prompt.includes('were rejected');
      return {
        narrative: 'Password guessing, then access, then data leaving.',
        hypotheses: [
          {
            claim: 'The failed logins led to the successful login',
            evidence: [failed, success],
            // Backwards on the first try, which must be rejected and trigger one revision.
            sequence: revising ? [failed, success] : [success, failed],
          },
        ],
        gaps: ['No destination for the transferred data'],
      };
    },
    verification: () => ({
      verdicts: [...prompt.matchAll(/^Claim (\w+): (.*)$/gm)].map(([, id, claim]) => ({
        id,
        verdict: claim.startsWith('UNSUPPORTED') ? 'no' : 'yes',
        reason: 'scripted',
      })),
    }),
    riskAssessment: () => ({
      justification: 'Severe chain of events.',
      uncertainty: ['Intent unknown'],
      score: 1,
      band: 'Low',
    }),
    responsePlanning: () => ({
      actions: [
        { type: 'disable_account', target: 'alice', rationale: 'r', findings: ['F1'], priority: 1 },
        { type: 'block_ip', target: '203.0.113.45', rationale: 'r', findings: ['F2'] },
        { type: 'block_ip', target: '8.8.8.8', rationale: 'r', findings: ['F1'] },
        { type: 'wipe_disk', target: 'alice', rationale: 'r', findings: ['F1'] },
        // F3 is the invented claim: rejected, so it cannot justify anything.
        { type: 'notify', target: 'soc', rationale: 'r', findings: ['F3'] },
      ],
    }),
  };
}

/** @param override per-agent replacement answers; throw inside one to simulate a failure. */
export function scriptedLlm(override = {}) {
  const calls = [];
  return {
    calls,
    configured: true,
    model: 'scripted-test-model',
    async json({ label, system, user, schema }) {
      calls.push({ label, system, user });
      const answer = override[label] ?? scriptedAnswers(user)[label];
      return { data: schema.parse(answer(user)), tokensIn: 100, tokensOut: 20 };
    },
  };
}
