import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { Icon } from "./Icon";

interface NavItem {
  to: string;
  label: string;
  icon: string;
  end?: boolean;
}

const groups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Overview",
    items: [{ to: "/", label: "Dashboard", icon: "dashboard", end: true }],
  },
  {
    label: "Membership and registry",
    items: [
      { to: "/members", label: "Membership", icon: "members" },
      { to: "/registrations", label: "Registration profiles", icon: "users" },
      { to: "/provinces", label: "Provinces", icon: "map" },
      { to: "/geography", label: "Districts and municipalities", icon: "building" },
    ],
  },
  {
    label: "Sporting structures",
    items: [
      { to: "/codes", label: "Sporting codes", icon: "medal" },
      { to: "/teams", label: "Teams", icon: "shield" },
      { to: "/players", label: "Players", icon: "user" },
    ],
  },
  {
    label: "Competition",
    items: [
      { to: "/events", label: "Events and competitions", icon: "calendar" },
      { to: "/scores", label: "Scores and results", icon: "trophy" },
    ],
  },
  {
    label: "Finance and reporting",
    items: [{ to: "/payments", label: "Payments and reports", icon: "receipt" }],
  },
  {
    label: "System",
    items: [{ to: "/admin", label: "System administration", icon: "settings" }],
  },
];

const titles: Record<string, string> = {
  "/": "Dashboard",
  "/members": "Membership",
  "/registrations": "Registration profiles",
  "/provinces": "Provinces",
  "/geography": "Districts and municipalities",
  "/codes": "Sporting codes",
  "/teams": "Teams",
  "/players": "Players",
  "/events": "Events and competitions",
  "/scores": "Scores and results",
  "/payments": "Payments and reports",
  "/reports": "Payments and reports",
  "/admin": "System administration",
};

function sectionTitle(pathname: string) {
  if (titles[pathname]) return titles[pathname];
  const base = "/" + pathname.split("/")[1];
  return titles[base] ?? "FIGSA Administration";
}

export function AppShell({ children }: { children: ReactNode }) {
  const { admin, logout } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!admin) return null;

  const initials = admin.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  const roleLabel = admin.role === "super" ? "Super Administrator" : admin.provinceName || "Provincial Administrator";

  return (
    <div className="app-shell">
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar${open ? " open" : ""}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <img src="/brand/figsa-logo.jpg" alt="" />
          <div>
            <strong>FIGSA</strong>
            <span>Administration</span>
          </div>
        </div>
        <nav className="sidebar-scroll">
          {groups.map((group) => (
            <div key={group.label}>
              <div className="nav-group-label">{group.label}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                >
                  <Icon className="icon" name={item.icon} size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <strong>{admin.name}</strong>
          <span>{roleLabel}</span>
          <button
            className="nav-link"
            style={{ marginTop: 10, width: "100%", background: "transparent", border: "none" }}
            onClick={() => void logout()}
            type="button"
          >
            <Icon name="logout" size={18} /> Sign out
          </button>
          <div style={{ marginTop: 8 }}>Organisation database</div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <button
            className="icon-button menu-toggle"
            onClick={() => setOpen((value) => !value)}
            aria-label="Open navigation"
            aria-expanded={open}
            type="button"
          >
            <Icon name={open ? "close" : "menu"} size={21} />
          </button>
          <span className="topbar-title">{sectionTitle(location.pathname)}</span>
          <span className="topbar-spacer" />
          <Link to="/admin" className="user-chip" title="Account and system administration">
            <span className="user-avatar">{initials || "A"}</span>
            <span className="user-meta">
              <strong>{admin.name}</strong>
              <span>{roleLabel}</span>
            </span>
          </Link>
          <button className="icon-button" onClick={() => void logout()} aria-label="Sign out" title="Sign out" type="button">
            <Icon name="logout" size={19} />
          </button>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
