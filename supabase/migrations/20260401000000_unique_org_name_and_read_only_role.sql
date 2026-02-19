-- Migration: Add unique constraint on organization name and read_only role
-- Part 1: Add unique constraint on organizations.name

-- Add unique constraint to organizations table
ALTER TABLE public.organizations 
ADD CONSTRAINT unique_organization_name UNIQUE (name);

-- Part 2: Add read_only role to user_role enum
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'read_only';

-- Part 3: Create organization_invitations table
CREATE TABLE public.organization_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'read_only',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add indexes for better performance
CREATE INDEX idx_organization_invitations_org_id ON public.organization_invitations(organization_id);
CREATE INDEX idx_organization_invitations_token ON public.organization_invitations(token);
CREATE INDEX idx_organization_invitations_email ON public.organization_invitations(email);
CREATE INDEX idx_organization_invitations_status ON public.organization_invitations(status);

-- Enable RLS
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;

-- RLS Policies for organization_invitations
-- Organization members can view invitations for their org
CREATE POLICY "Organization members can view invitations"
  ON public.organization_invitations FOR SELECT
  USING (
    organization_id IN (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid()
    )
  );

-- Only master_admin can insert invitations for their org
CREATE POLICY "Master admins can create invitations"
  ON public.organization_invitations FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
        AND organization_id = organization_id 
        AND role = 'master_admin'
    )
  );

-- Only master_admin can delete invitations for their org
CREATE POLICY "Master admins can delete invitations"
  ON public.organization_invitations FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
        AND organization_id = organization_id 
        AND role = 'master_admin'
    )
  );

-- Part 4: Function to check if organization name exists
CREATE OR REPLACE FUNCTION public.check_organization_name_exists(p_org_name TEXT)
RETURNS TABLE(org_exists BOOLEAN) AS $$
BEGIN
  RETURN QUERY
  SELECT EXISTS(
    SELECT 1 FROM public.organizations 
    WHERE LOWER(name) = LOWER(p_org_name)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.check_organization_name_exists TO authenticated;

-- Part 9: Update can_write() function to also check user role
-- Users with 'read_only' role cannot write even if they have an active subscription
CREATE OR REPLACE FUNCTION public.can_write()
RETURNS BOOLEAN AS $$
DECLARE
  user_role TEXT;
BEGIN
  -- Check if user has a write-capable role
  SELECT p.role::TEXT INTO user_role
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;

  -- If no profile or read_only role, deny write access
  IF user_role IS NULL OR user_role = 'read_only' THEN
    RETURN FALSE;
  END IF;

  -- Check subscription status
  RETURN get_effective_plan() NOT IN ('expired', 'pending');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION public.can_write() TO authenticated;

-- Part 5: Function to invite a user
CREATE OR REPLACE FUNCTION public.invite_user(
  p_email TEXT,
  p_organization_id UUID,
  p_role TEXT DEFAULT 'read_only'
)
RETURNS TABLE(invitation_id UUID, token TEXT) AS $$
DECLARE
  v_invitation_id UUID;
  v_token TEXT;
  v_invited_by UUID;
  v_org_name TEXT;
BEGIN
  -- Get the current user
  SELECT id INTO v_invited_by FROM public.profiles WHERE id = auth.uid();
  
  -- Get organization name
  SELECT name INTO v_org_name FROM public.organizations WHERE id = p_organization_id;
  
  -- Generate token
  v_token := encode(gen_random_bytes(32), 'hex');
  
  -- Create invitation
  INSERT INTO public.organization_invitations (
    organization_id,
    invited_by,
    email,
    token,
    role,
    expires_at
  ) VALUES (
    p_organization_id,
    v_invited_by,
    p_email,
    v_token,
    p_role,
    NOW() + INTERVAL '7 days'
  )
  RETURNING id INTO v_invitation_id;

  RETURN QUERY SELECT v_invitation_id, v_token;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.invite_user TO authenticated;

-- Part 6: Function to accept invitation
CREATE OR REPLACE FUNCTION public.accept_invitation(
  p_token TEXT,
  p_email TEXT,
  p_full_name TEXT,
  p_password TEXT
)
RETURNS JSONB AS $$
DECLARE
  v_invitation RECORD;
  v_org_id UUID;
  v_user_id UUID;
  v_role TEXT;
BEGIN
  -- Find valid invitation
  SELECT * INTO v_invitation
  FROM public.organization_invitations
  WHERE token = p_token
    AND status = 'pending'
    AND expires_at > NOW();

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Invalid or expired invitation'
    );
  END IF;

  -- Verify email matches
  IF v_invitation.email != p_email THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Email does not match invitation'
    );
  END IF;

  -- Get organization and role
  v_org_id := v_invitation.organization_id;
  v_role := v_invitation.role;

  -- Create the user in auth.users
  INSERT INTO auth.users (
    email,
    encrypted_password,
    email_confirmed_at,
    raw_user_meta_data
  ) VALUES (
    p_email,
    crypt(p_password, gen_salt('bf')),
    NOW(),
    jsonb_build_object(
      'full_name', p_full_name,
      'organization_name', (SELECT name FROM public.organizations WHERE id = v_org_id),
      'invitation_token', p_token
    )
  )
  RETURNING id INTO v_user_id;

  -- Create profile linked to the organization
  INSERT INTO public.profiles (
    id,
    organization_id,
    role,
    full_name
  ) VALUES (
    v_user_id,
    v_org_id,
    v_role::public.user_role,
    p_full_name
  );

  -- Update invitation status
  UPDATE public.organization_invitations
  SET status = 'accepted', updated_at = NOW()
  WHERE id = v_invitation.id;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_user_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.accept_invitation TO authenticated;

-- Part 7: Function to get organization invitations
CREATE OR REPLACE FUNCTION public.get_organization_invitations()
RETURNS TABLE(
  id UUID,
  email TEXT,
  role TEXT,
  status TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  invited_by_name TEXT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    oi.id,
    oi.email,
    oi.role,
    oi.status,
    oi.expires_at,
    oi.created_at,
    p.full_name as invited_by_name
  FROM public.organization_invitations oi
  JOIN public.profiles p ON p.id = oi.invited_by
  WHERE oi.organization_id = (
    SELECT organization_id FROM public.profiles WHERE id = auth.uid()
  )
  ORDER BY oi.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_organization_invitations TO authenticated;

-- Part 8: Function to delete/cancel invitation
CREATE OR REPLACE FUNCTION public.delete_invitation(p_invitation_id UUID)
RETURNS VOID AS $$
BEGIN
  DELETE FROM public.organization_invitations
  WHERE id = p_invitation_id
    AND organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.delete_invitation TO authenticated;
