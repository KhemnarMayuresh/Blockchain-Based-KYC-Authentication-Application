import React from 'react';
import brandLogoImg from '../assets/brand-logo.jpg';
import metamaskSvg from '../assets/icons/Metamask-Icon--Streamline-Svg-Logos.svg';
import lockGoldSvg from '../assets/icons/lock-svgrepo-com (1).svg';
import userSvg from '../assets/icons/user-1-svgrepo-com.svg';
import keySvg from '../assets/icons/key-lock-locked-security-protect-safe-svgrepo-com.svg';
import dashboardSvg from '../assets/icons/dashboard-svgrepo-com.svg';
import documentSvg from '../assets/icons/document-svgrepo-com.svg';
import historySvg from '../assets/icons/history-svgrepo-com.svg';
import addSvg from '../assets/icons/add-svgrepo-com.svg';
import powerSvg from '../assets/icons/turn-off-turn-on-power-off-on-shut-down-svgrepo-com.svg';
import pendingSvg from '../assets/icons/pending-approval-svgrepo-com.svg';
import walletSvg from '../assets/icons/wallet-svgrepo-com.svg';
import verifySvg from '../assets/icons/verify-svgrepo-com.svg';

function MaskedSvgIcon({ src, size = 18, className = '' }) {
  return (
    <span
      className={className}
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        flexShrink: 0,
        backgroundColor: 'currentColor',
        WebkitMaskImage: `url("${src}")`,
        maskImage: `url("${src}")`,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
      }}
    />
  );
}

export function BrandShieldIcon({ size = 34 }) {
  return (
    <img
      src={brandLogoImg}
      alt="KYC Authentication"
      width={size}
      height={size}
      style={{
        display: 'inline-block',
        objectFit: 'cover',
        borderRadius: '50%',
        mixBlendMode: 'lighten',
        filter: 'drop-shadow(0 0 8px rgba(56, 189, 248, 0.55))',
        flexShrink: 0,
      }}
    />
  );
}

export function MetaMaskIcon({ size = 20, className = '' }) {
  return (
    <img
      src={metamaskSvg}
      alt="MetaMask"
      width={size}
      height={size}
      className={className}
      style={{ display: 'inline-block', objectFit: 'contain', flexShrink: 0 }}
    />
  );
}

export function LockIcon({ size = 16, className = '' }) {
  return (
    <img
      src={lockGoldSvg}
      alt=""
      width={size}
      height={size}
      className={className}
      style={{ display: 'inline-block', objectFit: 'contain', flexShrink: 0 }}
    />
  );
}

export function LockOutlineIcon({ size = 16, className = '' }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function UserIcon({ size = 16, className = '' }) {
  return <MaskedSvgIcon src={userSvg} size={size} className={className} />;
}

export function WalletIcon({ size = 18, className = '' }) {
  return <MaskedSvgIcon src={walletSvg} size={size} className={className} />;
}

export function ShieldCheckIcon({ size = 16, className = '' }) {
  return <MaskedSvgIcon src={verifySvg} size={size} className={className} />;
}

export function KeyIcon({ size = 16, className = '' }) {
  return <MaskedSvgIcon src={keySvg} size={size} className={className} />;
}

export function DocumentIcon({ size = 18, className = '' }) {
  return <MaskedSvgIcon src={documentSvg} size={size} className={className} />;
}

export function DashboardIcon({ size = 18, className = '' }) {
  return <MaskedSvgIcon src={dashboardSvg} size={size} className={className} />;
}

export function ClockHistoryIcon({ size = 18, className = '' }) {
  return <MaskedSvgIcon src={historySvg} size={size} className={className} />;
}

export function RequestAccessIcon({ size = 18, className = '' }) {
  return <MaskedSvgIcon src={pendingSvg} size={size} className={className} />;
}

export function PlusIcon({ size = 18, className = '' }) {
  return <MaskedSvgIcon src={addSvg} size={size} className={className} />;
}

export function PowerIcon({ size = 15, className = '' }) {
  return <MaskedSvgIcon src={powerSvg} size={size} className={className} />;
}

export function ArrowLeftIcon({ size = 15, className = '' }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  );
}
