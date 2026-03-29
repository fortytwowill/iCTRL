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

// Scene 1: Setup (0-5s) - Frames 0-150
function Scene1() {
  const frame = useCurrentFrame();

  const sidebarOpacity = interpolate(frame, [0, 20], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const contentOpacity = interpolate(frame, [20, 40], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const textOpacity = interpolate(frame, [40, 70], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          padding: 40,
          gap: 30,
        }}
      >
        {/* Sidebar mockup */}
        <div
          style={{
            width: 200,
            backgroundColor: COLORS.card,
            borderRadius: 16,
            padding: 20,
            opacity: sidebarOpacity,
          }}
        >
          <div style={{ fontSize: 24, marginBottom: 30 }}>📦</div>
          {["Dashboard", "Scanner", "Manage", "Team", "Billing"].map(
            (item, i) => (
              <div
                key={i}
                style={{
                  padding: "12px 16px",
                  backgroundColor: item === "Scanner" ? COLORS.primary : "transparent",
                  borderRadius: 8,
                  marginBottom: 8,
                  fontSize: 14,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {item}
              </div>
            )
          )}
        </div>

        {/* Main content - Scanner page */}
        <div
          style={{
            flex: 1,
            backgroundColor: COLORS.card,
            borderRadius: 16,
            padding: 40,
            opacity: contentOpacity,
          }}
        >
          <div
            style={{
              fontSize: 28,
              fontWeight: "bold",
              color: COLORS.text,
              marginBottom: 24,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Scanner
          </div>

          {/* Mode toggle */}
          <div
            style={{
              display: "flex",
              gap: 16,
              marginBottom: 30,
            }}
          >
            <div
              style={{
                padding: "12px 32px",
                backgroundColor: COLORS.primary,
                borderRadius: 8,
                fontSize: 16,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Checkout
            </div>
            <div
              style={{
                padding: "12px 32px",
                backgroundColor: "transparent",
                borderRadius: 8,
                fontSize: 16,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
                border: `1px solid ${COLORS.textMuted}`,
              }}
            >
              Return
            </div>
          </div>

          {/* Project selection dropdown */}
          <div
            style={{
              padding: 16,
              backgroundColor: COLORS.background,
              borderRadius: 8,
              border: `2px solid ${COLORS.warning}`,
            }}
          >
            <div
              style={{
                fontSize: 14,
                color: COLORS.warning,
                marginBottom: 8,
                fontFamily: "Inter, sans-serif",
              }}
            >
              * Project (Required)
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
                  fontSize: 16,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Select a project...
              </span>
              <span style={{ color: COLORS.textMuted }}>▼</span>
            </div>
          </div>
        </div>
      </div>

      {/* Text overlay */}
      <div
        style={{
          position: "absolute",
          bottom: 80,
          left: 0,
          right: 0,
          textAlign: "center",
          opacity: textOpacity,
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
          Checkout materials in seconds
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 2: Checkout Mode & Project Selection (5-15s) - Frames 150-450
function Scene2() {
  const frame = useCurrentFrame();

  const dropdownOpen = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const projectSelected = interpolate(frame, [60, 90], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const scannerActive = interpolate(frame, [100, 130], [0, 1], {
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
        {/* Left: Scanner interface */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          {/* Step indicator */}
          <div
            style={{
              fontSize: 24,
              fontWeight: "bold",
              color: COLORS.primary,
              fontFamily: "Inter, sans-serif",
              marginBottom: 20,
            }}
          >
            1. Select Project and Scan
          </div>

          {/* Mode toggle */}
          <div
            style={{
              display: "flex",
              gap: 16,
              marginBottom: 20,
            }}
          >
            <div
              style={{
                padding: "14px 40px",
                backgroundColor: COLORS.primary,
                borderRadius: 8,
                fontSize: 18,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Checkout
            </div>
            <div
              style={{
                padding: "14px 40px",
                backgroundColor: "transparent",
                borderRadius: 8,
                fontSize: 18,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
                border: `1px solid ${COLORS.textMuted}`,
              }}
            >
              Return
            </div>
          </div>

          {/* Project dropdown */}
          <div
            style={{
              position: "relative",
            }}
          >
            <div
              style={{
                padding: 20,
                backgroundColor: COLORS.card,
                borderRadius: 8,
                border: `2px solid ${COLORS.success}`,
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.success,
                  marginBottom: 8,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Project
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
                    fontSize: 18,
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                    opacity: projectSelected,
                  }}
                >
                  Project Alpha
                </span>
                <span style={{ color: COLORS.textMuted }}>▼</span>
              </div>
            </div>

            {/* Dropdown options */}
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                right: 0,
                backgroundColor: COLORS.card,
                borderRadius: 8,
                marginTop: 8,
                padding: 12,
                opacity: dropdownOpen * (1 - projectSelected * 0.8),
                transform: `translateY(${(1 - dropdownOpen) * -10}px)`,
                zIndex: 10,
              }}
            >
              {["Project Alpha", "Project Beta", "Project Gamma"].map(
                (project, i) => (
                  <div
                    key={i}
                    style={{
                      padding: "12px 16px",
                      borderRadius: 6,
                      backgroundColor:
                        i === 0 ? `${COLORS.primary}30` : "transparent",
                      marginBottom: 4,
                      fontSize: 16,
                      color: COLORS.text,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    {project}
                  </div>
                )
              )}
            </div>
          </div>

          {/* Scanner activation */}
          <div
            style={{
              flex: 1,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              marginTop: 20,
              border: `3px solid ${scannerActive ? COLORS.success : COLORS.textMuted}`,
              opacity: 0.5 + scannerActive * 0.5,
            }}
          >
            <div style={{ fontSize: 80 }}>📷</div>
            <div
              style={{
                width: 250,
                height: 250,
                border: `2px dashed ${scannerActive ? COLORS.success : COLORS.textMuted}`,
                borderRadius: 16,
                marginTop: 20,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: 200,
                  height: 200,
                  backgroundColor: scannerActive
                    ? `${COLORS.success}20`
                    : "transparent",
                  borderRadius: 12,
                }}
              />
            </div>
            <div
              style={{
                fontSize: 16,
                color: scannerActive ? COLORS.success : COLORS.textMuted,
                marginTop: 20,
                fontFamily: "Inter, sans-serif",
              }}
            >
              {scannerActive ? "Scanner Active" : "Waiting for project..."}
            </div>
          </div>
        </div>

        {/* Right: Annotation */}
        <div
          style={{
            width: 300,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 20,
          }}
        >
          <div
            style={{
              padding: 24,
              backgroundColor: COLORS.card,
              borderRadius: 12,
              borderLeft: `4px solid ${COLORS.warning}`,
              opacity: interpolate(frame, [30, 60], [0, 1]),
            }}
          >
            <div
              style={{
                fontSize: 16,
                fontWeight: "bold",
                color: COLORS.warning,
                marginBottom: 8,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Required Field
            </div>
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Project selection is mandatory for checkout
            </div>
          </div>

          <div
            style={{
              padding: 24,
              backgroundColor: `${COLORS.success}20`,
              borderRadius: 12,
              border: `2px solid ${COLORS.success}`,
              opacity: scannerActive,
            }}
          >
            <div
              style={{
                fontSize: 16,
                fontWeight: "bold",
                color: COLORS.success,
                fontFamily: "Inter, sans-serif",
              }}
            >
              ✅ Ready to Scan
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 3: Scanning Action (15-25s) - Frames 450-750
function Scene3() {
  const frame = useCurrentFrame();

  const scanProgress = interpolate(frame, [0, 60], [0, 3], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const scannedItems = Math.min(Math.floor(scanProgress), 3);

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
        {/* Step indicator */}
        <div
          style={{
            position: "absolute",
            top: 40,
            left: 60,
            fontSize: 24,
            fontWeight: "bold",
            color: COLORS.primary,
            fontFamily: "Inter, sans-serif",
          }}
        >
          2. Scan items or adjust quantities manually
        </div>

        {/* Left: Physical QR scan simulation */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 300,
              height: 400,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            <div
              style={{
                fontSize: 24,
                color: COLORS.textMuted,
                marginBottom: 20,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Physical QR Code
            </div>
            <div
              style={{
                width: 150,
                height: 150,
                backgroundColor: COLORS.text,
                borderRadius: 8,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                position: "relative",
              }}
            >
              {/* QR pattern */}
              <div
                style={{
                  width: 120,
                  height: 120,
                  backgroundImage: `
                    repeating-linear-gradient(0deg, #000 0px, #000 8px, transparent 8px, transparent 16px),
                    repeating-linear-gradient(90deg, #000 0px, #000 8px, transparent 8px, transparent 16px)
                  `,
                  backgroundSize: "120px 120px",
                  opacity: 0.8,
                }}
              />
              {/* Scan line */}
              <div
                style={{
                  position: "absolute",
                  width: 140,
                  height: 2,
                  backgroundColor: COLORS.success,
                  top: interpolate(frame % 30, [0, 15, 30], [10, 130, 10]),
                  boxShadow: `0 0 10px ${COLORS.success}`,
                }}
              />
            </div>
            {/* Success indicator */}
            {scannedItems > 0 && (
              <div
                style={{
                  position: "absolute",
                  bottom: 40,
                  padding: "8px 16px",
                  backgroundColor: COLORS.success,
                  borderRadius: 20,
                  opacity: interpolate(frame % 30, [15, 25], [0, 1]),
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
                  ✓ Beep!
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Scanned items list */}
        <div
          style={{
            width: 450,
            backgroundColor: COLORS.card,
            borderRadius: 16,
            padding: 30,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              fontSize: 20,
              fontWeight: "bold",
              color: COLORS.text,
              marginBottom: 20,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Scanned Items
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {[
              { name: "HDMI Cable (6ft)", code: "CBL-HDMI-001", icon: "🔌" },
              { name: "Network Switch", code: "NET-SW-024", icon: "🌐" },
              { name: "Power Strip", code: "PWR-STR-012", icon: "⚡" },
            ].map((item, i) => {
              const itemOpacity = interpolate(
                frame,
                [20 + i * 40, 40 + i * 40],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
              );
              const itemScale = spring({
                frame: frame - (20 + i * 40),
                fps: FPS,
                config: { damping: 12, stiffness: 100 },
              });

              return (
                <div
                  key={i}
                  style={{
                    padding: 16,
                    backgroundColor: COLORS.background,
                    borderRadius: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    opacity: itemOpacity,
                    transform: `scale(${Math.max(0.8, itemScale)})`,
                    border: `2px solid ${i < scannedItems ? COLORS.success : COLORS.card}`,
                  }}
                >
                  <div style={{ fontSize: 32 }}>{item.icon}</div>
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontSize: 16,
                        fontWeight: "bold",
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {item.name}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: COLORS.textMuted,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {item.code}
                    </div>
                  </div>
                  {/* Quantity adjuster */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        backgroundColor: COLORS.card,
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: COLORS.text,
                        fontSize: 18,
                      }}
                    >
                      −
                    </div>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: "bold",
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                        minWidth: 30,
                        textAlign: "center",
                      }}
                    >
                      1
                    </div>
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        backgroundColor: COLORS.primary,
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: COLORS.text,
                        fontSize: 18,
                      }}
                    >
                      +
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 4: Batch Confirmation (25-35s) - Frames 750-1050
function Scene4() {
  const frame = useCurrentFrame();

  const buttonProgress = interpolate(frame, [20, 50], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const loadingOpacity = interpolate(frame, [50, 60], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const successOpacity = interpolate(frame, [90, 120], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const spinnerRotation = interpolate(frame, [50, 110], [0, 720], {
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
        {/* Step indicator */}
        <div
          style={{
            fontSize: 24,
            fontWeight: "bold",
            color: COLORS.primary,
            fontFamily: "Inter, sans-serif",
            marginBottom: 60,
          }}
        >
          3. Confirm and sync to inventory
        </div>

        {/* Confirmation card */}
        <div
          style={{
            width: 500,
            backgroundColor: COLORS.card,
            borderRadius: 24,
            padding: 40,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          {/* Summary */}
          <div
            style={{
              width: "100%",
              marginBottom: 30,
            }}
          >
            <div
              style={{
                fontSize: 18,
                fontWeight: "bold",
                color: COLORS.text,
                marginBottom: 16,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Checkout Summary
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { name: "HDMI Cable (6ft)", qty: 2 },
                { name: "Network Switch", qty: 1 },
                { name: "Power Strip", qty: 3 },
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    padding: "12px 16px",
                    backgroundColor: COLORS.background,
                    borderRadius: 8,
                  }}
                >
                  <span
                    style={{
                      fontSize: 14,
                      color: COLORS.text,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    {item.name}
                  </span>
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: "bold",
                      color: COLORS.primary,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    × {item.qty}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Project badge */}
          <div
            style={{
              padding: "8px 20px",
              backgroundColor: `${COLORS.primary}30`,
              borderRadius: 20,
              marginBottom: 30,
            }}
          >
            <span
              style={{
                fontSize: 14,
                color: COLORS.primary,
                fontFamily: "Inter, sans-serif",
              }}
            >
              📁 Project Alpha
            </span>
          </div>

          {/* Confirm button / Loading / Success */}
          <div style={{ position: "relative", height: 60 }}>
            {/* Button */}
            <div
              style={{
                padding: "16px 48px",
                backgroundColor: COLORS.success,
                borderRadius: 12,
                opacity: buttonProgress * (1 - loadingOpacity * 0.5),
                transform: `scale(${0.9 + buttonProgress * 0.1})`,
                cursor: "pointer",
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
                Confirm Checkout
              </span>
            </div>

            {/* Loading spinner */}
            <div
              style={{
                position: "absolute",
                top: 0,
                left: "50%",
                transform: `translateX(-50%)`,
                opacity: loadingOpacity * (1 - successOpacity),
              }}
            >
              <div
                style={{
                  width: 50,
                  height: 50,
                  border: `4px solid ${COLORS.card}`,
                  borderTopColor: COLORS.success,
                  borderRadius: "50%",
                  transform: `rotate(${spinnerRotation}deg)`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Success toast */}
        <div
          style={{
            position: "absolute",
            bottom: 100,
            padding: "16px 32px",
            backgroundColor: COLORS.success,
            borderRadius: 12,
            display: "flex",
            alignItems: "center",
            gap: 12,
            opacity: successOpacity,
            transform: `translateY(${(1 - successOpacity) * 20}px)`,
          }}
        >
          <span style={{ fontSize: 24 }}>✓</span>
          <span
            style={{
              fontSize: 18,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Checkout Successful
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 5: Return Mode Preview (35-45s) - Frames 1050-1350
function Scene5() {
  const frame = useCurrentFrame();

  const toggleProgress = interpolate(frame, [20, 50], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const contentOpacity = interpolate(frame, [60, 90], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const isReturnMode = toggleProgress > 0.5;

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
        {/* Header */}
        <div
          style={{
            fontSize: 36,
            fontWeight: "bold",
            color: COLORS.text,
            marginBottom: 40,
            fontFamily: "Inter, sans-serif",
          }}
        >
          Accurate returns tracked by project
        </div>

        {/* Mode toggle */}
        <div
          style={{
            display: "flex",
            gap: 16,
            marginBottom: 50,
          }}
        >
          <div
            style={{
              padding: "16px 48px",
              backgroundColor: !isReturnMode ? COLORS.primary : "transparent",
              borderRadius: 10,
              fontSize: 20,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
              border: `2px solid ${!isReturnMode ? COLORS.primary : COLORS.textMuted}`,
              opacity: !isReturnMode ? 1 : 0.5,
            }}
          >
            Checkout
          </div>
          <div
            style={{
              padding: "16px 48px",
              backgroundColor: isReturnMode ? COLORS.success : "transparent",
              borderRadius: 10,
              fontSize: 20,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
              border: `2px solid ${isReturnMode ? COLORS.success : COLORS.textMuted}`,
            }}
          >
            Return
          </div>
        </div>

        {/* Return workflow preview */}
        <div
          style={{
            display: "flex",
            gap: 30,
            opacity: contentOpacity,
          }}
        >
          {/* Step 1: Scan */}
          <div
            style={{
              width: 220,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 16 }}>📷</div>
            <div
              style={{
                fontSize: 16,
                fontWeight: "bold",
                color: COLORS.text,
                marginBottom: 8,
                fontFamily: "Inter, sans-serif",
              }}
            >
              1. Scan Item
            </div>
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Scan the QR code on returning items
            </div>
          </div>

          {/* Arrow */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontSize: 32,
              color: COLORS.textMuted,
            }}
          >
            →
          </div>

          {/* Step 2: Select Project */}
          <div
            style={{
              width: 220,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 16 }}>📁</div>
            <div
              style={{
                fontSize: 16,
                fontWeight: "bold",
                color: COLORS.text,
                marginBottom: 8,
                fontFamily: "Inter, sans-serif",
              }}
            >
              2. Select Project
            </div>
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Choose the original project
            </div>
          </div>

          {/* Arrow */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontSize: 32,
              color: COLORS.textMuted,
            }}
          >
            →
          </div>

          {/* Step 3: Confirm */}
          <div
            style={{
              width: 220,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 48, marginBottom: 16 }}>✓</div>
            <div
              style={{
                fontSize: 16,
                fontWeight: "bold",
                color: COLORS.text,
                marginBottom: 8,
                fontFamily: "Inter, sans-serif",
              }}
            >
              3. Confirm Return
            </div>
            <div
              style={{
                fontSize: 14,
                color: COLORS.textMuted,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Items returned to inventory
            </div>
          </div>
        </div>

        {/* Logo */}
        <div
          style={{
            position: "absolute",
            bottom: 40,
            display: "flex",
            alignItems: "center",
            gap: 12,
            opacity: interpolate(frame, [100, 130], [0, 1]),
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              backgroundColor: COLORS.primary,
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span style={{ fontSize: 22 }}>📦</span>
          </div>
          <span
            style={{
              fontSize: 20,
              fontWeight: "bold",
              color: COLORS.text,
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

// Main Video 2 Component
export function Video2() {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <Sequence from={0} durationInFrames={150}>
        <Scene1 />
      </Sequence>
      <Sequence from={150} durationInFrames={300}>
        <Scene2 />
      </Sequence>
      <Sequence from={450} durationInFrames={300}>
        <Scene3 />
      </Sequence>
      <Sequence from={750} durationInFrames={300}>
        <Scene4 />
      </Sequence>
      <Sequence from={1050} durationInFrames={300}>
        <Scene5 />
      </Sequence>
    </AbsoluteFill>
  );
}
