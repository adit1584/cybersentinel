// "How well supported is our reconstruction?" Kept separate from risk on purpose (spec §11.2).
export function confidenceFrom(findings) {
  const verified = findings.filter((f) => f.status === 'verified').length;
  const rejected = findings.filter((f) => f.status === 'rejected');
  return {
    value: findings.length ? Math.round((100 * verified) / findings.length) : 0,
    breakdown: {
      total: findings.length,
      verified,
      rejected: rejected.length,
      reasons: rejected.map((f) => ({ id: f.id, reason: f.rejectReason })),
    },
  };
}
