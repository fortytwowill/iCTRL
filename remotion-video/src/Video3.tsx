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

// Scene 1: Dashboard Overview (0-10s) - Frames 0-300
function Scene1() {
  const frame = useCurrentFrame();

  const dashboardOpacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const statsCards = [
    { label: "Total Items", value: "1,247", icon: "📦", color: COLORS.primary },
    { label: "Low Stock", value: "23", icon: "⚠️", color: COLORS.warning },
    { label: "Out of Stock", value: "5", icon: "❌", color: COLORS.danger },
    { label: "Total Value", value: "$89,420", icon: "💰", color: COLORS.success },
  ];

  const inventoryItems = [
    { name: "Server Rack", category: "Hardware", stock: 3, abc: "A" },
    { name: "UPS Unit", category: "Power", stock: 8, abc: "B" },
    { name: "HDMI Cable", category: "Electrical", stock: 45, abc: "C" },
    { name: "Network Switch", category: "Network", stock: 12, abc: "A" },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          padding: 60,
          opacity: dashboardOpacity,
        }}
      >
        {/* Header */}
        <div
          style={{
            fontSize: 28,
            fontWeight: "bold",
            color: COLORS.text,
            marginBottom: 30,
            fontFamily: "Inter, sans-serif",
          }}
        >
          Dashboard
        </div>

        {/* Stats Cards */}
        <div
          style={{
            display: "flex",
            gap: 20,
            marginBottom: 30,
          }}
        >
          {statsCards.map((card, i) => {
            const cardDelay = i * 10;
            const cardOpacity = interpolate(
              frame,
              [30 + cardDelay, 50 + cardDelay],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            );
            const cardScale = spring({
              frame: frame - (30 + cardDelay),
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
                  opacity: cardOpacity,
                  transform: `scale(${cardScale})`,
                  borderLeft: `4px solid ${card.color}`,
                }}
              >
                <div style={{ fontSize: 28, marginBottom: 8 }}>{card.icon}</div>
                <div
                  style={{
                    fontSize: 32,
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
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {card.label}
                </div>
              </div>
            );
          })}
        </div>

        {/* Inventory Table */}
        <div
          style={{
            flex: 1,
            backgroundColor: COLORS.card,
            borderRadius: 16,
            padding: 24,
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
                fontSize: 20,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Inventory
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <div
                style={{
                  padding: "8px 16px",
                  backgroundColor: COLORS.primary,
                  borderRadius: 6,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Table
              </div>
              <div
                style={{
                  padding: "8px 16px",
                  backgroundColor: "transparent",
                  border: `1px solid ${COLORS.textMuted}`,
                  borderRadius: 6,
                  color: COLORS.textMuted,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Grid
              </div>
            </div>
          </div>

          {/* Table Header */}
          <div
            style={{
              display: "flex",
              padding: "12px 16px",
              backgroundColor: COLORS.background,
              borderRadius: 8,
              marginBottom: 8,
            }}
          >
            {["Item", "Category", "Stock", "ABC"].map((header, i) => (
              <div
                key={i}
                style={{
                  flex: i === 0 ? 2 : 1,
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

          {/* Table Rows */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {inventoryItems.map((item, i) => {
              const rowOpacity = interpolate(
                frame,
                [100 + i * 15, 120 + i * 15],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
              );
              const abcColor =
                item.abc === "A"
                  ? COLORS.danger
                  : item.abc === "B"
                  ? COLORS.warning
                  : COLORS.success;

              return (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    padding: "14px 16px",
                    backgroundColor: COLORS.background,
                    borderRadius: 8,
                    opacity: rowOpacity,
                    alignItems: "center",
                  }}
                >
                  <div
                    style={{
                      flex: 2,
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
                    {item.category}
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
                        backgroundColor: abcColor,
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
              );
            })}
          </div>
        </div>
      </div>

      {/* Tagline */}
      <div
        style={{
          position: "absolute",
          bottom: 40,
          left: 0,
          right: 0,
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontSize: 24,
            color: COLORS.text,
            fontFamily: "Inter, sans-serif",
            opacity: interpolate(frame, [150, 200], [0, 1]),
          }}
        >
          Complete inventory visibility at a glance
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 2: Fuzzy Search & Advanced Filtering (10-22s) - Frames 300-660
function Scene2() {
  const frame = useCurrentFrame();

  const searchProgress = interpolate(frame, [0, 40], [0, 5], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const searchText = "cable".slice(0, Math.min(Math.floor(searchProgress), 5));
  const showResults = searchProgress >= 5;

  const filterOpacity = interpolate(frame, [60, 100], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const filteredResults = interpolate(frame, [120, 160], [0, 1], {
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
            fontSize: 32,
            fontWeight: "bold",
            color: COLORS.text,
            marginBottom: 40,
            fontFamily: "Inter, sans-serif",
            textAlign: "center",
          }}
        >
          Powerful fuzzy search and smart filters
        </div>

        {/* Search bar */}
        <div
          style={{
            display: "flex",
            gap: 20,
            marginBottom: 30,
          }}
        >
          <div
            style={{
              flex: 1,
              padding: 16,
              backgroundColor: COLORS.card,
              borderRadius: 12,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span style={{ fontSize: 20, color: COLORS.textMuted }}>🔍</span>
            <span
              style={{
                fontSize: 18,
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              {searchText}
              <span
                style={{
                  display: "inline-block",
                  width: 2,
                  height: 20,
                  backgroundColor: COLORS.primary,
                  marginLeft: 4,
                  animation: "blink 1s infinite",
                }}
              />
            </span>
          </div>

          <div
            style={{
              padding: "16px 32px",
              backgroundColor: COLORS.primary,
              borderRadius: 12,
              fontSize: 16,
              fontWeight: "bold",
              color: COLORS.text,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Search
          </div>
        </div>

        {/* Filters */}
        <div
          style={{
            display: "flex",
            gap: 16,
            marginBottom: 30,
            opacity: filterOpacity,
          }}
        >
          {[
            { label: "Category: Electrical", active: true },
            { label: "ABC: A (High Value)", active: false },
            { label: "Stock: Low Stock", active: false },
          ].map((filter, i) => (
            <div
              key={i}
              style={{
                padding: "10px 20px",
                backgroundColor: filter.active ? `${COLORS.primary}30` : COLORS.card,
                borderRadius: 20,
                border: `1px solid ${filter.active ? COLORS.primary : COLORS.textMuted}`,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  color: filter.active ? COLORS.primary : COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {filter.label}
              </span>
              <span style={{ color: COLORS.textMuted }}>×</span>
            </div>
          ))}

          <div
            style={{
              padding: "10px 20px",
              backgroundColor: "transparent",
              borderRadius: 20,
              border: `1px dashed ${COLORS.textMuted}`,
              fontSize: 14,
              color: COLORS.textMuted,
              fontFamily: "Inter, sans-serif",
            }}
          >
            + Add Filter
          </div>
        </div>

        {/* Results */}
        <div
          style={{
            flex: 1,
            backgroundColor: COLORS.card,
            borderRadius: 16,
            padding: 24,
          }}
        >
          <div
            style={{
              fontSize: 14,
              color: COLORS.textMuted,
              marginBottom: 16,
              fontFamily: "Inter, sans-serif",
            }}
          >
            {showResults ? "3 results found" : "Type to search..."}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {[
              { name: "HDMI Cable (6ft)", category: "Electrical", stock: 45 },
              { name: "Power Cable", category: "Electrical", stock: 8 },
              { name: "Fiber Optic Cable", category: "Electrical", stock: 3 },
            ].map((item, i) => {
              const itemOpacity = showResults
                ? interpolate(
                    frame,
                    [140 + i * 10, 160 + i * 10],
                    [0, 1],
                    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                  )
                : 0.3;

              return (
                <div
                  key={i}
                  style={{
                    padding: 16,
                    backgroundColor: COLORS.background,
                    borderRadius: 8,
                    opacity: itemOpacity,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: 16,
                        fontWeight: "bold",
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {item.name.split(searchText).map((part, idx, arr) => (
                        <span key={idx}>
                          {part}
                          {idx < arr.length - 1 && (
                            <span style={{ color: COLORS.primary, backgroundColor: `${COLORS.primary}30` }}>
                              {searchText}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                    <div
                      style={{
                        fontSize: 14,
                        color: COLORS.textMuted,
                        fontFamily: "Inter, sans-serif",
                        marginTop: 4,
                      }}
                    >
                      {item.category} • Item code matched
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: 14,
                      color: item.stock < 10 ? COLORS.warning : COLORS.text,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    {item.stock} in stock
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

// Scene 3: View Modes & ABC Intelligence (22-35s) - Frames 660-1050
function Scene3() {
  const frame = useCurrentFrame();

  const isGridView = frame > 100;
  const transitionProgress = interpolate(frame, [100, 150], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const items = [
    { name: "Server Rack", value: "$2,500", abc: "A", color: COLORS.danger },
    { name: "UPS Unit", value: "$800", abc: "B", color: COLORS.warning },
    { name: "HDMI Cable", value: "$15", abc: "C", color: COLORS.success },
    { name: "Network Switch", value: "$1,200", abc: "A", color: COLORS.danger },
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
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 30,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 28,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              View Modes & ABC Intelligence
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

          {/* View toggle */}
          <div style={{ display: "flex", gap: 8 }}>
            <div
              style={{
                padding: "12px 24px",
                backgroundColor: !isGridView ? COLORS.primary : "transparent",
                borderRadius: 8,
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
                border: `1px solid ${!isGridView ? COLORS.primary : COLORS.textMuted}`,
                opacity: isGridView ? 0.5 : 1,
              }}
            >
              Table
            </div>
            <div
              style={{
                padding: "12px 24px",
                backgroundColor: isGridView ? COLORS.primary : "transparent",
                borderRadius: 8,
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
                border: `1px solid ${isGridView ? COLORS.primary : COLORS.textMuted}`,
              }}
            >
              Grid
            </div>
          </div>
        </div>

        {/* ABC Legend */}
        <div
          style={{
            display: "flex",
            gap: 20,
            marginBottom: 30,
            padding: 20,
            backgroundColor: COLORS.card,
            borderRadius: 12,
          }}
        >
          {[
            { letter: "A", label: "High Value (70%)", color: COLORS.danger },
            { letter: "B", label: "Medium Value (20%)", color: COLORS.warning },
            { letter: "C", label: "Low Value (10%)", color: COLORS.success },
          ].map((item, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                style={{
                  padding: "4px 12px",
                  backgroundColor: item.color,
                  borderRadius: 4,
                  fontSize: 14,
                  fontWeight: "bold",
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {item.letter}
              </span>
              <span
                style={{
                  fontSize: 14,
                  color: COLORS.textMuted,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {item.label}
              </span>
            </div>
          ))}
        </div>

        {/* Content area */}
        <div
          style={{
            flex: 1,
            position: "relative",
          }}
        >
          {/* Table view (fades out) */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              opacity: 1 - transitionProgress,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            {items.map((item, i) => (
              <div
                key={i}
                style={{
                  padding: 20,
                  backgroundColor: COLORS.card,
                  borderRadius: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <span style={{ fontSize: 32 }}>📦</span>
                  <div>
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
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                  <span
                    style={{
                      fontSize: 16,
                      color: COLORS.textMuted,
                      fontFamily: "Inter, sans-serif",
                    }}
                  >
                    {item.value}
                  </span>
                  <span
                    style={{
                      padding: "4px 12px",
                      backgroundColor: item.color,
                      borderRadius: 4,
                      fontSize: 14,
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

          {/* Grid view (fades in) */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              opacity: transitionProgress,
              display: "flex",
              flexWrap: "wrap",
              gap: 20,
            }}
          >
            {items.map((item, i) => (
              <div
                key={i}
                style={{
                  width: "calc(25% - 15px)",
                  backgroundColor: COLORS.card,
                  borderRadius: 16,
                  padding: 24,
                  textAlign: "center",
                  borderTop: `4px solid ${item.color}`,
                }}
              >
                <div style={{ fontSize: 48, marginBottom: 12 }}>📦</div>
                <div
                  style={{
                    fontSize: 18,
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
                    fontSize: 20,
                    fontWeight: "bold",
                    color: item.color,
                    marginBottom: 12,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {item.value}
                </div>
                <span
                  style={{
                    padding: "6px 16px",
                    backgroundColor: item.color,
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
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Scene 4: QR Code Generation (35-48s) - Frames 1050-1440
function Scene4() {
  const frame = useCurrentFrame();

  const selectionProgress = interpolate(frame, [0, 40], [0, 3], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const selectedCount = Math.min(Math.floor(selectionProgress), 3);

  const dialogOpacity = interpolate(frame, [60, 90], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const qrScale = spring({
    frame: frame - 90,
    fps: FPS,
    config: { damping: 12, stiffness: 100 },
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
            fontSize: 32,
            fontWeight: "bold",
            color: COLORS.text,
            marginBottom: 40,
            fontFamily: "Inter, sans-serif",
            textAlign: "center",
          }}
        >
          Bulk QR generation for your entire warehouse
        </div>

        <div style={{ display: "flex", gap: 40, flex: 1 }}>
          {/* Left: Selection interface */}
          <div
            style={{
              flex: 1,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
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
                Select Items
              </div>
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.textMuted,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {selectedCount} selected
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                { name: "HDMI Cable (6ft)", code: "CBL-HDMI-001" },
                { name: "Network Switch", code: "NET-SW-024" },
                { name: "UPS Unit", code: "PWR-UPS-012" },
                { name: "Power Strip", code: "PWR-STR-008" },
              ].map((item, i) => {
                const isSelected = i < selectedCount;
                const checkOpacity = interpolate(
                  frame,
                  [10 + i * 15, 25 + i * 15],
                  [0, isSelected ? 1 : 0],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                );

                return (
                  <div
                    key={i}
                    style={{
                      padding: 16,
                      backgroundColor: COLORS.background,
                      borderRadius: 8,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      border: `2px solid ${isSelected ? COLORS.primary : "transparent"}`,
                    }}
                  >
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        border: `2px solid ${isSelected ? COLORS.primary : COLORS.textMuted}`,
                        borderRadius: 4,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: isSelected ? COLORS.primary : "transparent",
                      }}
                    >
                      <span
                        style={{
                          color: COLORS.text,
                          fontSize: 12,
                          opacity: checkOpacity,
                        }}
                      >
                        ✓
                      </span>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: 14,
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
                  </div>
                );
              })}
            </div>

            {/* Generate button */}
            <div
              style={{
                marginTop: 20,
                padding: "14px 24px",
                backgroundColor: selectedCount > 0 ? COLORS.primary : COLORS.card,
                borderRadius: 8,
                textAlign: "center",
                opacity: selectedCount > 0 ? 1 : 0.5,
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
                Generate QR Codes
              </span>
            </div>
          </div>

          {/* Right: QR Code dialog */}
          <div
            style={{
              flex: 1,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 30,
              opacity: dialogOpacity,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 24,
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
                Generated QR Codes
              </div>
              <div
                style={{
                  padding: "8px 16px",
                  backgroundColor: COLORS.primary,
                  borderRadius: 6,
                  fontSize: 14,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                🖨️ Print
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 20,
                justifyContent: "center",
              }}
            >
              {[
                { name: "HDMI Cable", code: "CBL-HDMI-001" },
                { name: "Network Switch", code: "NET-SW-024" },
                { name: "UPS Unit", code: "PWR-UPS-012" },
              ].map((item, i) => {
                const itemScale = spring({
                  frame: frame - (90 + i * 15),
                  fps: FPS,
                  config: { damping: 12, stiffness: 100 },
                });

                return (
                  <div
                    key={i}
                    style={{
                      width: 140,
                      backgroundColor: COLORS.background,
                      borderRadius: 12,
                      padding: 16,
                      textAlign: "center",
                      transform: `scale(${Math.max(0, itemScale)})`,
                    }}
                  >
                    {/* QR Code placeholder */}
                    <div
                      style={{
                        width: 100,
                        height: 100,
                        backgroundColor: COLORS.text,
                        borderRadius: 8,
                        margin: "0 auto 12px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <div
                        style={{
                          width: 80,
                          height: 80,
                          backgroundImage: `
                            repeating-linear-gradient(0deg, #000 0px, #000 6px, transparent 6px, transparent 12px),
                            repeating-linear-gradient(90deg, #000 0px, #000 6px, transparent 6px, transparent 12px)
                          `,
                          backgroundSize: "80px 80px",
                        }}
                      />
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: "bold",
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                        marginBottom: 4,
                      }}
                    >
                      {item.name}
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: COLORS.textMuted,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {item.code}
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

// Scene 5: Excel Export (48-60s) - Frames 1440-1800
function Scene5() {
  const frame = useCurrentFrame();

  const clickProgress = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const pageSwitch = interpolate(frame, [40, 80], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const exportStart = interpolate(frame, [100, 120], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const exportComplete = interpolate(frame, [160, 200], [0, 1], {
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
            fontSize: 32,
            fontWeight: "bold",
            color: COLORS.text,
            marginBottom: 40,
            fontFamily: "Inter, sans-serif",
            textAlign: "center",
          }}
        >
          Detailed reports for billing and audits
        </div>

        <div style={{ display: "flex", gap: 40, flex: 1 }}>
          {/* Left: Dashboard Export */}
          <div
            style={{
              flex: 1,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              opacity: 1 - pageSwitch * 0.5,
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
              Dashboard
            </div>

            <div
              style={{
                padding: 20,
                backgroundColor: COLORS.background,
                borderRadius: 12,
                marginBottom: 20,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {[1, 2, 3, 4].map((_, i) => (
                  <div
                    key={i}
                    style={{
                      height: 32,
                      backgroundColor: "#374151",
                      borderRadius: 6,
                      opacity: 0.5 + i * 0.1,
                    }}
                  />
                ))}
              </div>
            </div>

            <div
              style={{
                padding: "14px 24px",
                backgroundColor: COLORS.success,
                borderRadius: 8,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                transform: `scale(${0.95 + clickProgress * 0.05})`,
                opacity: 0.5 + clickProgress * 0.5,
              }}
            >
              <span>📊</span>
              <span
                style={{
                  fontSize: 16,
                  fontWeight: "bold",
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Export to Excel
              </span>
            </div>
          </div>

          {/* Right: Manage Page */}
          <div
            style={{
              flex: 1,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              opacity: pageSwitch,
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
              Manage → Projects
            </div>

            <div
              style={{
                padding: 12,
                backgroundColor: COLORS.background,
                borderRadius: 8,
                marginBottom: 16,
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                📁 Project Alpha
              </span>
            </div>

            <div
              style={{
                padding: 20,
                backgroundColor: COLORS.background,
                borderRadius: 12,
                marginBottom: 20,
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.textMuted,
                  marginBottom: 12,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Items allocated to this project:
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {[
                  { item: "HDMI Cable", qty: 12 },
                  { item: "Network Switch", qty: 2 },
                ].map((row, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "10px 12px",
                      backgroundColor: "#374151",
                      borderRadius: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 14,
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {row.item}
                    </span>
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: "bold",
                        color: COLORS.primary,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      × {row.qty}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                padding: "14px 24px",
                backgroundColor: COLORS.success,
                borderRadius: 8,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                position: "relative",
              }}
            >
              <span>📊</span>
              <span
                style={{
                  fontSize: 16,
                  fontWeight: "bold",
                  color: COLORS.text,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Export Project Items
              </span>

              {/* Progress bar */}
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  height: 4,
                  backgroundColor: COLORS.primary,
                  borderRadius: "0 0 0 8px",
                  width: `${exportStart * 100}%`,
                  opacity: exportStart * (1 - exportComplete),
                }}
              />
            </div>
          </div>
        </div>

        {/* Downloaded file */}
        <div
          style={{
            position: "absolute",
            bottom: 100,
            left: "50%",
            transform: "translateX(-50%)",
            padding: "16px 32px",
            backgroundColor: COLORS.card,
            borderRadius: 12,
            border: `2px solid ${COLORS.success}`,
            display: "flex",
                    alignItems: "center",
                    gap: 12,
            opacity: exportComplete,
          }}
        >
          <span style={{ fontSize: 28 }}>📊</span>
          <div>
            <div
              style={{
                fontSize: 16,
                fontWeight: "bold",
                color: COLORS.text,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Project_Alpha_Items.xlsx
            </div>
            <div
              style={{
                fontSize: 14,
                color: COLORS.success,
                fontFamily: "Inter, sans-serif",
              }}
            >
              Downloaded successfully
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// Main Video 3 Component
export function Video3() {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <Sequence from={0} durationInFrames={300}>
        <Scene1 />
      </Sequence>
      <Sequence from={300} durationInFrames={360}>
        <Scene2 />
      </Sequence>
      <Sequence from={660} durationInFrames={390}>
        <Scene3 />
      </Sequence>
      <Sequence from={1050} durationInFrames={390}>
        <Scene4 />
      </Sequence>
      <Sequence from={1440} durationInFrames={360}>
        <Scene5 />
      </Sequence>
    </AbsoluteFill>
  );
}
