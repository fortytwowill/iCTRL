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

// Scene 1: 14-Day Free Trial (0-10s) - Frames 0-300
function Scene1() {
  const frame = useCurrentFrame();

  const badgeScale = spring({
    frame: frame - 30,
    fps: FPS,
    config: { damping: 10, stiffness: 100 },
  });

  const shinePosition = interpolate(frame, [60, 120], [-200, 500], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const textOpacity = interpolate(frame, [100, 140], [0, 1], {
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
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* 14 Days Free Badge */}
        <div
          style={{
            width: 300,
            height: 300,
            backgroundColor: COLORS.card,
            borderRadius: 24,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            transform: `scale(${badgeScale})`,
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Shine effect */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: shinePosition,
              width: 100,
              height: "100%",
              background:
                "linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)",
              transform: "skewX(-20deg)",
            }}
          />

          <div
            style={{
              fontSize: 120,
              fontWeight: "bold",
              color: COLORS.success,
              fontFamily: "Inter, sans-serif",
            }}
          >
            14
          </div>
          <div
            style={{
              fontSize: 32,
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
              marginTop: -20,
            }}
          >
            Days Free
          </div>
          <div
            style={{
              fontSize: 18,
              color: COLORS.textMuted,
              marginTop: 16,
              fontFamily: "Inter, sans-serif",
            }}
          >
            No credit card required
          </div>
        </div>

        {/* Tagline */}
        <div
          style={{
            marginTop: 50,
            opacity: textOpacity,
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: 28,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Full access to all features
          </div>
          <div
            style={{
              fontSize: 18,
              color: COLORS.textMuted,
              marginTop: 12,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Cancel anytime during your trial
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 2: Plan Comparison (10-25s) - Frames 300-750
function Scene2() {
  const frame = useCurrentFrame();

  const plans = [
    {
      name: "Starter",
      price: "$59.99",
      users: "5",
      items: "200",
      popular: false,
      color: COLORS.textMuted,
    },
    {
      name: "Business",
      price: "$99.99",
      users: "25",
      items: "700",
      popular: true,
      color: COLORS.primary,
    },
    {
      name: "Enterprise",
      price: "$149.99",
      users: "Unlimited",
      items: "Unlimited",
      popular: false,
      color: COLORS.success,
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
            marginBottom: 50,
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
            Simple, transparent pricing
          </div>
          <div
            style={{
              fontSize: 20,
              color: COLORS.textMuted,
              marginTop: 12,
              fontFamily: "Inter, sans-serif",
            }}
          >
            All plans include Unlimited Transactions
          </div>
        </div>

        {/* Plans */}
        <div
          style={{
            display: "flex",
            gap: 24,
            justifyContent: "center",
            flex: 1,
          }}
        >
          {plans.map((plan, i) => {
            const cardDelay = i * 20;
            const cardOpacity = interpolate(
              frame,
              [cardDelay, cardDelay + 40],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            );
            const cardY = interpolate(
              frame,
              [cardDelay, cardDelay + 40],
              [50, 0],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            );

            return (
              <div
                key={i}
                style={{
                  width: 320,
                  backgroundColor: COLORS.card,
                  borderRadius: 20,
                  padding: 32,
                  border: `2px solid ${plan.popular ? plan.color : "transparent"}`,
                  transform: `translateY(${cardY}px)`,
                  opacity: cardOpacity,
                  position: "relative",
                }}
              >
                {/* Popular badge */}
                {plan.popular && (
                  <div
                    style={{
                      position: "absolute",
                      top: -12,
                      left: "50%",
                      transform: "translateX(-50%)",
                      padding: "6px 16px",
                      backgroundColor: plan.color,
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: "bold",
                      color: COLORS.text,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    Most Popular
                  </div>
                )}

                <div
                  style={{
                    fontSize: 24,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                    marginBottom: 8,
                  }}
                >
                  {plan.name}
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    marginBottom: 24,
                  }}
                >
                  <span
                    style={{
                      fontSize: 48,
                      fontWeight: "bold",
                      color: plan.popular ? plan.color : COLORS.text,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    {plan.price}
                  </span>
                  <span
                    style={{
                      fontSize: 16,
                      color: COLORS.textMuted,
                      marginLeft: 4,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    /mo
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  {[
                    { icon: "👥", label: `${plan.users} users` },
                    { icon: "📦", label: `${plan.items} items` },
                    { icon: "∞", label: "Unlimited transactions" },
                    { icon: "📊", label: "Export reports" },
                    { icon: "🔒", label: "Data encryption" },
                  ].map((feature, j) => (
                    <div
                      key={j}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <span style={{ fontSize: 16 }}>{feature.icon}</span>
                      <span
                        style={{
                          fontSize: 14,
                          color: COLORS.text,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {feature.label}
                      </span>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    marginTop: 30,
                    padding: "14px 24px",
                    backgroundColor: plan.popular ? plan.color : "transparent",
                    borderRadius: 8,
                    border: `2px solid ${plan.popular ? plan.color : COLORS.textMuted}`,
                    textAlign: "center",
                  }}
                >
                  <span
                    style={{
                      fontSize: 16,
                      fontWeight: "bold",
                      color: plan.popular ? COLORS.text : COLORS.text,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    Get Started
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 3: Easy Management (25-35s) - Frames 750-1050
function Scene3() {
  const frame = useCurrentFrame();

  const cardOpacity = interpolate(frame, [0, 40], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const barProgress = interpolate(frame, [60, 120], [0, 0.6], {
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
            Plans that grow with your business
          </div>
        </div>

        {/* Billing page mockup */}
        <div
          style={{
            maxWidth: 800,
            margin: "0 auto",
            width: "100%",
          }}
        >
          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 20,
              padding: 40,
              opacity: cardOpacity,
            }}
          >
            {/* Current plan */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: 24,
                backgroundColor: COLORS.background,
                borderRadius: 12,
                marginBottom: 30,
                border: `2px solid ${COLORS.primary}`,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 14,
                    color: COLORS.textMuted,
                    marginBottom: 4,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Current Plan
                </div>
                <div
                  style={{
                    fontSize: 24,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Business
                </div>
                <div
                  style={{
                    fontSize: 14,
                    color: COLORS.primary,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  $99.99/month
                </div>
              </div>
              <div
                style={{
                  padding: "10px 20px",
                  backgroundColor: `${COLORS.success}20`,
                  borderRadius: 20,
                }}
              >
                <span
                  style={{
                  fontSize: 14,
                    color: COLORS.success,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  ✓ Active
                </span>
              </div>
            </div>

            {/* Usage indicators */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 24,
              }}
            >
              {[
                { label: "Users", used: 18, total: 25, color: COLORS.primary },
                { label: "Items", used: 456, total: 700, color: COLORS.warning },
              ].map((metric, i) => (
                <div key={i}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 8,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 14,
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {metric.label}
                    </span>
                    <span
                      style={{
                        fontSize: 14,
                        color: metric.color,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {metric.used} / {metric.total}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 8,
                      backgroundColor: COLORS.background,
                      borderRadius: 4,
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${(metric.used / metric.total) * 100 * barProgress}%`,
                        backgroundColor: metric.color,
                        borderRadius: 4,
                        transition: "width 0.5s",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Upgrade CTA */}
            <div
              style={{
                marginTop: 40,
                textAlign: "center",
              }}
            >
              <div
                style={{
                  display: "inline-block",
                  padding: "16px 40px",
                  backgroundColor: COLORS.primary,
                  borderRadius: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 18,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Upgrade Plan
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* CTA */}
        <div
          style={{
            textAlign: "center",
            marginTop: 40,
          }}
        >
          <div
            style={{
              fontSize: 24,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Start Your Free Trial
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Main Video 5 Component
export function Video5() {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <Sequence from={0} durationInFrames={300}>
        <Scene1 />
      </Sequence>
      <Sequence from={300} durationInFrames={450}>
        <Scene2 />
      </Sequence>
      <Sequence from={750} durationInFrames={300}>
        <Scene3 />
      </Sequence>
    </AbsoluteFill>
  );
}
