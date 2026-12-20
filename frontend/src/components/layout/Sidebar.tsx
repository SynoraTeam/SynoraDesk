import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  Server,
  User,
  Settings,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Shield,
  Users,
  Layers,
  Globe,
  LayoutGrid,
  Cpu,
  Network,
  Database,
  Gamepad2,
  Home,
  Wrench,
  ArrowLeft,
  Lock,
  Terminal,
  FolderTree,
  Code2,
  Archive,
  Sliders,
  Copy,
  Check,
  Puzzle,
} from 'lucide-react';
import logo from '../../assets/images/logo-universal.png';
import { useUIStore } from '../../stores/uiStore';
import { usePanelStore } from '../../stores/panelStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useServerStore } from '../../stores/serverStore';
import { useI18n } from '../../i18n';
import { APP_CONFIG } from '../../config/version';
import { PanelFavicon } from '../common/PanelFavicon';
import { VersionBadge } from '../common/VersionBadge';

export type NavItemKey =
  | 'dashboard'
  | 'servers'
  | 'apikeys'
  | 'extensions'
  | 'settings'
  | 'admin-overview'
  | 'admin-users'
  | 'admin-servers'
  | 'admin-nodes'
  | 'admin-locations'
  | 'admin-nests'
  | 'admin-eggs'
  | 'admin-allocations'
  | 'admin-databases'
  | 'admin-panel-settings'
  | 'admin-api-settings';

interface SidebarProps {
  currentTab: NavItemKey;
  onSelectTab: (tab: NavItemKey) => void;
}

interface NavItem {
  key: NavItemKey;
  labelKey: string;
  fallbackLabel?: string;
  icon: any;
  probeKey?: string;
}

