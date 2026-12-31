import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  ClipboardList,
  MapPin,
  Package,
  ScanLine,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  path: string;
  labelKey: string;
  icon: LucideIcon;
}

interface NavSection {
  labelKey: string;
  tabLabelKey: string;
  icon: LucideIcon;
  items: NavItem[];
}

const INVENTORY: NavItem = { path: "/", labelKey: "nav.inventory", icon: Package };
const SCANNER: NavItem = { path: "/scanner", labelKey: "nav.scanner", icon: ScanLine };
const LOCATIONS: NavItem = { path: "/locations", labelKey: "nav.locations", icon: MapPin };
const ASSISTANT: NavItem = { path: "/assistant", labelKey: "misc.assistantNav", icon: Bot };

const LOGS: NavSection = {
  labelKey: "nav.logs",
  tabLabelKey: "nav.logs",
  icon: ClipboardList,
  items: [
    { path: "/logs/output", labelKey: "nav.outputLog", icon: ArrowDownLeft },
    { path: "/logs/input", labelKey: "nav.inputLog", icon: ArrowUpRight },
  ],
};

const MANAGEMENT: NavItem = { path: "/manage", labelKey: "nav.management", icon: Package };
const CONFIGURATIONS: NavItem = { path: "/configurations", labelKey: "nav.configurations", icon: Settings };

interface Access {
  canWrite: boolean;
  isAdmin: boolean;
  isMasterAdmin: boolean;
}

export const isSectionActive = (section: NavSection, pathname: string) =>
  section.items.some((item) => item.path === pathname);

/** What each menu offers this role. The routes and the server do the refusing. */
export function navigationFor({ canWrite, isAdmin, isMasterAdmin }: Access) {
  const settings: NavSection = {
    labelKey: "nav.settings",
    tabLabelKey: "nav.manage",
    icon: Settings,
    items: isMasterAdmin ? [MANAGEMENT, CONFIGURATIONS] : [MANAGEMENT],
  };
  return {
    main: [INVENTORY, SCANNER, LOCATIONS, ASSISTANT],
    sections: isAdmin ? [LOGS, settings] : [LOGS],
    tabs: canWrite ? [INVENTORY, SCANNER, ASSISTANT] : [INVENTORY, ASSISTANT],
  };
}
