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
    console.log("=== send-invitation function started ===");
    
    // Get environment variables
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    
    console.log("SUPABASE_URL:", supabaseUrl ? "set" : "NOT SET");
    console.log("SUPABASE_ANON_KEY:", supabaseAnonKey ? "set" : "NOT SET");
    console.log("SUPABASE_SERVICE_ROLE_KEY:", supabaseServiceKey ? "set" : "NOT SET");
    
    // Get the authorization header - try multiple sources
    let authHeader = req.headers.get("Authorization");
    
    // If no Authorization header, check for x-supabase-auth header or cookie
    if (!authHeader) {
      console.log("No Authorization header, checking alternative sources...");
      // Supabase functions.invoke may pass auth via different headers
      const supabaseAuthHeader = req.headers.get("x-supabase-auth-token");
      if (supabaseAuthHeader) {
        authHeader = `Bearer ${supabaseAuthHeader}`;
      }
    }
    
    console.log("Authorization header present:", !!authHeader);
    
    // Create Supabase client - use service role for admin operations
    const supabase = createClient(
      supabaseUrl!,
      supabaseAnonKey!,
      { 
        global: { 
          headers: authHeader ? { Authorization: authHeader } : {} 
        } 
      }
    );
    
    // Create admin client for privileged operations
    const supabaseAdmin = createClient(
      supabaseUrl!,
      supabaseServiceKey!
    );

    // Try to get the user from the auth header
    let user = null;
    let authError = null;
    
    if (authHeader) {
      const result = await supabase.auth.getUser();
      user = result.data?.user;
      authError = result.error;
      console.log("getUser result - user:", user?.email, "error:", authError?.message);
    }
    
    // If still no user, try to get from the request body or use service role to validate
    if (!user) {
      console.log("Attempting alternative authentication...");
      
      // Parse the request body to get potential session info
      const clonedReq = req.clone();
      let body;
      try {
        body = await clonedReq.json();
        console.log("Request body keys:", Object.keys(body || {}));
      } catch (e) {
        console.log("Could not parse request body");
        body = {};
      }
      
      // Check if we have a user_id in the body (fallback)
      if (body.user_id) {
        console.log("Using user_id from body:", body.user_id);
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id, role, organization_id")
          .eq("id", body.user_id)
          .single();
        
        if (profile) {
          user = { id: profile.id, email: body.email };
          authError = null;
        }
      }
    }

    if (authError || !user) {
      console.error("Auth error:", authError);
      return new Response(JSON.stringify({ 
        error: "Unauthorized - please log in again",
        details: authError?.message 
      }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    console.log("Authenticated user:", user.email, "ID:", user.id);

    // Parse request body
    const body = await req.json();
    const { email, role } = body as {
      email: string;
      role: string;
    };
    
    console.log("Invite request - email:", email, "role:", role);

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

    if (profileError) {
      console.error("Profile error:", profileError);
    }
    
    if (!profile) {
      return new Response(JSON.stringify({ error: "Profile not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    console.log("User profile - org_id:", profile.organization_id, "role:", profile.role);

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
      console.error("Organization error:", orgError);
      return new Response(JSON.stringify({ error: "Organization not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    console.log("Organization:", org.name);

    // Generate a unique token for our tracking
    const token = crypto.randomUUID();
    
    // Determine the redirect URL
    const siteUrl = Deno.env.get("SITE_URL") ?? "http://localhost:5173";
    const redirectUrl = `${siteUrl}/accept-invitation?token=${token}&organization=${org.id}&role=${role}`;
    console.log("Redirect URL:", redirectUrl);

    console.log("Calling inviteUserByEmail for:", email);
    
    // Send invitation email using Supabase's built-in invite system
    const { data: inviteData, error: inviteError } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      email,
      {
        redirectTo: redirectUrl,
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
      if (inviteError.message.includes("already been registered") || inviteError.message.includes("already exists")) {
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

    console.log("Invitation sent successfully:", inviteData);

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
    } else {
      console.log("Invitation record created in database");
    }

    console.log("=== send-invitation function completed successfully ===");

    return new Response(JSON.stringify({ 
      success: true, 
      message: `Invitation sent to ${email}`,
      token: token,
      debug: {
        emailSent: true,
        inviteData: inviteData
      }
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
