import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
  spring,
  Sequence,
} from "remotion";

const COLORS = {
  primary: "#3b82f6",
  success: "#10b981",
  warning: "#f59e0b",
  danger: "#ef4444",
  background: "#0f172a",
  card: "#1e293b",
  text: "#f8fafc",
  textMuted: "#94a3b8",
};

const FPS = 30;

// Scene 1: Role-Based Access Control (0-10s) - Frames 0-300
function Scene1() {
  const frame = useCurrentFrame();

  const headerOpacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const roles = [
    {
      name: "Master Admin",
      icon: "👑",
      desc: "Owner",
      permissions: ["Full Access", "Billing", "User Management", "Delete Organization"],
      color: COLORS.danger,
    },
    {
      name: "Admin",
      icon: "🛡️",
      desc: "Full Access",
      permissions: ["Manage Items", "Manage Projects", "Invite Users", "Export Reports"],
      color: COLORS.warning,
    },
    {
      name: "User",
      icon: "👤",
      desc: "Checkout/Scanner",
      permissions: ["Scan Items", "View Inventory", "Checkout/Return", "View Reports"],
      color: COLORS.primary,
    },
    {
      name: "Read Only",
      icon: "👁️",
      desc: "View Only",
      permissions: ["View Inventory", "View Reports", "View Projects", "No Edit"],
      color: COLORS.textMuted,
    },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          padding: 60,
        }}
      >
        {/* Header */}
        <div
          style={{
            textAlign: "center",
            marginBottom: 40,
            opacity: headerOpacity,
          }}
        >
          <div
            style={{
              fontSize: 36,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Team Management
          </div>
          <div
            style={{
              fontSize: 20,
              color: COLORS.textMuted,
              marginTop: 12,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Secure roles for every team member
          </div>
        </div>

        {/* Roles grid */}
        <div
          style={{
            display: "flex",
            gap: 20,
            flex: 1,
          }}
        >
          {roles.map((role, i) => {
            const cardOpacity = interpolate(
              frame,
              [30 + i * 15, 60 + i * 15],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            );
            const cardScale = spring({
              frame: frame - (30 + i * 15),
              fps: FPS,
              config: { damping: 12, stiffness: 100 },
            });

            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  backgroundColor: COLORS.card,
                  borderRadius: 16,
                  padding: 24,
                  borderTop: `4px solid ${role.color}`,
                  opacity: cardOpacity,
                  transform: `scale(${cardScale})`,
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                <div style={{ fontSize: 48, marginBottom: 16, textAlign: "center" }}>
                  {role.icon}
                </div>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: "bold",
                    color: COLORS.text,
                    textAlign: "center",
                    fontFamily: "Inter, sans-serif",
                    marginBottom: 4,
                  }}
                >
                  {role.name}
                </div>
                <div
                  style={{
                    fontSize: 14,
                    color: role.color,
                    textAlign: "center",
                    fontFamily: "Inter, sans-serif",
                    marginBottom: 20,
                  }}
                >
                  {role.desc}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    flex: 1,
                  }}
                >
                  {role.permissions.map((perm, j) => (
                    <div
                      key={j}
                      style={{
                        padding: "8px 12px",
                        backgroundColor: COLORS.background,
                        borderRadius: 6,
                        fontSize: 13,
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      ✓ {perm}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 2: Invitation Flow (10-25s) - Frames 300-750
function Scene2() {
  const frame = useCurrentFrame();

  const dialogOpacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const emailTyped = interpolate(frame, [40, 80], [0, 6], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const emailText = "john@".slice(0, Math.min(Math.floor(emailTyped), 6));
  const showDomain = emailTyped >= 6;

  const roleSelected = interpolate(frame, [90, 110], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const inviteSent = interpolate(frame, [140, 170], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const listOpacity = interpolate(frame, [180, 220], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          padding: 60,
          gap: 40,
        }}
      >
        {/* Left: Invite Dialog */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              fontSize: 32,
              fontWeight: "bold",
              color: COLORS.text,
              marginBottom: 40,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Invite your team in seconds
          </div>

          <div
            style={{
              width: 450,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 32,
              opacity: dialogOpacity,
            }}
          >
            <div
              style={{
                fontSize: 20,
                fontWeight: "bold",
                color: COLORS.text,
                marginBottom: 24,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Invite User
            </div>

            {/* Email field */}
            <div style={{ marginBottom: 20 }}>
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.textMuted,
                  marginBottom: 8,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Email Address
              </div>
              <div
                style={{
                  padding: 14,
                  backgroundColor: COLORS.background,
                  borderRadius: 8,
                  fontSize: 16,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {emailText}
                {showDomain && "example.com"}
                <span
                  style={{
                    display: "inline-block",
                    width: 2,
                    height: 18,
                    backgroundColor: COLORS.primary,
                    marginLeft: 4,
                    animation: frame < 80 ? "blink 1s infinite" : "none",
                  }}
                />
              </div>
            </div>

            {/* Role selection */}
            <div style={{ marginBottom: 24 }}>
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.textMuted,
                  marginBottom: 8,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Role
              </div>
              <div
                style={{
                  padding: 14,
                  backgroundColor: COLORS.background,
                  borderRadius: 8,
                  border: `2px solid ${roleSelected ? COLORS.primary : "transparent"}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  style={{
                    fontSize: 16,
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                    opacity: roleSelected,
                  }}
                >
                  User
                </span>
                <span style={{ color: COLORS.textMuted }}>▼</span>
              </div>
            </div>

            {/* Submit button */}
            <div
              style={{
                padding: "14px 24px",
                backgroundColor: COLORS.primary,
                borderRadius: 8,
                textAlign: "center",
                opacity: 0.5 + roleSelected * 0.5,
              }}
            >
              <span
                style={{
                  fontSize: 16,
                  fontWeight: "bold",
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Send Invitation
              </span>
            </div>
          </div>
        </div>

        {/* Right: Pending invitations */}
        <div
          style={{
            width: 400,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              opacity: listOpacity,
            }}
          >
            <div
              style={{
                fontSize: 18,
                fontWeight: "bold",
                color: COLORS.text,
                marginBottom: 20,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Pending Invitations
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { email: "sarah@example.com", role: "Admin", time: "2 hours ago" },
                { email: "mike@example.com", role: "User", time: "1 day ago" },
                { email: "john@example.com", role: "User", time: "Just now", isNew: true },
              ].map((invitation, i) => {
                const itemOpacity = invitation.isNew
                  ? inviteSent
                  : interpolate(frame, [200 + i * 20, 230 + i * 20], [0, 1]);

                return (
                  <div
                    key={i}
                    style={{
                      padding: 16,
                      backgroundColor: invitation.isNew
                        ? `${COLORS.success}20`
                        : COLORS.background,
                      borderRadius: 10,
                      border: invitation.isNew
                        ? `1px solid ${COLORS.success}`
                        : "none",
                      opacity: itemOpacity,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 4,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 14,
                          fontWeight: "bold",
                          color: COLORS.text,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {invitation.email}
                      </span>
                      <span
                        style={{
                          padding: "4px 10px",
                          backgroundColor: COLORS.primary,
                          borderRadius: 4,
                          fontSize: 12,
                          color: COLORS.text,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {invitation.role}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          color: COLORS.textMuted,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {invitation.isNew ? "Invitation sent ✓" : invitation.time}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          color: COLORS.textMuted,
                          cursor: "pointer",
                        }}
                      >
                        Resend
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 3: Data Isolation & Security (25-40s) - Frames 750-1200
function Scene3() {
  const frame = useCurrentFrame();

  const visualOpacity = interpolate(frame, [0, 40], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const org1Progress = interpolate(frame, [60, 100], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const org2Progress = interpolate(frame, [100, 140], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const usageOpacity = interpolate(frame, [160, 200], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          padding: 60,
        }}
      >
        {/* Header */}
        <div
          style={{
            textAlign: "center",
            marginBottom: 50,
            opacity: visualOpacity,
          }}
        >
          <div
            style={{
              fontSize: 36,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Enterprise-grade security and data isolation
          </div>
        </div>

        {/* Data isolation visualization */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 60,
            marginBottom: 60,
            opacity: visualOpacity,
          }}
        >
          {/* Organization 1 */}
          <div
            style={{
              width: 280,
              backgroundColor: COLORS.card,
              borderRadius: 20,
              padding: 30,
              border: `3px solid ${COLORS.primary}`,
              opacity: org1Progress,
              transform: `translateY(${(1 - org1Progress) * 30}px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 20,
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  backgroundColor: COLORS.primary,
                  borderRadius: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span style={{ fontSize: 24 }}>🏢</span>
              </div>
              <div>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  ACME Corp
                </div>
                <div
                  style={{
                    fontSize: 14,
                    color: COLORS.textMuted,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Organization A
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                { label: "Users", count: 5, max: 10 },
                { label: "Items", count: 234, max: 500 },
              ].map((metric, i) => (
                <div
                  key={i}
                  style={{
                    padding: 12,
                    backgroundColor: COLORS.background,
                    borderRadius: 8,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 13,
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {metric.label}
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        color: COLORS.primary,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {metric.count}/{metric.max}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 6,
                      backgroundColor: "#374151",
                      borderRadius: 3,
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${(metric.count / metric.max) * 100}%`,
                        backgroundColor: COLORS.primary,
                        borderRadius: 3,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Lock icon in middle */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 80,
            }}
          >
            <div
              style={{
                width: 60,
                height: 60,
                backgroundColor: COLORS.success,
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 28,
                opacity: Math.min(org1Progress, org2Progress),
              }}
            >
              🔒
            </div>
          </div>

          {/* Organization 2 */}
          <div
            style={{
              width: 280,
              backgroundColor: COLORS.card,
              borderRadius: 20,
              padding: 30,
              border: `3px solid ${COLORS.warning}`,
              opacity: org2Progress,
              transform: `translateY(${(1 - org2Progress) * 30}px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 20,
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  backgroundColor: COLORS.warning,
                  borderRadius: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span style={{ fontSize: 24 }}>🏭</span>
              </div>
              <div>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  XYZ Industries
                </div>
                <div
                  style={{
                    fontSize: 14,
                    color: COLORS.textMuted,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Organization B
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                { label: "Users", count: 12, max: 25 },
                { label: "Items", count: 456, max: 700 },
              ].map((metric, i) => (
                <div
                  key={i}
                  style={{
                    padding: 12,
                    backgroundColor: COLORS.background,
                    borderRadius: 8,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 13,
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {metric.label}
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        color: COLORS.warning,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {metric.count}/{metric.max}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 6,
                      backgroundColor: "#374151",
                      borderRadius: 3,
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${(metric.count / metric.max) * 100}%`,
                        backgroundColor: COLORS.warning,
                        borderRadius: 3,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Security badges */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 30,
            opacity: usageOpacity,
          }}
        >
          {[
            { icon: "🔐", label: "Data Encryption" },
            { icon: "🛡️", label: "Role-Based Access" },
            { icon: "🔒", label: "Tenant Isolation" },
            { icon: "📋", label: "Audit Logging" },
          ].map((badge, i) => {
            const badgeOpacity = interpolate(
              frame,
              [180 + i * 15, 210 + i * 15],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            );

            return (
              <div
                key={i}
                style={{
                  padding: "16px 28px",
                  backgroundColor: COLORS.card,
                  borderRadius: 12,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  opacity: badgeOpacity,
                }}
              >
                <span style={{ fontSize: 24 }}>{badge.icon}</span>
                <span
                  style={{
                    fontSize: 14,
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {badge.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Main Video 4 Component
export function Video4() {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <Sequence from={0} durationInFrames={300}>
        <Scene1 />
      </Sequence>
      <Sequence from={300} durationInFrames={450}>
        <Scene2 />
      </Sequence>
      <Sequence from={750} durationInFrames={450}>
        <Scene3 />
      </Sequence>
    </AbsoluteFill>
  );
}
