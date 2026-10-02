"""Focused mock reproduction of the latest handle_new_user trigger.

This mirrors the control flow in
supabase/migrations/20260629000000_enforce_single_master_admin_per_org.sql:
invited_org_id is accepted when it names an existing organization and the
role is taken from caller-controlled raw_user_meta_data.
"""

from dataclasses import dataclass, field
from typing import Any
from uuid import UUID, uuid4


@dataclass
class Organization:
    id: UUID
    name: str
    owner_user_id: UUID


@dataclass
class Profile:
    id: UUID
    organization_id: UUID
    role: str
    full_name: str | None


@dataclass
class MockDatabase:
    organizations: dict[UUID, Organization] = field(default_factory=dict)
    profiles: dict[UUID, Profile] = field(default_factory=dict)
    invitations: list[dict[str, Any]] = field(default_factory=list)


def handle_new_user(db: MockDatabase, new_user: dict[str, Any]) -> None:
    """Mock the current SECURITY DEFINER trigger's relevant behavior."""
    metadata = new_user.get("raw_user_meta_data") or {}
    full_name = str(metadata.get("full_name") or "").strip() or None

    invited_org_id = None
    raw_org_id = str(metadata.get("invited_org_id") or "").strip()
    if raw_org_id:
        try:
            invited_org_id = UUID(raw_org_id)
        except ValueError:
            invited_org_id = None

    invited_role = str(metadata.get("invited_role") or "read_only").strip().lower()
    if invited_role not in {"admin", "user", "read_only"}:
        invited_role = "read_only"

    # This is the vulnerable branch: no invitation/token/email/status check.
    if invited_org_id is not None and invited_org_id in db.organizations:
        db.profiles[new_user["id"]] = Profile(
            id=new_user["id"],
            organization_id=invited_org_id,
            role=invited_role,
            full_name=full_name,
        )
        return

    # Normal signup branch (included as a control).
    organization_id = uuid4()
    db.organizations[organization_id] = Organization(
        id=organization_id,
        name=str(metadata.get("organization_name") or full_name or new_user["email"].split("@")[0]),
        owner_user_id=new_user["id"],
    )
    db.profiles[new_user["id"]] = Profile(
        id=new_user["id"],
        organization_id=organization_id,
        role="master_admin",
        full_name=full_name,
    )


def main() -> None:
    db = MockDatabase()
    target_owner_id = uuid4()
    target_org_id = uuid4()
    db.organizations[target_org_id] = Organization(
        id=target_org_id,
        name="Victim Org",
        owner_user_id=target_owner_id,
    )
    db.profiles[target_owner_id] = Profile(
        id=target_owner_id,
        organization_id=target_org_id,
        role="master_admin",
        full_name="Victim Owner",
    )

    attacker_id = uuid4()
    handle_new_user(
        db,
        {
            "id": attacker_id,
            "email": "attacker@example.invalid",
            "raw_user_meta_data": {
                "full_name": "Unauthorised Admin",
                "invited_org_id": str(target_org_id),
                "invited_role": "admin",
            },
        },
    )

    created = db.profiles[attacker_id]
    assert created.organization_id == target_org_id
    assert created.role == "admin"
    assert not db.invitations, "The attacker supplied no invitation and none was required"
    print("PASS: arbitrary signup metadata attached attacker to existing organization")
    print(f"attacker_profile.organization_id={created.organization_id}")
    print(f"attacker_profile.role={created.role}")
    print(f"invitation_rows={len(db.invitations)}")


if __name__ == "__main__":
    main()