import type { ReactNode } from 'react';

interface IconProps {
  size?: number;
}

function Icon({ size = 22, children }: IconProps & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const HomeIcon = (props: IconProps) => (
  <Icon {...props}><path d="M4 11l8-7 8 7" /><path d="M6 10v9h12v-9" /></Icon>
);
export const PlusIcon = (props: IconProps) => (
  <Icon {...props}><path d="M12 5v14M5 12h14" /></Icon>
);
export const ActivityIcon = (props: IconProps) => (
  <Icon {...props}><path d="M5 6h14M5 12h14M5 18h9" /></Icon>
);
export const PauseIcon = (props: IconProps) => (
  <Icon {...props}><path d="M9 6v12M15 6v12" /></Icon>
);
export const PlayIcon = (props: IconProps) => (
  <Icon {...props}><path d="M8 5.5v13l10-6.5z" /></Icon>
);
export const MicIcon = (props: IconProps) => (
  <Icon {...props}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></Icon>
);
export const CheckIcon = (props: IconProps) => (
  <Icon {...props}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>
);
export const CrossIcon = (props: IconProps) => (
  <Icon {...props}><path d="M6 6l12 12M18 6L6 18" /></Icon>
);
export const SendIcon = (props: IconProps) => (
  <Icon {...props}><path d="M12 19V5M6 11l6-6 6 6" /></Icon>
);
export const SkipIcon = (props: IconProps) => (
  <Icon {...props}><path d="M5 12h14" /></Icon>
);
export const ExternalIcon = (props: IconProps) => (
  <Icon {...props}><path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" /></Icon>
);
