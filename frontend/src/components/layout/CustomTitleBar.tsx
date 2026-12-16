import React, { useRef } from 'react';
import {
  Minus,
  Square,
  X,
  Lock,
  Sparkles,
  Folder,
  Server,
  FileCode2,
  Terminal,
  Settings,
  Database,
  Plus,
  ExternalLink,
} from 'lucide-react';
import { WindowMinimise, WindowToggleMaximise, Quit } from '../../../wailsjs/runtime/runtime';
import { OpenDetachedWindow } from '../../../wailsjs/go/main/App';
import { main } from '../../../wailsjs/go/models';
import { useSecurityStore } from '../../stores/securityStore';
import { useWorkspaceStore, WorkspaceTab } from '../../stores/workspaceStore';
import { useI18n } from '../../i18n';
import { APP_CONFIG } from '../../config/version';
import logo from '../../assets/images/logo-universal.png';

interface CustomTitleBarProps {
  onCheckUpdates?: () => void;
  title?: string;
  isDetached?: boolean;
  onClose?: () => void;
}

export const CustomTitleBar: React.FC<CustomTitleBarProps> = ({
  onCheckUpdates,
  title: propTitle,
  isDetached = false,
  onClose,
}) => {
  const { lockType, lockApp } = useSecurityStore();
  const {
    tabs,
    activeTabId,
    setActiveTabId,
    closeTab,
    openTab,
    duplicateHighlightTabId,
  } = useWorkspaceStore();
  const { t } = useI18n();
  const tabListRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const currentTitle = propTitle || (activeTab ? activeTab.title : 'SynoraDesk');

  const getTabIcon = (tab: WorkspaceTab) => {
    switch (tab.iconType) {
      case 'folder':
        return <Folder size={13} color="#EAB308" fill="#EAB308" fillOpacity={0.8} />;
      case 'server':
        return <Server size={13} color="var(--color-primary-light)" />;
      case 'file':
        return <FileCode2 size={13} color="#60A5FA" />;
      case 'terminal':
        return <Terminal size={13} color="#10B981" />;
      case 'settings':
        return <Settings size={13} color="#9CA3AF" />;
      case 'database':
        return <Database size={13} color="#F97316" />;
      default:
        return <Folder size={13} color="#EAB308" />;
    }
  };

  const handleDetachTab = async (e: React.MouseEvent, tab: WorkspaceTab) => {
    e.stopPropagation();
    try {
      await OpenDetachedWindow(
        new main.DetachedWindowConfig({
          isDetached: true,
          type: tab.type,
          server: tab.serverIdentifier || '',
          subtab: tab.serverSubTab || 'ide',
          filePath: tab.filePath || '',
          title: tab.title,
        })
      );
    } catch (err) {
      console.error('Failed to detach tab:', err);
    }
  };

  const handleNewTab = (e: React.MouseEvent) => {
    e.stopPropagation();
    openTab(
      {
        title: 'SynoraDesk',
        iconType: 'folder',
        type: 'dashboard',
      },
      true
    );
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (tabListRef.current) {
      tabListRef.current.scrollLeft += e.deltaY;
    }
  };

  const barHeight = isDetached ? '32px' : '36px';

  return (
    <div
      className="wails-drag glass-panel"
      style={{
        height: barHeight,
        width: '100%',
        backgroundColor: 'var(--color-bg)',
        borderBottom: '1px solid var(--color-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        userSelect: 'none',
        position: 'relative',
        zIndex: 50,
        paddingLeft: '10px',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        flexShrink: 0,
      }}
    >
      {/* Left: Compact Branding Logo */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '7px',
          flexShrink: 0,
          paddingRight: isDetached ? '8px' : '10px',
        }}
      >
        <img
          src={logo}
          alt="SynoraDesk"
          style={{ width: '18px', height: '18px', objectFit: 'cover', borderRadius: '4px' }}
        />
        {isDetached ? (
          <>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text)', letterSpacing: '-0.01em' }}>
              SynoraDesk
            </span>
            <span
              style={{
                fontSize: '9px',
                fontWeight: 600,
                padding: '1px 5px',
                borderRadius: '4px',
                backgroundColor: 'rgba(99, 102, 241, 0.15)',
                color: '#818CF8',
                letterSpacing: '0.02em',
              }}
            >
              {t('common.detachedBadge') || 'Cửa sổ phụ'}
            </span>
          </>
        ) : (
          <span
            title={`SynoraDesk v${APP_CONFIG.version}`}
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--color-text-secondary)',
              letterSpacing: '-0.01em',
            }}
          >
            v{APP_CONFIG.version}
          </span>
        )}
      </div>

      {/* Middle: Unified Chrome/VS Code-style Workspace Tabs (Main Window) or Title (Detached) */}
      {isDetached ? (
        <div
          style={{
            flex: 1,
            textAlign: 'center',
            fontSize: '11px',
            fontWeight: 500,
            color: 'var(--color-text-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            padding: '0 16px',
          }}
        >
          {currentTitle}
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            display: 'flex',
            alignItems: 'flex-end',
            gap: '3px',
            overflow: 'hidden',
          }}
        >
          <div
            ref={tabListRef}
            onWheel={handleWheel}
            className="tabbar-scroll-container"
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: '2px',
              height: '32px',
              overflowX: 'auto',
              overflowY: 'hidden',
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              flexShrink: 1,
              minWidth: 0,
            }}
          >
            {tabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              const isHighlighted = tab.id === duplicateHighlightTabId;

              return (
                <div
                  key={tab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  className="wails-no-drag"
                  title={
                    isHighlighted
                      ? t('common.tabAlreadyOpen') || 'Đã chuyển đến tab đang mở'
                      : tab.title
                  }
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    height: '30px',
                    padding: '0 8px 0 9px',
                    borderRadius: '7px 7px 0 0',
                    backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
                    color: isActive ? 'var(--color-text)' : 'var(--color-text-secondary)',
                    borderTop: isHighlighted
                      ? '2px solid #22C55E'
                      : isActive
                      ? '2px solid var(--color-primary)'
                      : '2px solid transparent',
                    borderLeft: isActive || isHighlighted ? '1px solid var(--color-border)' : '1px solid transparent',
                    borderRight: isActive || isHighlighted ? '1px solid var(--color-border)' : '1px solid transparent',
                    borderBottom: isActive ? '1px solid var(--color-surface)' : 'none',
                    boxShadow: isHighlighted ? '0 0 10px rgba(34, 197, 94, 0.5)' : 'none',
                    cursor: 'pointer',
                    fontSize: '11.5px',
                    fontWeight: isActive ? 600 : 500,
                    transition: 'background-color 0.14s ease, color 0.14s ease',
                    maxWidth: '200px',
                    minWidth: '96px',
                    position: 'relative',
                    marginBottom: '-1px',
                    flexShrink: 0,
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.04)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                    {getTabIcon(tab)}
                  </div>
                  <span
                    style={{
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {tab.title}
                  </span>
                  {tab.isDirty && (
                    <div
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--color-warning)',
                        flexShrink: 0,
                      }}
                      title={t('workspace.unsavedChanges')}
                    />
                  )}
                  <button
                    onClick={(e) => handleDetachTab(e, tab)}
                    title={t('workspace.detachTab')}
                    className="wails-no-drag"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '17px',
                      height: '17px',
                      borderRadius: '4px',
                      background: 'none',
                      border: 'none',
                      color: 'inherit',
                      cursor: 'pointer',
                      opacity: isActive ? 0.7 : 0.4,
                      padding: 0,
                      flexShrink: 0,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.opacity = '1';
                      e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.opacity = isActive ? '0.7' : '0.4';
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <ExternalLink size={10} />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    title={t('workspace.closeTab')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '17px',
                      height: '17px',
                      borderRadius: '4px',
                      background: 'none',
                      border: 'none',
                      color: 'inherit',
                      cursor: 'pointer',
                      opacity: isActive ? 0.7 : 0.4,
                      padding: 0,
                      flexShrink: 0,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.opacity = '1';
                      e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.opacity = isActive ? '0.7' : '0.4';
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Add New Tab Button (+) */}
          <button
            onClick={handleNewTab}
            className="wails-no-drag"
            title={t('workspace.newTab')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '24px',
              height: '24px',
              borderRadius: '6px',
              background: 'none',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              marginBottom: '4px',
              flexShrink: 0,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
              e.currentTarget.style.color = 'var(--color-text)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = 'var(--color-text-secondary)';
            }}
          >
            <Plus size={14} />
          </button>

          {/* Draggable empty region */}
          <div style={{ flex: 1, minWidth: '24px', height: '100%' }} />
        </div>
      )}

      {/* Right: Quick Actions & Windows Controls */}
      <div style={{ display: 'flex', alignItems: 'center', height: '100%', flexShrink: 0 }}>
        {!isDetached && onCheckUpdates && (
          <button
            onClick={onCheckUpdates}
            className="wails-no-drag btn-interactive"
            title={t('titlebar.checkUpdates') || 'Kiểm tra cập nhật'}
            style={{
              height: barHeight,
              padding: '0 9px',
              background: 'none',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)';
              e.currentTarget.style.color = 'var(--color-primary-light)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = 'var(--color-text-secondary)';
            }}
          >
            <Sparkles size={13} color="var(--color-primary-light)" />
          </button>
        )}

        {!isDetached && lockType !== 'none' && (
          <button
            onClick={lockApp}
            className="wails-no-drag btn-interactive"
            title={t('titlebar.quickLock') || 'Khóa ứng dụng ngay lập tức'}
            style={{
              height: barHeight,
              padding: '0 10px',
              background: 'none',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.12)';
              e.currentTarget.style.color = 'var(--color-error)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = 'var(--color-text-secondary)';
            }}
          >
            <Lock size={13} />
          </button>
        )}

        <button
          onClick={() => WindowMinimise()}
          className="wails-no-drag"
          title={t('titlebar.minimize') || 'Thu nhỏ'}
          style={{
            width: '42px',
            height: barHeight,
            background: 'none',
            border: 'none',
            color: 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'background-color 0.12s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <Minus size={13} />
        </button>

        <button
          onClick={() => WindowToggleMaximise()}
          className="wails-no-drag"
          title={t('titlebar.maximize') || 'Phóng to'}
          style={{
            width: '42px',
            height: barHeight,
            background: 'none',
            border: 'none',
            color: 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'background-color 0.12s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <Square size={11} />
        </button>

        <button
          onClick={onClose ? onClose : () => Quit()}
          className="wails-no-drag"
          title={t('titlebar.close') || 'Đóng'}
          style={{
            width: '44px',
            height: barHeight,
            background: 'none',
            border: 'none',
            color: 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'background-color 0.12s ease, color 0.12s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = '#E81123';
            e.currentTarget.style.color = '#FFFFFF';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.color = 'var(--color-text-secondary)';
          }}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
