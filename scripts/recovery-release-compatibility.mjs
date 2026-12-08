const sha256 = /^[a-f0-9]{64}$/;
const commit = /^[a-f0-9]{40}$/;

export function validateRecoveryPolicy(policy) {
  if (
    !policy ||
    Object.keys(policy).sort().join(',') !== 'enrollmentPolicyVersion,transition,version' ||
    policy.version !== 1 ||
    !Number.isSafeInteger(policy.enrollmentPolicyVersion) ||
    policy.enrollmentPolicyVersion < 1 ||
    !['preserve', 'review-required'].includes(policy.transition)
  ) {
    throw new Error('Unsupported recovery compatibility declaration.');
  }
}

function verifiedIdentity(release) {
  return (
    typeof release?.applicationId === 'string' &&
    release.applicationId.length > 0 &&
    typeof release.commit === 'string' &&
    commit.test(release.commit) &&
    typeof release.archiveSha256 === 'string' &&
    sha256.test(release.archiveSha256)
  );
}

export function assessRecoveryContinuity({
  verifiedRetained,
  verifiedCandidate,
  protectedAcceptance,
}) {
  const retained = verifiedRetained;
  const candidate = verifiedCandidate;
  const proof = protectedAcceptance;

  if (
    !verifiedIdentity(retained) ||
    !verifiedIdentity(candidate) ||
    retained.applicationId !== candidate.applicationId ||
    retained.archiveSha256 === candidate.archiveSha256
  ) {
    return 'review-required';
  }

  try {
    validateRecoveryPolicy(retained.recoveryCompatibility);
    validateRecoveryPolicy(candidate.recoveryCompatibility);
  } catch {
    return 'review-required';
  }

  if (
    candidate.recoveryCompatibility.transition !== 'preserve' ||
    retained.recoveryCompatibility.enrollmentPolicyVersion !==
      candidate.recoveryCompatibility.enrollmentPolicyVersion
  ) {
    return 'review-required';
  }

  const requiredChecks = [
    'passwordSignIn',
    'mfa',
    'existingConfirmedBatch',
    'supportedRecovery',
    'retainedRollback',
    'protectedAccountStateUnchanged',
  ];
  if (candidate.applicationId === 'analytics.jacobdanderson.net') {
    requiredChecks.push('dashboardAnnotationMetricsRetry');
  }

  if (
    proof?.version !== 1 ||
    proof.applicationId !== candidate.applicationId ||
    proof.retainedArchiveSha256 !== retained.archiveSha256 ||
    proof.candidateArchiveSha256 !== candidate.archiveSha256 ||
    !requiredChecks.every(check => proof.checks?.[check] === true)
  ) {
    return 'proof-required';
  }

  return 'preserve-existing-enrollment';
}
