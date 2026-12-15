import React from 'react';
import { createPortal } from 'react-dom';
import logo from '../../assets/images/logo-universal.png';
import { APP_CONFIG } from '../../config/version';

interface SplashScreenProps {
  visible: boolean;
  progress: number;
  statusText: string;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  visible,
  progress,
  statusText,
}) => {
  if (!visible) return null;

  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        backgroundColor: 'var(--color-console-bg)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        userSelect: 'none',
        transition: 'opacity 0.25s ease',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '340px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '16px',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '12px',
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-sm)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '12px',
          }}
        >
          <img src={logo} alt="SynoraDesk" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <h1 style={{ fontSize: '20px', fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>
              SynoraDesk
            </h1>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 500,
                fontFamily: 'var(--font-mono)',
                padding: '2px 8px',
                borderRadius: '4px',
                backgroundColor: 'var(--color-surface-hover)',
                color: 'var(--color-text-secondary)',
                border: '1px solid var(--color-border)',
              }}
            >
              v{APP_CONFIG.version}
            </span>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '8px' }}>
            {statusText}
          </p>
        </div>

        {/* Progress Bar */}
        <div style={{ width: '100%' }}>
          <div
            style={{
              width: '100%',
              height: '4px',
              borderRadius: '4px',
              backgroundColor: 'var(--color-surface-hover)',
              border: '1px solid var(--color-border)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                borderRadius: '4px',
                backgroundColor: 'var(--color-primary)',
                transform: `scaleX(${clamped / 100})`,
                transformOrigin: 'left',
                transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: '8px',
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--color-text-muted)',
            }}
          >
            <span>Đang khởi động</span>
            <span>{clamped}%</span>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