interface AdminGroup {
  title: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, onSelectTab }) => {
  const { sidebarCollapsed, toggleSidebar, sidebarMode, setSidebarMode } = useUIStore();
  const { activePanel, adminPermissions, probingPermissions, probeAdminPermissions } = usePanelStore();
  const { tabs, activeTabId, updateTab } = useWorkspaceStore();
  const { selectedServer, resources } = useServerStore();
  const { t } = useI18n();
  const [copiedServerAddr, setCopiedServerAddr] = React.useState(false);

  const activeWorkspaceTab = tabs.find((tab) => tab.id === activeTabId);
  const isServerMode = Boolean(
    sidebarMode === 'client' &&
      activeWorkspaceTab?.type === 'server' &&
      activeWorkspaceTab?.serverIdentifier
  );
  const activeServerSubTab = activeWorkspaceTab?.serverSubTab || 'console';

  const activeServerId = activeWorkspaceTab?.serverIdentifier || '';
  const serverUsage = activeServerId ? resources[activeServerId] : undefined;
  const serverState = selectedServer?.is_suspended
    ? 'suspended'
    : serverUsage?.current_state || 'offline';
  const serverStatusColor =
    serverState === 'running'
      ? 'var(--color-success)'
      : serverState === 'starting' || serverState === 'stopping'
      ? 'var(--color-warning)'
      : 'var(--color-error)';
  const defaultAlloc =
    selectedServer?.allocations?.find((a) => a.is_default) ||
    selectedServer?.allocations?.[0];
  const serverAddress = defaultAlloc
    ? `${defaultAlloc.ip_alias || defaultAlloc.ip}:${defaultAlloc.port}`
    : selectedServer?.sftp_details?.ip
    ? `${selectedServer.sftp_details.ip}:${selectedServer.sftp_details.port}`
    : '';
  const displayServerName =
    selectedServer?.name || activeWorkspaceTab?.serverName || activeWorkspaceTab?.title || activeServerId;

  const hasServerPerm = (perm: string) => {
    if (!selectedServer) return true;
    if (selectedServer.server_owner) return true;
    const perms = selectedServer.user_permissions;
    if (!perms || perms.length === 0) return true;
    return perms.includes('*') || perms.includes(perm);
  };

  const serverNavItems = [
    { key: 'console', label: t('serverDetail.tabConsole'), icon: Terminal, perm: 'control.console' },
    { key: 'files', label: t('serverDetail.tabFiles'), icon: FolderTree, perm: 'file.read' },
    { key: 'ide', label: t('serverDetail.tabIde'), icon: Code2, perm: 'file.read' },
    { key: 'databases', label: t('serverDetail.tabDatabases'), icon: Database, perm: 'database.read' },
    { key: 'backups', label: t('serverDetail.tabBackups'), icon: Archive, perm: 'backup.read' },
    { key: 'subusers', label: t('serverDetail.tabSubusers'), icon: Users, perm: 'user.read' },
    { key: 'network', label: t('serverDetail.tabNetwork'), icon: Network, perm: 'allocation.read' },
    { key: 'startup', label: t('serverDetail.tabStartup'), icon: Sliders, perm: 'startup.read' },
    { key: 'settings', label: t('serverDetail.tabSettings'), icon: Settings, perm: 'settings.rename' },
  ].filter((item) => hasServerPerm(item.perm));

  // Keep sidebarMode strictly synchronized with the active tab's independent session
  useEffect(() => {
    const expectedMode = currentTab.startsWith('admin-') ? 'admin' : 'client';
    if (sidebarMode !== expectedMode) {
      setSidebarMode(expectedMode);
    }
  }, [currentTab]);

  // Auto-probe Application API permissions whenever activePanel changes or F5 reload fires
  useEffect(() => {
    if (activePanel?.hasAppKey) {
      probeAdminPermissions();
    }
    const onReload = () => {
      if (activePanel?.hasAppKey) {
        probeAdminPermissions(true);
      }
    };
    window.addEventListener('synora:reload', onReload);
    return () => window.removeEventListener('synora:reload', onReload);
  }, [activePanel?.id, activePanel?.hasAppKey]);

  const panelPerms = activePanel ? adminPermissions[activePanel.id] : undefined;
  const hasReadableAppApi = Boolean(
    activePanel?.hasAppKey &&
      panelPerms &&
      Object.values(panelPerms).some((p) => p.allowed)
  );
  const adminLocked = !activePanel?.hasAppKey || (Boolean(panelPerms) && !hasReadableAppApi) || (!panelPerms && probingPermissions);

  const clientNavItems: NavItem[] = [
    { key: 'dashboard', labelKey: 'common.dashboard', icon: LayoutDashboard },
    { key: 'servers', labelKey: 'common.servers', icon: Server },
    { key: 'apikeys', labelKey: 'nav.accountManager', icon: User },
    { key: 'extensions', labelKey: 'nav.extensions', fallbackLabel: 'Extensions', icon: Puzzle },
    { key: 'settings', labelKey: 'common.settings', icon: Settings },
  ];

  const adminGroups: AdminGroup[] = [
    {
      title: t('admin.groupBasic'),
      items: [
        { key: 'admin-overview', labelKey: 'admin.overview', fallbackLabel: 'Overview', icon: Home },
        { key: 'admin-panel-settings', labelKey: 'admin.panelSettings', fallbackLabel: 'Settings', icon: Wrench },
      ],
    },
    {
      title: t('admin.groupManagement'),
      items: [
        { key: 'admin-databases', labelKey: 'admin.databases', fallbackLabel: 'Databases', icon: Database, probeKey: 'databases' },
        { key: 'admin-locations', labelKey: 'admin.locations', fallbackLabel: 'Locations', icon: Globe, probeKey: 'locations' },
        { key: 'admin-nodes', labelKey: 'admin.nodes', fallbackLabel: 'Nodes', icon: Layers, probeKey: 'nodes' },
        { key: 'admin-allocations', labelKey: 'admin.allocations', fallbackLabel: 'Allocations', icon: Network, probeKey: 'allocations' },
        { key: 'admin-servers', labelKey: 'admin.servers', fallbackLabel: 'Servers', icon: Server, probeKey: 'servers' },
        { key: 'admin-users', labelKey: 'admin.users', fallbackLabel: 'Users', icon: Users, probeKey: 'users' },
      ],
    },
    {
      title: t('admin.groupService'),
      items: [
        { key: 'admin-nests', labelKey: 'admin.nests', fallbackLabel: 'Nests', icon: LayoutGrid, probeKey: 'nests' },
        { key: 'admin-eggs', labelKey: 'admin.eggs', fallbackLabel: 'Eggs', icon: Cpu, probeKey: 'eggs' },
      ],
    },
  ];

  const getLabel = (item: NavItem) => {
    const translated = t(item.labelKey);
    return translated === item.labelKey && item.fallbackLabel ? item.fallbackLabel : translated;
  };

  return (
    <aside
      className="glass-panel"
      style={{
        width: sidebarCollapsed ? '56px' : '230px',
        backgroundColor: sidebarMode === 'admin' ? 'var(--color-admin-sidebar)' : 'var(--color-surface)',
        borderRight: '1px solid var(--color-border)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        transition: 'width 0.2s cubic-bezier(0.4, 0, 0.2, 1), background-color 0.2s ease',
        position: 'relative',
        zIndex: 20,
        userSelect: 'none',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
      }}
    >
      {/* Brand Header */}
      <div
        style={{
          height: '52px',
          padding: sidebarCollapsed ? '0 12px' : '0 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: sidebarCollapsed ? 'center' : 'space-between',
          borderBottom: '1px solid var(--color-border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflow: 'hidden' }}>
          <div
            style={{
              width: '30px',
              height: '30px',
              flexShrink: 0,
              overflow: 'hidden',
              borderRadius: '6px',
            }}
          >
            <img
              src={logo}
              alt="SynoraDesk"
              style={{
                display: 'block',
                width: '40px',
                height: '40px',
                objectFit: 'cover',
                objectPosition: 'center top',
              }}
            />
          </div>
          {!sidebarCollapsed && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--color-text)' }}>
                {sidebarMode === 'admin' ? (activePanel?.name || 'SynoraDesk Admin') : 'SynoraDesk'}
              </span>
              <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--color-text-muted)', lineHeight: 1 }}>
                {sidebarMode === 'admin' ? t('admin.administration') : `v${APP_CONFIG.version}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Active Server Info Card (in Server mode) or Active Panel Card (in Client mode) */}
      {sidebarMode === 'client' && (
        <div
          style={{
            padding: sidebarCollapsed ? '8px' : '8px 12px',
            borderBottom: '1px solid var(--color-border-subtle)',
            backgroundColor: 'rgba(255, 255, 255, 0.02)',
          }}
        >
          {isServerMode ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px',
                justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                borderRadius: '8px',
                backgroundColor: 'var(--color-surface-hover)',
                border: '1px solid var(--color-border)',
              }}
              title={
                sidebarCollapsed
                  ? `${displayServerName}${serverAddress ? ` (${serverAddress})` : ''} — ${serverState}`
                  : undefined
              }
            >
              <div
                style={{
                  position: 'relative',
                  width: '26px',
                  height: '26px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--color-primary-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Server size={14} color="var(--color-primary-light)" />
                <div
                  style={{
                    position: 'absolute',
                    bottom: -2,
                    right: -2,
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    backgroundColor: serverStatusColor,
                    border: '1.5px solid var(--color-surface)',
                  }}
                />
              </div>
              {!sidebarCollapsed && (
                <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0, flex: 1, gap: '2px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--color-text)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={displayServerName}
                    >
                      {displayServerName}
                    </span>
                    <span
                      style={{
                        fontSize: '9.5px',
                        fontWeight: 600,
                        textTransform: 'capitalize',
                        color: serverStatusColor,
                        flexShrink: 0,
                      }}
                    >
                      {serverState}
                    </span>
                  </div>
                  {serverAddress && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(serverAddress);
                        setCopiedServerAddr(true);
                        setTimeout(() => setCopiedServerAddr(false), 1800);
                      }}
                      title={`${serverAddress} (Click để sao chép)`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        fontSize: '10px',
                        fontFamily: 'var(--font-mono)',
                        color: copiedServerAddr ? 'var(--color-success)' : 'var(--color-text-muted)',
                        textAlign: 'left',
                        overflow: 'hidden',
                        maxWidth: '100%',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {serverAddress}
                      </span>
                      {copiedServerAddr ? (
                        <Check size={10} style={{ flexShrink: 0 }} />
                      ) : (
                        <Copy size={10} style={{ flexShrink: 0, opacity: 0.7 }} />
                      )}
                    </button>
                  )}
                  {(selectedServer?.node || activeServerId) && (
                    <span
                      style={{
                        fontSize: '9.5px',
                        color: 'var(--color-text-muted)',
                        opacity: 0.8,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {selectedServer?.node ? `${selectedServer.node} • ` : ''}
                      {activeServerId}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : activePanel ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: sidebarCollapsed ? '8px' : '8px',
                justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                borderRadius: '8px',
                backgroundColor: 'var(--color-surface-hover)',
                border: '1px solid var(--color-border)',
                cursor: 'pointer',
              }}
              onClick={() => onSelectTab('apikeys')}
              title={t('common.activePanel', { name: activePanel.name, url: activePanel.url })}
            >
              <div style={{ position: 'relative', width: '20px', height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <PanelFavicon url={activePanel.url} name={activePanel.name} size={18} />
                <div
                  style={{
                    position: 'absolute',
                    bottom: -1,
                    right: -1,
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--color-success)',
                    border: '1px solid var(--color-surface)',
                  }}
                />
              </div>
              {!sidebarCollapsed && (
                <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0, flex: 1, gap: '2px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--color-text)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {activePanel.name}
                    </span>
                    <VersionBadge panel={activePanel} compact showPanelVersion={false} />
                  </div>
                  <span
                    style={{
                      fontSize: '10px',
                      color: 'var(--color-text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {activePanel.url.replace(/^https?:\/\//, '')}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => onSelectTab('apikeys')}
              style={{
                width: '100%',
                padding: '6px',
                borderRadius: '6px',
                backgroundColor: 'var(--color-primary-muted)',
                border: '1px dashed var(--color-primary)',
                color: 'var(--color-primary-light)',
                fontSize: '11px',
                fontWeight: 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
              }}
            >
              <ExternalLink size={12} />
              {!sidebarCollapsed && 'Connect Panel'}
            </button>
          )}
        </div>
      )}

      {/* Navigation Links */}
      <nav
        className="custom-scrollbar"
        style={{
          flex: 1,
          padding: sidebarMode === 'admin' ? '0' : '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: sidebarMode === 'admin' ? '0' : '2px',
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        {isServerMode ? (
          <>
            {/* Back to Servers list button */}
            <button
              type="button"
              onClick={() =>
                updateTab(activeTabId, {
                  serverIdentifier: undefined,
                  serverName: undefined,
                  serverSubTab: undefined,
                  title: 'Servers',
                })
              }
              title={sidebarCollapsed ? t('common.servers') : undefined}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: sidebarCollapsed ? '8px 0' : '7px 10px',
                justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                borderRadius: '6px',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface-elevated)',
                color: 'var(--color-text-secondary)',
                fontWeight: 600,
                fontSize: '12px',
                cursor: 'pointer',
                marginBottom: '6px',
                whiteSpace: 'nowrap',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'var(--color-text)';
                e.currentTarget.style.borderColor = 'var(--color-primary)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--color-text-secondary)';
                e.currentTarget.style.borderColor = 'var(--color-border)';
              }}
            >
              <ArrowLeft size={14} style={{ flexShrink: 0 }} />
              {!sidebarCollapsed && <span>{t('common.servers')}</span>}
            </button>

            {/* Server Sub-Navigation unified inside main Sidebar */}
            {serverNavItems.map((item) => {
              const isActive = activeServerSubTab === item.key;
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => updateTab(activeTabId, { serverSubTab: item.key })}
                  title={sidebarCollapsed ? item.label : undefined}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: sidebarCollapsed ? '8px 0' : '8px 10px',
                    justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: isActive ? 'var(--color-primary)' : 'transparent',
                    color: isActive ? '#FFFFFF' : 'var(--color-text-secondary)',
                    fontWeight: isActive ? 600 : 500,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'background-color 0.12s ease, color 0.12s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)';
                      e.currentTarget.style.color = 'var(--color-text)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.color = 'var(--color-text-secondary)';
                    }
                  }}
                >
                  <Icon size={15} color={isActive ? '#FFFFFF' : 'var(--color-text-secondary)'} style={{ flexShrink: 0 }} />
                  {!sidebarCollapsed && (
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.label}
                    </span>
                  )}
                </button>
              );
            })}
          </>
        ) : sidebarMode === 'client' ? (
          <>
            {clientNavItems.map((item) => {
              const isActive = currentTab === item.key;
              const Icon = item.icon;
              const label = getLabel(item);

              return (
                <button
                  key={item.key}
                  onClick={() => onSelectTab(item.key)}
                  title={sidebarCollapsed ? label : undefined}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: sidebarCollapsed ? '8px 0' : '8px 10px',
                    justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: isActive ? 'var(--color-primary)' : 'transparent',
                    color: isActive ? '#FFFFFF' : 'var(--color-text-secondary)',
                    fontWeight: isActive ? 600 : 500,
                    fontSize: '13px',
                    cursor: 'pointer',
                    transition: 'background-color 0.12s ease, color 0.12s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)';
                      e.currentTarget.style.color = 'var(--color-text)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.color = 'var(--color-text-secondary)';
                    }
                  }}
                >
                  <Icon size={16} color={isActive ? '#FFFFFF' : 'var(--color-text-secondary)'} style={{ flexShrink: 0 }} />
                  {!sidebarCollapsed && (
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {label}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Switch to Admin Mode Button (requires readable Application API) */}
            <div style={{ marginTop: 'auto', paddingTop: '8px', borderTop: '1px solid var(--color-border-subtle)' }}>
              <button
                disabled={adminLocked}
                onClick={() => {
                  if (adminLocked) return;
                  setSidebarMode('admin');
                  onSelectTab('admin-overview');
                }}
                title={
                  !activePanel?.hasAppKey
                    ? t('admin.appKeyRequiredTitle')
                    : probingPermissions && !panelPerms
                    ? t('admin.checking')
                    : !hasReadableAppApi
                    ? t('admin.appApiUnreadableTitle')
                    : sidebarCollapsed
                    ? t('admin.title')
                    : undefined
                }
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: sidebarCollapsed ? '8px 0' : '8px 10px',
                  justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                  borderRadius: '6px',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface-elevated)',
                  color: adminLocked ? 'var(--color-text-muted)' : 'var(--color-text)',
                  fontWeight: 600,
                  fontSize: '13px',
                  cursor: adminLocked ? 'not-allowed' : 'pointer',
                  opacity: adminLocked ? 0.55 : 1,
                  transition: 'background-color 0.12s ease, border-color 0.12s ease',
                }}
                onMouseEnter={(e) => {
                  if (!adminLocked) {
                    e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)';
                    e.currentTarget.style.borderColor = 'var(--color-primary)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!adminLocked) {
                    e.currentTarget.style.backgroundColor = 'var(--color-surface-elevated)';
                    e.currentTarget.style.borderColor = 'var(--color-border)';
                  }
                }}
              >
                <Shield size={16} color={adminLocked ? 'var(--color-text-muted)' : 'var(--color-primary-light)'} style={{ flexShrink: 0 }} />
                {!sidebarCollapsed && (
                  <>
                    <span>{t('admin.title')}</span>
                    {adminLocked ? (
                      <Lock size={13} color="var(--color-text-muted)" style={{ marginLeft: 'auto' }} />
                    ) : (
                      <ChevronRight size={14} color="var(--color-text-muted)" style={{ marginLeft: 'auto' }} />
                    )}
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          /* Pterodactyl-style Admin Sidebar */
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            {adminGroups.map((group) => (
              <div key={group.title} style={{ marginBottom: '4px' }}>
                {!sidebarCollapsed && (
                  <div
                    style={{
                      padding: '10px 14px 6px',
                      fontSize: '10.5px',
                      fontWeight: 600,
                      letterSpacing: '0.05em',
                      color: '#64748B',
                      backgroundColor: 'rgba(0, 0, 0, 0.18)',
                    }}
                  >
                    {group.title}
                  </div>
                )}
                {group.items.map((item) => {
                  const isActive = currentTab === item.key;
                  const Icon = item.icon;
                  const label = getLabel(item);
                  const probe = item.probeKey && panelPerms ? panelPerms[item.probeKey] : undefined;
                  const noAppKey = Boolean(item.probeKey && (!activePanel || !activePanel.hasAppKey));
                  const isLockedItem = noAppKey || Boolean(probe && !probe.allowed);
                  const lockReason = noAppKey
                    ? 'Application API key required'
                    : probe && !probe.allowed
                    ? `Unavailable (${probe.statusCode || 'connection failed'} after ${probe.attempts} attempt${probe.attempts > 1 ? 's' : ''}): ${probe.error || 'No access'}`
                    : undefined;

                  return (
                    <button
                      key={item.key}
                      disabled={isLockedItem}
                      onClick={() => {
                        if (!isLockedItem) onSelectTab(item.key);
                      }}
                      title={isLockedItem ? lockReason : sidebarCollapsed ? label : undefined}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: sidebarCollapsed ? '9px 0' : '9px 14px',
                        justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                        border: 'none',
                        borderLeft: isActive ? '3px solid var(--color-primary)' : '3px solid transparent',
                        backgroundColor: isActive ? '#0c1017' : 'transparent',
                        color: isLockedItem ? '#475569' : isActive ? '#FFFFFF' : '#94A3B8',
                        fontWeight: isActive ? 600 : 500,
                        fontSize: '13px',
                        cursor: isLockedItem ? 'not-allowed' : 'pointer',
                        opacity: isLockedItem ? 0.55 : 1,
                        transition: 'background-color 0.12s ease, color 0.12s ease',
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive && !isLockedItem) {
                          e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.04)';
                          e.currentTarget.style.color = '#E2E8F0';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive && !isLockedItem) {
                          e.currentTarget.style.backgroundColor = 'transparent';
                          e.currentTarget.style.color = '#94A3B8';
                        }
                      }}
                    >
                      <Icon size={15} color={isLockedItem ? '#475569' : isActive ? '#FFFFFF' : '#94A3B8'} style={{ flexShrink: 0 }} />
                      {!sidebarCollapsed && (
                        <>
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {label}
                          </span>
                          {isLockedItem && (
                            <Lock size={12} color="#64748B" style={{ marginLeft: 'auto', flexShrink: 0 }} />
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </nav>

      {/* Footer: Back to Client (when in Admin mode) + Collapse Toggle */}
      <div
        style={{
          padding: '8px',
          borderTop: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: sidebarCollapsed ? 'center' : sidebarMode === 'admin' ? 'space-between' : 'flex-end',
          gap: '6px',
        }}
      >
        {sidebarMode === 'admin' && (
          <button
            onClick={() => {
              setSidebarMode('client');
              onSelectTab('dashboard');
            }}
            title="Quay lại Client"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: sidebarCollapsed ? '6px' : '6px 10px',
              borderRadius: '4px',
              border: '1px solid var(--color-border)',
              backgroundColor: 'rgba(255, 255, 255, 0.05)',
              color: '#E2E8F0',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
            }}
          >
            <ArrowLeft size={14} />
            {!sidebarCollapsed && <span>{t('admin.backToClient')}</span>}
          </button>
        )}

        <button
          onClick={toggleSidebar}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-text-muted)',
            cursor: 'pointer',
            padding: '6px',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--color-text)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-text-muted)')}
        >
          {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </aside>
  );
};
