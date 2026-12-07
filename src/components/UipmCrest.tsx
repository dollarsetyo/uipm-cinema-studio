import React from 'react';

interface UipmCrestProps {
  className?: string;
}

export const UipmCrest: React.FC<UipmCrestProps> = ({ className = 'w-9 h-9' }) => {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="24" cy="24" r="21.5" stroke="url(#uipmGold)" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="17.5" stroke="url(#uipmGold)" strokeWidth="0.75" strokeOpacity="0.45" />
      {/* Film Gate Aperture */}
      <rect x="13" y="15.5" width="22" height="17" rx="1.5" stroke="url(#uipmGold)" strokeWidth="1.4" />
      {/* Sprocket / Lens Axis */}
      <circle cx="24" cy="24" r="5.5" stroke="url(#uipmGold)" strokeWidth="1.4" />
      <circle cx="24" cy="24" r="1.8" fill="#E8C96D" />
      {/* Crown / Crest Notches */}
      <path d="M24 5.5V9.5M24 38.5V42.5M5.5 24H9.5M38.5 24H42.5" stroke="url(#uipmGold)" strokeWidth="1.2" strokeLinecap="round" />
      <defs>
        <linearGradient id="uipmGold" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F3DC8A" />
          <stop offset="50%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#9E7D1B" />
        </linearGradient>
      </defs>
    </svg>
  );
};
