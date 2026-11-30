/** Small line icons. No emoji anywhere in the UI. */
const base = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const CheckIcon = () => (<svg {...base}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>);
export const CrossIcon = () => (<svg {...base}><path d="M6 6l12 12M18 6L6 18" /></svg>);
export const LockIcon = () => (<svg {...base}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>);
export const BulbIcon = () => (<svg {...base}><path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z" /></svg>);
export const ArrowIcon = () => (<svg {...base}><path d="M10 6l6 6-6 6" /></svg>);
export const BackIcon = () => (<svg {...base}><path d="M14 6l-6 6 6 6" /></svg>);
