import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Sparkles,
  CheckCircle2,
  Download,
  ExternalLink,
  X,
  RefreshCw,
  GitBranch,
  Calendar,
  FileDown,
  AlertCircle,
  SkipForward,
  Bell,
  PackageCheck,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { APP_CONFIG } from '../../config/version';
import { MarkdownView } from './MarkdownView';
import { EventsOn } from '../../../wailsjs/runtime/runtime';

export interface ReleaseAsset {
  name: string;
  size: number;
  downloadUrl: string;
  downloadCount: number;
}

export interface ReleaseInfo {
  tagName: string;
  name: string;
  body: string;
  prerelease: boolean;
  publishedAt: string;
  htmlUrl: string;
  hasUpdate: boolean;
  currentVersion: string;
  assets: ReleaseAsset[];
}

interface UpdateProgress {
  stage: 'downloading' | 'verifying' | 'installing' | 'error';
  assetName: string;
  downloaded: number;
  total: number;
  percent: number;
  message?: string;
}

interface UpdateCheckerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialRelease?: ReleaseInfo | null;
  isAutoPrompt?: boolean;
}

export const UpdateCheckerModal: React.FC<UpdateCheckerModalProps> = ({
  isOpen,
  onClose,
  initialRelease = null,
  isAutoPrompt = false,
}) => {
  const { t } = useI18n();
  const [channel, setChannel] = useState<'stable' | 'prerelease'>('stable');
  const [checking, setChecking] = useState(false);
  const [releaseInfo, setReleaseInfo] = useState<ReleaseInfo | null>(initialRelease);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [skippedTag, setSkippedTag] = useState<string>('');
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState<boolean>(true);
  const [installing, setInstalling] = useState(false);
  const [installProgress, setInstallProgress] = useState<UpdateProgress | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  const loadPreferences = async () => {
    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      if (app?.GetSkippedUpdateVersion) {
        const skipped = await app.GetSkippedUpdateVersion();
        setSkippedTag(skipped || '');
      }
      if (app?.GetAutoUpdateEnabled) {
        const enabled = await app.GetAutoUpdateEnabled();
        setAutoUpdateEnabled(Boolean(enabled));
      }
    } catch {
      // Ignore when outside Wails
    }
  };

  const fetchRelease = async (ch: 'stable' | 'prerelease') => {
    setChecking(true);
    setErrorMsg(null);
    setInstallError(null);
    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      if (app?.CheckGitHubUpdates) {
        const info = await app.CheckGitHubUpdates(ch === 'prerelease');
        setReleaseInfo(info);
      } else {
        throw new Error('Chức năng kiểm tra cập nhật chỉ hoạt động trong ứng dụng máy tính Wails.');
      }
    } catch (e: any) {
      console.error('Failed to check updates:', e);
      setReleaseInfo(null);
      setErrorMsg(e?.message || 'Không thể lấy thông tin phiên bản từ máy chủ GitHub.');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadPreferences();
    if (initialRelease && channel === (initialRelease.prerelease ? 'prerelease' : 'stable')) {
      setReleaseInfo(initialRelease);
      setErrorMsg(null);
      setInstallError(null);
    } else {
      fetchRelease(channel);
    }
  }, [isOpen, channel, initialRelease]);

  useEffect(() => {
    if (!isOpen) return;
    let unsub: (() => void) | undefined;
    try {
      unsub = EventsOn('updater:progress', (payload: UpdateProgress) => {
        setInstallProgress(payload);
        if (payload?.stage === 'error') {
          setInstallError(payload.message || 'Cài đặt cập nhật thất bại.');
          setInstalling(false);
        }
      });
    } catch {
      // Ignore outside Wails
    }
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [isOpen]);

  // Pick recommended installer: prefer .msi, fallback to .exe
  const recommendedAsset = useMemo(() => {
    const assets = releaseInfo?.assets || [];
    const msi = assets.find((a) => a.name.toLowerCase().endsWith('.msi'));
    if (msi) return msi;
    const exe = assets.find((a) => a.name.toLowerCase().endsWith('.exe'));
    return exe || null;
  }, [releaseInfo]);

  if (!isOpen) return null;

  const currentVersion = releaseInfo?.currentVersion || APP_CONFIG.version;
  const hasUpdate = releaseInfo?.hasUpdate || false;
  const isThisVersionSkipped = Boolean(releaseInfo?.tagName && skippedTag === releaseInfo.tagName);

  const formatFileSize = (bytes: number) => {
    if (!bytes || bytes <= 0) return '0 B';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${(bytes / 1024).toFixed(0)} KB`;
  };

  const handleOpenReleaseUrl = (url?: string) => {
    const targetUrl = url || releaseInfo?.htmlUrl || `${APP_CONFIG.githubUrl}/releases`;
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
    } catch {
      return;
    }
    // @ts-ignore
    const runtime = window.runtime;
    if (runtime?.BrowserOpenURL) {
      runtime.BrowserOpenURL(targetUrl);
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleInstallAsset = async (asset: ReleaseAsset) => {
    if (installing) return;
    setInstalling(true);
    setInstallError(null);
    setInstallProgress({
      stage: 'downloading',
      assetName: asset.name,
      downloaded: 0,
      total: asset.size || 0,
      percent: 0,
      message: 'Đang chuẩn bị tải xuống...',
    });

    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      if (!app?.DownloadAndInstallUpdate) {
        throw new Error('Không tìm thấy mô-đun cài đặt cập nhật.');
      }
      await app.DownloadAndInstallUpdate(asset.downloadUrl, asset.name);
    } catch (e: any) {
      setInstallError(e?.message || 'Không thể tải và cài đặt bản cập nhật.');
      setInstalling(false);
    }
  };

  const handleSkipVersion = async () => {
    if (!releaseInfo?.tagName) return;
    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      const nextTag = isThisVersionSkipped ? '' : releaseInfo.tagName;
      if (app?.SetSkippedUpdateVersion) {
        await app.SetSkippedUpdateVersion(nextTag);
      }
      setSkippedTag(nextTag);
      if (nextTag) {
        onClose();
      }
    } catch {
      // Ignore error
    }
  };

  const handleToggleAutoUpdate = async () => {
    const next = !autoUpdateEnabled;
    setAutoUpdateEnabled(next);
    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      if (app?.SetAutoUpdateEnabled) {
        await app.SetAutoUpdateEnabled(next);
      }
    } catch {
      // Ignore error
    }
  };

  const isInstallableAsset = (name: string) => {
    const lower = name.toLowerCase();
    return lower.endsWith('.msi') || lower.endsWith('.exe');
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !installing) onClose();
      }}
    >
      <div
        className="glass-panel anim-modal-in"
        style={{
          width: '100%',
          maxWidth: '580px',
          maxHeight: '90vh',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'var(--color-surface-elevated)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                backgroundColor: 'var(--color-primary-muted)',
                color: 'var(--color-primary-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Sparkles size={17} />
            </div>
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
                {isAutoPrompt
                  ? 'Có bản cập nhật mới cho SynoraDesk'
                  : t('updates.title') || 'Kiểm tra bản cập nhật'}
              </h3>
              <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', margin: '2px 0 0' }}>
                GitHub Releases Auto-Updater ({APP_CONFIG.repo})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={installing}
            className="btn-interactive"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-text-muted)',
              cursor: installing ? 'not-allowed' : 'pointer',
              padding: '4px',
              opacity: installing ? 0.4 : 1,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Channel & Auto-Update Controls */}
        <div
          style={{
            padding: '10px 20px',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            backgroundColor: 'var(--color-surface-hover)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <GitBranch size={13} color="var(--color-text-secondary)" />
            <button
              type="button"
              disabled={installing}
              onClick={() => setChannel('stable')}
              className="btn-interactive"
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: channel === 'stable' ? 600 : 400,
                backgroundColor: channel === 'stable' ? 'var(--color-primary-muted)' : 'transparent',
                border: `1px solid ${channel === 'stable' ? 'var(--color-primary)' : 'var(--color-border)'}`,
                color: channel === 'stable' ? 'var(--color-primary-light)' : 'var(--color-text-muted)',
                cursor: installing ? 'not-allowed' : 'pointer',
              }}
            >
              Chính thức (Stable)
            </button>
            <button
              type="button"
              disabled={installing}
              onClick={() => setChannel('prerelease')}
              className="btn-interactive"
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: channel === 'prerelease' ? 600 : 400,
                backgroundColor: channel === 'prerelease' ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
                border: `1px solid ${channel === 'prerelease' ? 'var(--color-warning)' : 'var(--color-border)'}`,
                color: channel === 'prerelease' ? 'var(--color-warning)' : 'var(--color-text-muted)',
                cursor: installing ? 'not-allowed' : 'pointer',
              }}
            >
              Beta / Pre-release
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleAutoUpdate}
            title="Tự động kiểm tra bản cập nhật mới khi mở ứng dụng (luôn hỏi trước khi cài đặt)"
            className="btn-interactive"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 9px',
              borderRadius: '6px',
              fontSize: '11px',
              fontWeight: 500,
              backgroundColor: autoUpdateEnabled ? 'rgba(34, 197, 94, 0.12)' : 'transparent',
              border: `1px solid ${autoUpdateEnabled ? 'rgba(34, 197, 94, 0.35)' : 'var(--color-border)'}`,
              color: autoUpdateEnabled ? 'var(--color-success)' : 'var(--color-text-muted)',
              cursor: 'pointer',
            }}
          >
            <Bell size={11} />
            <span>Auto-check: {autoUpdateEnabled ? 'Bật' : 'Tắt'}</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          className="custom-scrollbar"
          style={{
            padding: '18px 20px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {/* Status Banner */}
          <div
            style={{
              backgroundColor: 'var(--color-surface-hover)',
              border: `1px solid ${hasUpdate ? 'var(--color-primary)' : 'var(--color-border)'}`,
              borderRadius: '10px',
              padding: '14px 16px',
              textAlign: 'center',
            }}
          >
            {checking ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                <RefreshCw size={26} className="spin-icon" color="var(--color-primary-light)" />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>
                  {t('updates.checking') || 'Đang kết nối GitHub và kiểm tra phiên bản mới...'}
                </span>
              </div>
            ) : errorMsg ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                <AlertCircle size={26} color="var(--color-warning)" />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>
                  {errorMsg}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                  Bạn vẫn có thể tiếp tục sử dụng phiên bản <strong>v{currentVersion}</strong> bình thường.
                </span>
              </div>
            ) : hasUpdate ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                <PackageCheck size={30} color="var(--color-primary-light)" />
                <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>
                  {t('updates.newVersionAvailable') || 'Đã có phiên bản mới!'} ({releaseInfo?.tagName})
                </span>
                <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                  Hiện tại: <strong>v{currentVersion}</strong> → Mới nhất: <strong style={{ color: 'var(--color-primary-light)' }}>{releaseInfo?.tagName}</strong>
                </span>
                {isThisVersionSkipped && (
                  <span
                    style={{
                      marginTop: '2px',
                      fontSize: '10.5px',
                      padding: '2px 8px',
                      borderRadius: '9999px',
                      backgroundColor: 'var(--color-warning-bg)',
                      color: 'var(--color-warning)',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                    }}
                  >
                    Bạn đã chọn bỏ qua thông báo tự động cho phiên bản này
                  </span>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={30} color="var(--color-success)" />
                <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-text)' }}>
                  {t('updates.upToDate') || 'Bạn đang ở phiên bản mới nhất!'}
                </span>
                <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                  Phiên bản hiện hành: <strong>v{currentVersion}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Live Download & Install Progress */}
          {(installing || installProgress) && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                backgroundColor: installError ? 'var(--color-error-bg)' : 'var(--color-primary-muted)',
                border: `1px solid ${installError ? 'rgba(239, 68, 68, 0.35)' : 'var(--color-primary-glow)'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
                <span style={{ fontWeight: 600, color: installError ? 'var(--color-error)' : 'var(--color-text)' }}>
                  {installError
                    ? `Lỗi cập nhật: ${installError}`
                    : installProgress?.stage === 'installing'
                    ? 'Đang mở trình cài đặt & đóng ứng dụng...'
                    : `Đang tải ${installProgress?.assetName || ''}...`}
                </span>
                {!installError && installProgress && (
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--color-primary-light)', fontWeight: 600 }}>
                    {installProgress.percent}%
                  </span>
                )}
              </div>

              {!installError && (
                <>
                  <div
                    style={{
                      width: '100%',
                      height: '6px',
                      borderRadius: '9999px',
                      backgroundColor: 'rgba(0, 0, 0, 0.25)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${installProgress?.percent ?? 0}%`,
                        height: '100%',
                        backgroundColor: 'var(--color-primary-light)',
                        borderRadius: '9999px',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                  {installProgress && installProgress.total > 0 && (
                    <div style={{ fontSize: '10.5px', fontFamily: 'var(--font-mono)', color: 'var(--color-text-muted)', textAlign: 'right' }}>
                      {formatFileSize(installProgress.downloaded)} / {formatFileSize(installProgress.total)}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Release Information Card with Markdown Notes */}
          {releaseInfo && !checking && (
            <div
              style={{
                backgroundColor: 'var(--color-bg)',
                border: '1px solid var(--color-border)',
                borderRadius: '10px',
                padding: '14px 16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text)' }}>
                    {releaseInfo.name || releaseInfo.tagName}
                  </div>
                  {releaseInfo.publishedAt && (
                    <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                      <Calendar size={11} /> {new Date(releaseInfo.publishedAt).toLocaleDateString()}
                    </div>
                  )}
                </div>

                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '10px',
                    backgroundColor: releaseInfo.prerelease ? 'rgba(245, 158, 11, 0.15)' : 'rgba(34, 197, 94, 0.15)',
                    color: releaseInfo.prerelease ? 'var(--color-warning)' : 'var(--color-success)',
                    border: `1px solid ${releaseInfo.prerelease ? 'rgba(245, 158, 11, 0.3)' : 'rgba(34, 197, 94, 0.3)'}`,
                  }}
                >
                  {releaseInfo.prerelease ? 'Thử nghiệm (Pre-release)' : 'Chính thức (Stable)'}
                </span>
              </div>

              {/* Release Notes Markdown Body */}
              <div>
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '6px' }}>
                  Nhật ký phát hành (Release Notes):
                </div>
                <div
                  className="custom-scrollbar"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-border-subtle)',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    maxHeight: '220px',
                    overflowY: 'auto',
                    wordBreak: 'break-word',
                  }}
                >
                  {releaseInfo.body ? (
                    <MarkdownView content={releaseInfo.body} />
                  ) : (
                    <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                      Không có mô tả chi tiết cho bản phát hành này.
                    </span>
                  )}
                </div>
              </div>

              {/* Download Assets list */}
              {releaseInfo.assets && releaseInfo.assets.length > 0 && (
                <div style={{ marginTop: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '6px' }}>
                    Gói cài đặt ({releaseInfo.assets.length}):
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {releaseInfo.assets.map((as, idx) => {
                      const canInstall = isInstallableAsset(as.name);
                      const isRec = recommendedAsset?.name === as.name;
                      return (
                        <div
                          key={idx}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '7px 10px',
                            borderRadius: '7px',
                            backgroundColor: 'var(--color-surface)',
                            border: `1px solid ${isRec ? 'var(--color-primary-glow)' : 'var(--color-border)'}`,
                            fontSize: '11.5px',
                            gap: '8px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', flex: 1 }}>
                            <FileDown size={13} color="var(--color-primary-light)" style={{ flexShrink: 0 }} />
                            <span style={{ color: 'var(--color-text)', fontWeight: 500, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                              {as.name}
                            </span>
                            {isRec && (
                              <span
                                style={{
                                  fontSize: '9.5px',
                                  fontWeight: 600,
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'var(--color-primary-muted)',
                                  color: 'var(--color-primary-light)',
                                  flexShrink: 0,
                                }}
                              >
                                Khuyên dùng
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                            <span style={{ color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', fontSize: '10.5px' }}>
                              {formatFileSize(as.size)}
                            </span>
                            {canInstall && (
                              <button
                                type="button"
                                disabled={installing}
                                onClick={() => handleInstallAsset(as)}
                                className="btn-interactive"
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '5px',
                                  border: '1px solid var(--color-primary)',
                                  backgroundColor: 'var(--color-primary-muted)',
                                  color: 'var(--color-primary-light)',
                                  fontSize: '10.5px',
                                  fontWeight: 600,
                                  cursor: installing ? 'not-allowed' : 'pointer',
                                }}
                              >
                                Cài đặt
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenReleaseUrl(as.downloadUrl)}
                              title="Tải qua trình duyệt"
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--color-text-muted)',
                                cursor: 'pointer',
                                padding: '2px',
                                display: 'inline-flex',
                              }}
                            >
                              <ExternalLink size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid var(--color-border)',
            backgroundColor: 'var(--color-surface-elevated)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              onClick={() => fetchRelease(channel)}
              disabled={checking || installing}
              className="btn-interactive"
              style={{
                padding: '7px 12px',
                borderRadius: '8px',
                backgroundColor: 'var(--color-surface-hover)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontSize: '12px',
                fontWeight: 500,
                cursor: checking || installing ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <RefreshCw size={13} className={checking ? 'spin-icon' : ''} />
              <span>{checking ? 'Đang kiểm tra...' : 'Kiểm tra lại'}</span>
            </button>

            {hasUpdate && releaseInfo?.tagName && (
              <button
                type="button"
                onClick={handleSkipVersion}
                disabled={installing}
                className="btn-interactive"
                style={{
                  padding: '7px 11px',
                  borderRadius: '8px',
                  backgroundColor: 'transparent',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text-secondary)',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: installing ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <SkipForward size={13} />
                <span>{isThisVersionSkipped ? 'Bỏ ẩn bản này' : 'Bỏ qua bản cập nhật này'}</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {hasUpdate && recommendedAsset ? (
              <button
                type="button"
                disabled={installing}
                onClick={() => handleInstallAsset(recommendedAsset)}
                className="btn-interactive"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-primary)',
                  border: 'none',
                  color: '#FFFFFF',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: installing ? 'wait' : 'pointer',
                  opacity: installing ? 0.75 : 1,
                }}
              >
                <Download size={13} />
                <span>{installing ? 'Đang cài đặt...' : 'Cài đặt ngay'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenReleaseUrl()}
                className="btn-interactive"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  backgroundColor: hasUpdate ? 'var(--color-primary)' : 'transparent',
                  border: hasUpdate ? 'none' : '1px solid var(--color-border)',
                  color: hasUpdate ? '#FFFFFF' : 'var(--color-text-secondary)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span>{hasUpdate ? 'Tải trên GitHub' : 'Xem trên GitHub'}</span>
                <ExternalLink size={12} />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              disabled={installing}
              className="btn-interactive"
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontSize: '12px',
                cursor: installing ? 'not-allowed' : 'pointer',
                opacity: installing ? 0.5 : 1,
              }}
            >
              {hasUpdate && isAutoPrompt ? 'Để sau' : t('common.close') || 'Đóng'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
