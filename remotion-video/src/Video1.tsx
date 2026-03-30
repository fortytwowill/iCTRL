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

// Scene 1: Problem Statement (0-5s) - Frames 0-150
function Scene1() {
  const frame = useCurrentFrame();

  const leftOpacity = interpolate(frame, [0, 15], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const rightOpacity = interpolate(frame, [10, 25], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const textOpacity = interpolate(frame, [30, 60], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Shake effect for spreadsheet
  const shake = interpolate(
    frame,
    [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75],
    [0, -2, 2, -2, 2, -2, 2, -2, 2, -2, 2, 0],
    { extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.background,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 40,
        padding: 80,
      }}
    >
      {/* Left: Frustrated warehouse manager with spreadsheet */}
      <div
        style={{
          width: 400,
          height: 300,
          backgroundColor: COLORS.card,
          borderRadius: 16,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          opacity: leftOpacity,
          transform: `translateX(${shake}px)`,
          border: `2px solid ${COLORS.danger}`,
        }}
      >
        <div
          style={{
            fontSize: 64,
            marginBottom: 20,
          }}
        >
          😤
        </div>
        <div
          style={{
            fontSize: 24,
            color: COLORS.text,
            fontWeight: "bold",
          }}
        >
          Warehouse Manager
        </div>
        <div
          style={{
            width: 200,
            height: 60,
            backgroundColor: "#374151",
            borderRadius: 4,
            marginTop: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <div style={{ width: 180, height: 8, backgroundColor: "#4b5563" }} />
          <div style={{ width: 180, height: 8, backgroundColor: "#4b5563" }} />
          <div style={{ width: 180, height: 8, backgroundColor: "#4b5563" }} />
        </div>
        <div
          style={{
            fontSize: 14,
            color: COLORS.danger,
            marginTop: 8,
          }}
        >
          Spreadsheet chaos
        </div>
      </div>

      {/* Right: Messy paper logs */}
      <div
        style={{
          width: 400,
          height: 300,
          backgroundColor: COLORS.card,
          borderRadius: 16,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          opacity: rightOpacity,
        }}
      >
        <div
          style={{
            fontSize: 64,
            marginBottom: 20,
          }}
        >
          📋📝
        </div>
        <div
          style={{
            fontSize: 24,
            color: COLORS.text,
            fontWeight: "bold",
          }}
        >
          Paper Logs
        </div>
        <div
          style={{
            fontSize: 16,
            color: COLORS.textMuted,
            marginTop: 8,
          }}
        >
          Messy, incomplete records
        </div>
      </div>

      {/* Text overlay */}
      <div
        style={{
          position: "absolute",
          bottom: 120,
          opacity: textOpacity,
        }}
      >
        <div
          style={{
            fontSize: 42,
            color: COLORS.text,
            fontWeight: "bold",
            textAlign: "center",
            fontFamily: "Inter, sans-serif",
          }}
        >
          Still tracking inventory with spreadsheets?
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 2: Solution Introduction (5-10s) - Frames 150-300
function Scene2() {
  const frame = useCurrentFrame();

  const dashboardOpacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const logoScale = spring({
    frame: frame - 30,
    fps: FPS,
    config: { damping: 12, stiffness: 100 },
  });

  const textOpacity = interpolate(frame, [45, 75], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const statsCards = [
    { label: "Total Items", value: "1,247", icon: "📦", color: COLORS.primary },
    { label: "Low Stock", value: "23", icon: "⚠️", color: COLORS.warning },
    { label: "Out of Stock", value: "5", icon: "❌", color: COLORS.danger },
    { label: "Total Value", value: "$89,420", icon: "💰", color: COLORS.success },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 60,
        }}
      >
        {/* Dashboard with Stats Cards */}
        <div
          style={{
            width: 900,
            height: 500,
            backgroundColor: COLORS.card,
            borderRadius: 24,
            padding: 40,
            opacity: dashboardOpacity,
            border: `1px solid ${COLORS.primary}40`,
          }}
        >
          {/* Stats Cards Row */}
          <div
            style={{
              display: "flex",
              gap: 20,
              marginBottom: 40,
            }}
          >
            {statsCards.map((card, i) => {
              const cardDelay = i * 5;
              const cardOpacity = interpolate(
                frame,
                [20 + cardDelay, 35 + cardDelay],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
              );
              return (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    backgroundColor: COLORS.background,
                    borderRadius: 12,
                    padding: 20,
                    opacity: cardOpacity,
                    borderLeft: `4px solid ${card.color}`,
                  }}
                >
                  <div
                    style={{
                      fontSize: 32,
                      marginBottom: 8,
                    }}
                  >
                    {card.icon}
                  </div>
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: "bold",
                      color: COLORS.text,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    {card.value}
                  </div>
                  <div
                    style={{
                      fontSize: 14,
                      color: COLORS.textMuted,
                      marginTop: 4,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    {card.label}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dashboard preview area */}
          <div
            style={{
              backgroundColor: COLORS.background,
              borderRadius: 12,
              padding: 20,
              height: 200,
            }}
          >
            <div
              style={{
                display: "flex",
                gap: 8,
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  width: 80,
                  height: 32,
                  backgroundColor: COLORS.primary,
                  borderRadius: 6,
                }}
              />
              <div
                style={{
                  width: 80,
                  height: 32,
                  backgroundColor: "#374151",
                  borderRadius: 6,
                }}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  style={{
                    height: 32,
                    backgroundColor: "#374151",
                    borderRadius: 4,
                    opacity: 0.5 + i * 0.1,
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Product name */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            marginTop: 32,
            opacity: textOpacity,
          }}
        >
          {/* Logo */}
          <div
            style={{
              width: 48,
              height: 48,
              backgroundColor: COLORS.primary,
              borderRadius: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${logoScale})`,
            }}
          >
            <span style={{ fontSize: 28, color: COLORS.text }}>📦</span>
          </div>
          <div
            style={{
              fontSize: 36,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            InventoryCTRL
          </div>
        </div>

        {/* Tagline */}
        <div
          style={{
            fontSize: 22,
            color: COLORS.textMuted,
            marginTop: 12,
            opacity: textOpacity,
            fontFamily: "Inter, sans-serif",
          }}
        >
          Project-Based Inventory Management
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 3: Key Features Carousel (10-20s) - Frames 300-600
function Scene3() {
  const frame = useCurrentFrame();

  // Each feature shows for 2 seconds (60 frames)
  const segmentDuration = 60;
  const segments = [
    { name: "scanner", duration: 60 },
    { name: "dashboard", duration: 60 },
    { name: "abc", duration: 60 },
    { name: "excel", duration: 120 },
  ];

  // Calculate which segment we're in
  let cumulativeFrames = 0;
  let currentSegment = 0;
  let segmentFrame = 0;

  for (let i = 0; i < segments.length; i++) {
    if (frame < cumulativeFrames + segments[i].duration) {
      currentSegment = i;
      segmentFrame = frame - cumulativeFrames;
      break;
    }
    cumulativeFrames += segments[i].duration;
  }

  const segmentName = segments[currentSegment]?.name || "scanner";

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 60,
        }}
      >
        <div
          style={{
            fontSize: 18,
            color: COLORS.textMuted,
            marginBottom: 30,
            fontFamily: "Inter, sans-serif",
            textTransform: "uppercase",
            letterSpacing: 2,
          }}
        >
          Key Features
        </div>

        {/* Feature display area */}
        <div
          style={{
            width: 800,
            height: 450,
            backgroundColor: COLORS.card,
            borderRadius: 24,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 40,
          }}
        >
          {segmentName === "scanner" && (
            <ScannerFeature frame={segmentFrame} />
          )}
          {segmentName === "dashboard" && (
            <DashboardFeature frame={segmentFrame} />
          )}
          {segmentName === "abc" && <ABCFeature frame={segmentFrame} />}
          {segmentName === "excel" && <ExcelFeature frame={segmentFrame} />}
        </div>

        {/* Feature progress dots */}
        <div
          style={{
            display: "flex",
            gap: 12,
            marginTop: 40,
          }}
        >
          {["Mobile Scanning", "Flexible Views", "Smart ABC Classification", "Instant Reporting"].map(
            (label, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor:
                      i === currentSegment ? COLORS.primary : COLORS.card,
                    transition: "background-color 0.3s",
                  }}
                />
                <div
                  style={{
                    fontSize: 12,
                    color: i === currentSegment ? COLORS.text : COLORS.textMuted,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {label}
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scanner Feature: Toggle between Checkout and Return
function ScannerFeature({ frame }: { frame: number }) {
  const isCheckout = frame < 30;
  const toggleProgress = interpolate(frame % 30, [0, 15], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div style={{ textAlign: "center" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          marginBottom: 30,
        }}
      >
        <div
          style={{
            padding: "12px 24px",
            backgroundColor: isCheckout ? COLORS.primary : COLORS.card,
            borderRadius: 8,
            fontSize: 18,
            fontWeight: "bold",
            color: COLORS.text,
            fontFamily: "Inter, sans-serif",
            border: `2px solid ${isCheckout ? COLORS.primary : COLORS.textMuted}`,
          }}
        >
          Checkout
        </div>
        <div
          style={{
            width: 60,
            height: 32,
            backgroundColor: COLORS.card,
            borderRadius: 16,
            position: "relative",
            cursor: "pointer",
            border: `2px solid ${COLORS.textMuted}`,
          }}
        >
          <div
            style={{
              width: 24,
              height: 24,
              backgroundColor: COLORS.primary,
              borderRadius: 12,
              position: "absolute",
              top: 2,
              left: isCheckout ? 4 : 32,
              transition: "left 0.3s",
            }}
          />
        </div>
        <div
          style={{
            padding: "12px 24px",
            backgroundColor: !isCheckout ? COLORS.success : COLORS.card,
            borderRadius: 8,
            fontSize: 18,
            fontWeight: "bold",
            color: COLORS.text,
            fontFamily: "Inter, sans-serif",
            border: `2px solid ${!isCheckout ? COLORS.success : COLORS.textMuted}`,
          }}
        >
          Return
        </div>
      </div>

      {/* Scanner interface mockup */}
      <div
        style={{
          width: 300,
          height: 300,
          backgroundColor: COLORS.background,
          borderRadius: 24,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          border: `3px solid ${isCheckout ? COLORS.primary : COLORS.success}`,
        }}
      >
        <div style={{ fontSize: 80, marginBottom: 16 }}>📷</div>
        <div
          style={{
            width: 200,
            height: 200,
            border: `2px dashed ${COLORS.primary}`,
            borderRadius: 12,
            position: "absolute",
            opacity: 0.5,
          }}
        />
        <div
          style={{
            fontSize: 14,
            color: COLORS.textMuted,
            fontFamily: "Inter, sans-serif",
            marginTop: 120,
          }}
        >
          Scan QR code to {isCheckout ? "checkout" : "return"}
        </div>
      </div>

      <div
        style={{
          fontSize: 24,
          fontWeight: "bold",
          color: COLORS.text,
          marginTop: 24,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Mobile Scanning
      </div>
      <div
        style={{
          fontSize: 16,
          color: COLORS.textMuted,
          marginTop: 8,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Quick Checkout & Return modes
      </div>
    </div>
  );
}

// Dashboard Feature: Table vs Grid view
function DashboardFeature({ frame }: { frame: number }) {
  const isTableView = frame < 30;

  return (
    <div style={{ width: "100%" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <div
          style={{
            fontSize: 20,
            fontWeight: "bold",
            color: COLORS.text,
            fontFamily: "Inter, sans-serif",
          }}
        >
          Inventory Dashboard
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <div
            style={{
              padding: "8px 16px",
              backgroundColor: isTableView ? COLORS.primary : "transparent",
              borderRadius: 6,
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
              border: `1px solid ${isTableView ? COLORS.primary : COLORS.textMuted}`,
            }}
          >
            Table
          </div>
          <div
            style={{
              padding: "8px 16px",
              backgroundColor: !isTableView ? COLORS.primary : "transparent",
              borderRadius: 6,
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
              border: `1px solid ${!isTableView ? COLORS.primary : COLORS.textMuted}`,
            }}
          >
            Grid
          </div>
        </div>
      </div>

      {isTableView ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div
            style={{
              display: "flex",
              backgroundColor: COLORS.background,
              padding: "12px",
              borderRadius: 8,
            }}
          >
            {["Item", "Category", "Stock", "ABC"].map((header, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  fontSize: 14,
                  fontWeight: "bold",
                  color: COLORS.textMuted,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {header}
              </div>
            ))}
          </div>
          {[
            { name: "HDMI Cable", cat: "Electrical", stock: 45, abc: "C" },
            { name: "Server Rack", cat: "Hardware", stock: 3, abc: "A" },
            { name: "UPS Unit", cat: "Power", stock: 8, abc: "B" },
          ].map((item, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                backgroundColor: COLORS.background,
                padding: "12px",
                borderRadius: 8,
                alignItems: "center",
              }}
            >
              <div
                style={{
                  flex: 1,
                  fontSize: 14,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {item.name}
              </div>
              <div
                style={{
                  flex: 1,
                  fontSize: 14,
                  color: COLORS.textMuted,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {item.cat}
              </div>
              <div
                style={{
                  flex: 1,
                  fontSize: 14,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {item.stock}
              </div>
              <div style={{ flex: 1 }}>
                <span
                  style={{
                    padding: "4px 12px",
                    backgroundColor:
                      item.abc === "A"
                        ? COLORS.danger
                        : item.abc === "B"
                        ? COLORS.warning
                        : COLORS.success,
                    borderRadius: 4,
                    fontSize: 12,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {item.abc}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", justifyContent: "center" }}>
          {[
            { name: "HDMI Cable", stock: 45, abc: "C" },
            { name: "Server Rack", stock: 3, abc: "A" },
            { name: "UPS Unit", stock: 8, abc: "B" },
          ].map((item, i) => (
            <div
              key={i}
              style={{
                width: 180,
                backgroundColor: COLORS.background,
                borderRadius: 12,
                padding: 20,
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 40, marginBottom: 12 }}>📦</div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: "bold",
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                  marginBottom: 8,
                }}
              >
                {item.name}
              </div>
              <div
                style={{
                  fontSize: 24,
                  fontWeight: "bold",
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {item.stock}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: COLORS.textMuted,
                  fontFamily: "Inter, sans-serif",
                  marginTop: 4,
                }}
              >
                in stock
              </div>
              <span
                style={{
                  display: "inline-block",
                  marginTop: 12,
                  padding: "4px 16px",
                  backgroundColor:
                    item.abc === "A"
                      ? COLORS.danger
                      : item.abc === "B"
                      ? COLORS.warning
                      : COLORS.success,
                  borderRadius: 4,
                  fontSize: 14,
                  fontWeight: "bold",
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Class {item.abc}
              </span>
            </div>
          ))}
        </div>
      )}

      <div
        style={{
          textAlign: "center",
          fontSize: 24,
          fontWeight: "bold",
          color: COLORS.text,
          marginTop: 24,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Flexible Views
      </div>
      <div
        style={{
          textAlign: "center",
          fontSize: 16,
          color: COLORS.textMuted,
          marginTop: 8,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Switch between Table and Grid layouts
      </div>
    </div>
  );
}

// ABC Feature: Classification badges
function ABCFeature({ frame }: { frame: number }) {
  const badges = [
    { letter: "A", color: COLORS.danger, desc: "High Value (70%)", value: "$62,594" },
    { letter: "B", color: COLORS.warning, desc: "Medium Value (20%)", value: "$17,884" },
    { letter: "C", color: COLORS.success, desc: "Low Value (10%)", value: "$8,942" },
  ];

  return (
    <div style={{ textAlign: "center" }}>
      <div
        style={{
          fontSize: 20,
          fontWeight: "bold",
          color: COLORS.text,
          marginBottom: 30,
          fontFamily: "Inter, sans-serif",
        }}
      >
        ABC Classification
      </div>

      <div style={{ display: "flex", gap: 30, justifyContent: "center" }}>
        {badges.map((badge, i) => {
          const badgeDelay = i * 10;
          const badgeOpacity = interpolate(
            frame,
            [badgeDelay, badgeDelay + 15],
            [0, 1],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
          );
          const badgeScale = spring({
            frame: frame - badgeDelay,
            fps: FPS,
            config: { damping: 12, stiffness: 100 },
          });

          return (
            <div
              key={i}
              style={{
                opacity: badgeOpacity,
                transform: `scale(${badgeScale})`,
              }}
            >
              <div
                style={{
                  width: 120,
                  height: 120,
                  backgroundColor: badge.color,
                  borderRadius: 24,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 16,
                  boxShadow: `0 8px 32px ${badge.color}40`,
                }}
              >
                <span
                  style={{
                    fontSize: 56,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {badge.letter}
                </span>
              </div>
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.textMuted,
                  fontFamily: "Inter, sans-serif",
                  marginBottom: 4,
                }}
              >
                {badge.desc}
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: "bold",
                  color: badge.color,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {badge.value}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          fontSize: 24,
          fontWeight: "bold",
          color: COLORS.text,
          marginTop: 30,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Smart ABC Classification
      </div>
      <div
        style={{
          fontSize: 16,
          color: COLORS.textMuted,
          marginTop: 8,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Focus on your most critical items
      </div>
    </div>
  );
}

// Excel Export Feature
function ExcelFeature({ frame }: { frame: number }) {
  const downloadProgress = interpolate(frame, [0, 60], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const fileOpacity = interpolate(frame, [45, 75], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const fileY = interpolate(frame, [45, 75], [20, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div style={{ textAlign: "center" }}>
      <div
        style={{
          width: 500,
          height: 280,
          backgroundColor: COLORS.background,
          borderRadius: 16,
          padding: 30,
          position: "relative",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 20,
          }}
        >
          <div
            style={{
              fontSize: 18,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Inventory Report
          </div>
          <div
            style={{
              padding: "8px 16px",
              backgroundColor: COLORS.success,
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              transform: frame > 30 ? "scale(0.95)" : "scale(1)",
              transition: "transform 0.1s",
            }}
          >
            <span>📥</span>
            <span
              style={{
                fontSize: 14,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Export Excel
            </span>
          </div>
        </div>

        {/* Table preview */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {["Item", "Category", "Qty", "Value"].map((h, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: 24,
                  backgroundColor: "#374151",
                  borderRadius: 4,
                }}
              />
            ))}
          </div>
          {[1, 2, 3, 4].map((_, i) => (
            <div key={i} style={{ display: "flex", gap: 8 }}>
              {[1, 2, 3, 4].map((_, j) => (
                <div
                  key={j}
                  style={{
                    flex: 1,
                    height: 20,
                    backgroundColor: "#374151",
                    borderRadius: 4,
                    opacity: 0.6,
                  }}
                />
              ))}
            </div>
          ))}
        </div>

        {/* Downloaded file animation */}
        <div
          style={{
            position: "absolute",
            bottom: 20,
            right: 30,
            padding: "12px 20px",
            backgroundColor: COLORS.card,
            borderRadius: 8,
            border: `2px solid ${COLORS.success}`,
            display: "flex",
            alignItems: "center",
            gap: 12,
            opacity: fileOpacity,
            transform: `translateY(${fileY}px)`,
          }}
        >
          <span style={{ fontSize: 24 }}>📊</span>
          <div>
            <div
              style={{
                fontSize: 14,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              inventory_report.xlsx
            </div>
            <div
              style={{
                fontSize: 12,
                color: COLORS.success,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Downloaded
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          fontSize: 24,
          fontWeight: "bold",
          color: COLORS.text,
          marginTop: 24,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Instant Reporting
      </div>
      <div
        style={{
          fontSize: 16,
          color: COLORS.textMuted,
          marginTop: 8,
          fontFamily: "Inter, sans-serif",
        }}
      >
        Export to Excel with one click
      </div>
    </div>
  );
}

// Scene 4: Value Proposition (20-25s) - Frames 600-750
function Scene4() {
  const frame = useCurrentFrame();

  const opacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const priceOpacity = interpolate(frame, [60, 90], [0, 1], {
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
          padding: 60,
        }}
      >
        {/* Main value proposition */}
        <div
          style={{
            fontSize: 36,
            color: COLORS.text,
            fontWeight: "bold",
            textAlign: "center",
            marginBottom: 40,
            fontFamily: "Inter, sans-serif",
            opacity,
          }}
        >
          Know exactly what materials
          <br />
          went to which project.
        </div>

        {/* Before/After comparison */}
        <div
          style={{
            display: "flex",
            gap: 40,
            marginBottom: 50,
            opacity,
          }}
        >
          <div
            style={{
              width: 260,
              height: 180,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              border: `2px solid ${COLORS.danger}`,
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 12 }}>❓</div>
            <div
              style={{
                fontSize: 20,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Before
            </div>
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                marginTop: 8,
                fontFamily: "Inter, sans-serif",
                textAlign: "center",
              }}
            >
              "Where did those cables go?"
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", fontSize: 32 }}>➡️</div>

          <div
            style={{
              width: 260,
              height: 180,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              border: `2px solid ${COLORS.success}`,
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
            <div
              style={{
                fontSize: 20,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              After
            </div>
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                marginTop: 8,
                fontFamily: "Inter, sans-serif",
                textAlign: "center",
              }}
            >
              Project Alpha: 45 cables checked out
            </div>
          </div>
        </div>

        {/* Pricing info */}
        <div
          style={{
            display: "flex",
            gap: 30,
            opacity: priceOpacity,
          }}
        >
          <div
            style={{
              padding: "16px 32px",
              backgroundColor: COLORS.card,
              borderRadius: 12,
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
                marginBottom: 4,
              }}
            >
              Free Trial
            </div>
            <div
              style={{
                fontSize: 24,
                color: COLORS.success,
                fontWeight: "bold",
                fontFamily: "Inter, sans-serif",
              }}
            >
              14 days
            </div>
          </div>
          <div
            style={{
              padding: "16px 32px",
              backgroundColor: COLORS.primary,
              borderRadius: 12,
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
                marginBottom: 4,
              }}
            >
              Starting at
            </div>
            <div
              style={{
                fontSize: 24,
                color: COLORS.text,
                fontWeight: "bold",
                fontFamily: "Inter, sans-serif",
              }}
            >
              $59.99/mo
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 5: Call to Action (25-30s) - Frames 750-900
function Scene5() {
  const frame = useCurrentFrame();

  const opacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const buttonScale = spring({
    frame: frame - 30,
    fps: FPS,
    config: { damping: 8, stiffness: 100 },
  });

  // Pulse effect every second
  const pulse = interpolate(frame % 30, [0, 15, 30], [1, 1.05, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const finalLogoOpacity = interpolate(frame, [60, 90], [0, 1], {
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
        {/* CTA Button with pulse */}
        <div
          style={{
            padding: "28px 72px",
            backgroundColor: COLORS.primary,
            borderRadius: 16,
            transform: `scale(${buttonScale * pulse})`,
            opacity,
            cursor: "pointer",
            boxShadow: `0 0 40px ${COLORS.primary}60`,
          }}
        >
          <div
            style={{
              fontSize: 32,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Start Your Free Trial Today
          </div>
        </div>

        {/* URL */}
        <div
          style={{
            fontSize: 28,
            color: COLORS.primary,
            marginTop: 40,
            opacity,
            fontFamily: "Inter, sans-serif",
            fontWeight: "bold",
          }}
        >
          ictrl.app
        </div>

        {/* Final Logo */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            marginTop: 60,
            opacity: finalLogoOpacity,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              backgroundColor: COLORS.primary,
              borderRadius: 14,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span style={{ fontSize: 32 }}>📦</span>
          </div>
          <span
            style={{
              fontSize: 28,
              color: COLORS.text,
              fontWeight: "bold",
              fontFamily: "Inter, sans-serif",
            }}
          >
            InventoryCTRL
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Main Video 1 Component
export function Video1() {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <Sequence from={0} durationInFrames={150}>
        <Scene1 />
      </Sequence>
      <Sequence from={150} durationInFrames={150}>
        <Scene2 />
      </Sequence>
      <Sequence from={300} durationInFrames={300}>
        <Scene3 />
      </Sequence>
      <Sequence from={600} durationInFrames={150}>
        <Scene4 />
      </Sequence>
      <Sequence from={750} durationInFrames={150}>
        <Scene5 />
      </Sequence>
    </AbsoluteFill>
  );
}
