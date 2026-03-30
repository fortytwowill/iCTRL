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

// Scene 1: Item Management (0-15s) - Frames 0-450
function Scene1() {
  const frame = useCurrentFrame();

  const dialogOpacity = interpolate(frame, [0, 40], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const formProgress = interpolate(frame, [50, 150], [0, 5], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const fields = [
    { label: "Item Code", value: "CBL-HDMI-001", type: "text" },
    { label: "Description", value: "HDMI Cable 6ft", type: "text" },
    { label: "ABC Classification", value: "C", type: "select" },
    { label: "Unit Value", value: "$15.99", type: "number" },
    { label: "Category", value: "Electrical", type: "select" },
  ];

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
        {/* Left: Add Item Dialog */}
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
              marginBottom: 30,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Comprehensive item tracking
          </div>

          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 32,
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
                Add Item
              </div>
              <div style={{ fontSize: 20, color: COLORS.textMuted }}>×</div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {fields.map((field, i) => {
                const fieldFilled = formProgress > i;
                const fieldOpacity = interpolate(
                  frame,
                  [60 + i * 20, 80 + i * 20],
                  [0, 1],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                );
                const textProgress = interpolate(
                  frame,
                  [70 + i * 20, 90 + i * 20],
                  [0, field.value.length],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                );

                return (
                  <div key={i} style={{ opacity: fieldOpacity }}>
                    <div
                      style={{
                        fontSize: 14,
                        color: COLORS.textMuted,
                        marginBottom: 6,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {field.label}
                    </div>
                    <div
                      style={{
                        padding: 12,
                        backgroundColor: COLORS.background,
                        borderRadius: 8,
                        border: `2px solid ${fieldFilled ? COLORS.primary : "transparent"}`,
                        fontSize: 14,
                        color: COLORS.text,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {field.value.slice(0, Math.floor(textProgress))}
                      {!fieldFilled && (
                        <span
                          style={{
                            display: "inline-block",
                            width: 2,
                            height: 16,
                            backgroundColor: COLORS.primary,
                            marginLeft: 2,
                          }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Submit button */}
            <div
              style={{
                marginTop: 24,
                padding: "14px 24px",
                backgroundColor: formProgress >= 5 ? COLORS.success : COLORS.card,
                borderRadius: 8,
                textAlign: "center",
                opacity: formProgress >= 4 ? 1 : 0.5,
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
                Add Item
              </span>
            </div>
          </div>
        </div>

        {/* Right: Items list preview */}
        <div
          style={{
            width: 450,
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
              opacity: dialogOpacity,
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
              Items
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                { code: "CBL-HDMI-001", name: "HDMI Cable", qty: 45, abc: "C" },
                { code: "NET-SW-024", name: "Network Switch", qty: 3, abc: "A" },
                { code: "PWR-UPS-012", name: "UPS Unit", qty: 8, abc: "B" },
                { code: "SRV-RK-008", name: "Server Rack", qty: 2, abc: "A" },
              ].map((item, i) => {
                const itemOpacity = interpolate(
                  frame,
                  [100 + i * 20, 130 + i * 20],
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
                      padding: 14,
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
                          fontSize: 13,
                          fontWeight: "bold",
                          color: COLORS.text,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {item.name}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: COLORS.textMuted,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {item.code}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span
                        style={{
                          fontSize: 13,
                          color: COLORS.text,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {item.qty} in stock
                      </span>
                      <span
                        style={{
                          padding: "3px 8px",
                          backgroundColor: abcColor,
                          borderRadius: 4,
                          fontSize: 11,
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
      </div>
    </AbsoluteFill>
  );
}

// Scene 2: Projects & Vendors (15-30s) - Frames 450-900
function Scene2() {
  const frame = useCurrentFrame();

  const [activeTab, setActiveTab] = ["Projects", "Vendors"];
  const currentTab = frame < 150 ? "Projects" : "Vendors";
  const tabTransition = interpolate(frame, [150, 200], [0, 1], {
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
            marginBottom: 40,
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
            Organize by project, category, and vendor
          </div>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 30,
            borderBottom: `1px solid ${COLORS.card}`,
            paddingBottom: 16,
          }}
        >
          {["Items", "Projects", "Vendors"].map((tab, i) => {
            const isActive = tab === currentTab || (tab === "Projects" && currentTab === "Projects");
            const isProjectsTab = tab === "Projects";
            const isVendorsTab = tab === "Vendors";

            let opacity = 1;
            if (isProjectsTab) opacity = 1 - tabTransition * 0.5;
            if (isVendorsTab) opacity = tabTransition;

            return (
              <div
                key={i}
                style={{
                  padding: "12px 24px",
                  backgroundColor: isActive ? `${COLORS.primary}20` : "transparent",
                  borderRadius: 8,
                  borderBottom: `3px solid ${isActive ? COLORS.primary : "transparent"}`,
                  marginBottom: -17,
                  opacity: tab === "Items" ? 0.5 : opacity,
                }}
              >
                <span
                  style={{
                    fontSize: 16,
                    fontWeight: isActive ? "bold" : "normal",
                    color: isActive ? COLORS.primary : COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {tab}
                </span>
              </div>
            );
          })}
        </div>

        {/* Content */}
        <div
          style={{
            flex: 1,
            display: "flex",
            gap: 30,
          }}
        >
          {/* Projects View */}
          <div
            style={{
              flex: 1,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              opacity: currentTab === "Projects" ? 1 : 1 - tabTransition,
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
                Projects
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <div
                  style={{
                    padding: "6px 14px",
                    backgroundColor: COLORS.primary,
                    borderRadius: 20,
                    fontSize: 13,
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Active
                </div>
                <div
                  style={{
                    padding: "6px 14px",
                    backgroundColor: "transparent",
                    border: `1px solid ${COLORS.textMuted}`,
                    borderRadius: 20,
                    fontSize: 13,
                    color: COLORS.textMuted,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Inactive
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { name: "Project Alpha", items: 45, active: true },
                { name: "Project Beta", items: 32, active: true },
                { name: "Project Gamma", items: 18, active: true },
                { name: "Old Project", items: 0, active: false },
              ].map((project, i) => {
                const itemOpacity = interpolate(
                  frame,
                  [30 + i * 15, 60 + i * 15],
                  [0, 1],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                );

                return (
                  <div
                    key={i}
                    style={{
                      padding: 16,
                      backgroundColor: project.active
                        ? COLORS.background
                        : "#374151",
                      borderRadius: 10,
                      opacity: itemOpacity,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ fontSize: 20 }}>
                        {project.active ? "📁" : "📂"}
                      </span>
                      <span
                        style={{
                          fontSize: 15,
                          fontWeight: "bold",
                          color: project.active ? COLORS.text : COLORS.textMuted,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {project.name}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 13,
                        color: COLORS.textMuted,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {project.items} items allocated
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Vendors View */}
          <div
            style={{
              flex: 1,
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 24,
              opacity: tabTransition,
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
              Vendors
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { name: "TechSupply Co.", items: 23, contact: "sales@techsupply.com" },
                { name: "Industrial Hardware", items: 45, contact: "orders@industrial.com" },
                { name: "Power Solutions Inc.", items: 12, contact: "info@powersolutions.com" },
                { name: "Network Experts", items: 8, contact: "support@netexperts.com" },
              ].map((vendor, i) => {
                const itemOpacity = interpolate(
                  frame,
                  [220 + i * 15, 250 + i * 15],
                  [0, 1],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                );

                return (
                  <div
                    key={i}
                    style={{
                      padding: 16,
                      backgroundColor: COLORS.background,
                      borderRadius: 10,
                      opacity: itemOpacity,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ fontSize: 20 }}>🏢</span>
                      <span
                        style={{
                          fontSize: 15,
                          fontWeight: "bold",
                          color: COLORS.text,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {vendor.name}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        color: COLORS.textMuted,
                        fontFamily: "Inter, sans-serif",
                        paddingLeft: 32,
                      }}
                    >
                      {vendor.items} items • {vendor.contact}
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

// Scene 3: Item Reconciliation (30-45s) - Frames 900-1350
function Scene3() {
  const frame = useCurrentFrame();

  const dialogOpacity = interpolate(frame, [0, 40], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const qtyEntered = interpolate(frame, [60, 100], [0, 25], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const confirmed = interpolate(frame, [120, 150], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const logUpdated = interpolate(frame, [160, 200], [0, 1], {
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
        {/* Left: Restock Dialog */}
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
              marginBottom: 30,
              fontFamily: "Inter, sans-serif",
            }}
          >
            Simple restocking and reconciliation
          </div>

          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 16,
              padding: 32,
              opacity: dialogOpacity,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                marginBottom: 24,
              }}
            >
              <div style={{ fontSize: 40 }}>🔌</div>
              <div>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  HDMI Cable (6ft)
                </div>
                <div
                  style={{
                    fontSize: 14,
                    color: COLORS.textMuted,
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  Current stock: 45 units
                </div>
              </div>
            </div>

            {/* Quantity input */}
            <div style={{ marginBottom: 24 }}>
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.textMuted,
                  marginBottom: 8,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Restock Quantity
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    padding: 14,
                    backgroundColor: COLORS.background,
                    borderRadius: 8,
                    border: `2px solid ${confirmed ? COLORS.success : COLORS.primary}`,
                    fontSize: 24,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                    textAlign: "center",
                  }}
                >
                  +{Math.floor(qtyEntered)}
                </div>
                <div
                  style={{
                    padding: "14px 24px",
                    backgroundColor: confirmed ? COLORS.success : COLORS.primary,
                    borderRadius: 8,
                    fontSize: 16,
                    fontWeight: "bold",
                    color: COLORS.text,
                    fontFamily: "Inter, sans-serif",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  {confirmed ? "✓ Confirmed" : "Restock"}
                </div>
              </div>
            </div>

            {/* New stock preview */}
            <div
              style={{
                padding: 16,
                backgroundColor: `${COLORS.success}20`,
                borderRadius: 8,
                border: `1px solid ${COLORS.success}`,
                opacity: confirmed,
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  color: COLORS.success,
                  fontFamily: "Inter, sans-serif",
                  textAlign: "center",
                }}
              >
                New stock level: {45 + Math.floor(qtyEntered)} units
              </div>
            </div>
          </div>
        </div>

        {/* Right: Input Log */}
        <div
          style={{
            width: 450,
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
              opacity: logUpdated,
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
              Input Log
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                {
                  type: "Restock",
                  item: "HDMI Cable (6ft)",
                  qty: "+25",
                  time: "Just now",
                  isNew: true,
                },
                {
                  type: "Checkout",
                  item: "Network Switch",
                  qty: "-2",
                  time: "2 hours ago",
                  isNew: false,
                },
                {
                  type: "Return",
                  item: "Power Strip",
                  qty: "+1",
                  time: "Yesterday",
                  isNew: false,
                },
                {
                  type: "Restock",
                  item: "UPS Unit",
                  qty: "+5",
                  time: "3 days ago",
                  isNew: false,
                },
              ].map((log, i) => {
                const itemOpacity = log.isNew
                  ? logUpdated
                  : interpolate(
                      frame,
                      [220 + i * 15, 250 + i * 15],
                      [0, 1],
                      { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
                    );

                const typeColor =
                  log.type === "Restock"
                    ? COLORS.success
                    : log.type === "Checkout"
                    ? COLORS.warning
                    : COLORS.primary;

                return (
                  <div
                    key={i}
                    style={{
                      padding: 14,
                      backgroundColor: log.isNew
                        ? `${COLORS.success}20`
                        : COLORS.background,
                      borderRadius: 8,
                      opacity: itemOpacity,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      border: log.isNew ? `1px solid ${COLORS.success}` : "none",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginBottom: 4,
                        }}
                      >
                        <span
                          style={{
                            padding: "2px 8px",
                            backgroundColor: typeColor,
                            borderRadius: 4,
                            fontSize: 11,
                            fontWeight: "bold",
                            color: COLORS.text,
                            fontFamily: "Inter, sans-serif",
                          }}
                        >
                          {log.type}
                        </span>
                        <span
                          style={{
                            fontSize: 13,
                            color: COLORS.textMuted,
                            fontFamily: "Inter, sans-serif",
                          }}
                        >
                          {log.time}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 14,
                          color: COLORS.text,
                          fontFamily: "Inter, sans-serif",
                        }}
                      >
                        {log.item}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 16,
                        fontWeight: "bold",
                        color: typeColor,
                        fontFamily: "Inter, sans-serif",
                      }}
                    >
                      {log.qty}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Logo */}
      <div
        style={{
          position: "absolute",
          bottom: 40,
          left: "50%",
          transform: "translateX(-50%)",
          display: "flex",
          alignItems: "center",
          gap: 12,
          opacity: interpolate(frame, [250, 280], [0, 0.6]),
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
    </AbsoluteFill>
  );
}

// Main Video 6 Component
export function Video6() {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <Sequence from={0} durationInFrames={450}>
        <Scene1 />
      </Sequence>
      <Sequence from={450} durationInFrames={450}>
        <Scene2 />
      </Sequence>
      <Sequence from={900} durationInFrames={450}>
        <Scene3 />
      </Sequence>
    </AbsoluteFill>
  );
}
