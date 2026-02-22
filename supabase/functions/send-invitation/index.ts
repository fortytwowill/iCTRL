// Supabase Edge Function: send-invitation
// Sends an invitation email to a new user using Supabase's built-in invite system
// Called from the frontend UserManagement component

import { createClient } from "npm:@supabase/supabase-js@2.93.3";

// CORS headers
const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Authenticate the user via Supabase JWT
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create Supabase client with user's JWT
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    // Verify the user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Parse request body
    const { email, role } = await req.json() as {
      email: string;
      role: string;
    };

    if (!email) {
      return new Response(JSON.stringify({ error: "Email is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get the user's profile and verify they are a master_admin
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("organization_id, role")
      .eq("id", user.id)
      .single();

    if (profileError || !profile) {
      return new Response(JSON.stringify({ error: "Profile not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (profile.role !== "master_admin") {
      return new Response(JSON.stringify({ error: "Only master admins can send invitations" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get organization info
    const { data: org, error: orgError } = await supabase
      .from("organizations")
      .select("id, name")
      .eq("id", profile.organization_id)
      .single();

    if (orgError || !org) {
      return new Response(JSON.stringify({ error: "Organization not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check if user already exists
    const { data: existingUser } = await supabase
      .from("profiles")
      .select("id")
      .eq("organization_id", profile.organization_id)
      .maybeSingle();

    // Use service role key to send invitation via admin API
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Generate a unique token for our tracking
    const token = crypto.randomUUID();

    // Send invitation email using Supabase's built-in invite system
    const { data: inviteData, error: inviteError } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      email,
      {
        redirectTo: `${Deno.env.get("SITE_URL") ?? "http://localhost:5173"}/accept-invitation?token=${token}&organization=${org.id}&role=${role}`,
        data: {
          organization_id: profile.organization_id,
          organization_name: org.name,
          invited_role: role,
          invitation_token: token,
        }
      }
    );

    if (inviteError) {
      console.error("Error sending invitation:", inviteError);
      
      // Handle specific errors
      if (inviteError.message.includes("already been registered")) {
        return new Response(JSON.stringify({ 
          error: "A user with this email already exists. Please use a different email address." 
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      
      return new Response(JSON.stringify({ error: inviteError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create a record in organization_invitations for tracking
    const { error: insertError } = await supabaseAdmin
      .from("organization_invitations")
      .insert({
        organization_id: profile.organization_id,
        invited_by: user.id,
        email: email,
        token: token,
        role: role,
        status: "pending",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days
      });

    if (insertError) {
      console.error("Error creating invitation record:", insertError);
      // Don't fail the request since the email was sent successfully
    }

    return new Response(JSON.stringify({ 
      success: true, 
      message: `Invitation sent to ${email}`,
      token: token 
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("send-invitation error:", error);
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});