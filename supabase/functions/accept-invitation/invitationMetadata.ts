const INVITATION_METADATA_KEYS = [
  "invitation_token",
  "invited_org_id",
  "invited_org_name",
  "invited_role",
  "invited_by_user_id",
  "invited_by_name",
  "organization_id",
  "organization_name",
] as const;

function asMetadataObject(
  metadata: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!metadata || Array.isArray(metadata)) {
    return {};
  }

  return { ...metadata };
}

export function hasInvitationMetadata(
  metadata: Record<string, unknown> | null | undefined
) {
  const normalizedMetadata = asMetadataObject(metadata);
  return INVITATION_METADATA_KEYS.some((key) => key in normalizedMetadata);
}

export function buildConsumedInvitationMetadata(
  metadata: Record<string, unknown> | null | undefined,
  fullName?: string | null
) {
  const nextMetadata = asMetadataObject(metadata);

  if (typeof fullName === "string" && fullName.trim()) {
    nextMetadata.full_name = fullName.trim();
  }

  for (const key of INVITATION_METADATA_KEYS) {
    nextMetadata[key] = null;
  }

  return nextMetadata;
}

export { INVITATION_METADATA_KEYS };
