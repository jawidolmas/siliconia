/** Line icons for the landing page. No emoji anywhere in the UI. */
const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const Mark = () => (
  <svg width="22" height="22" viewBox="0 0 32 32" {...line} strokeWidth={2}>
    <rect x="8" y="8" width="16" height="16" rx="3.5" />
    <path d="M13 8V4M19 8V4M13 28v-4M19 28v-4M8 13H4M8 19H4M28 13h-4M28 19h-4" />
  </svg>
);
export const CpuIcon = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" {...line}>
    <rect x="9" y="9" width="14" height="14" rx="3" />
    <rect x="13" y="13" width="6" height="6" rx="1" />
    <path d="M13 9V5M19 9V5M13 27v-4M19 27v-4M9 13H5M9 19H5M27 13h-4M27 19h-4" />
  </svg>
);
export const CacheIcon = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" {...line}>
    <rect x="5" y="6" width="22" height="20" rx="3" />
    <path d="M5 13h22M5 19.5h22M13 6v20" />
  </svg>
);
export const RamIcon = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" {...line}>
    <rect x="4" y="9" width="24" height="12" rx="2.5" />
    <path d="M9 13v4M14 13v4M19 13v4M24 13v4M8 21v4M13 21v4M19 21v4M24 21v4" />
  </svg>
);