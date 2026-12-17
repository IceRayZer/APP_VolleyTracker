import type { ReactNode, SVGProps } from 'react';

/** Icônes maison au trait (24 × 24), comme dans les maquettes. */

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function make(paths: ReactNode, displayName: string) {
  const Icon = ({ size = 22, strokeWidth = 2, ...rest }: IconProps) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {paths}
    </svg>
  );
  Icon.displayName = displayName;
  return Icon;
}

export const CoachIcon = make(<path d="M4 5h16v11H9l-5 4z" />, 'CoachIcon');
export const JournalIcon = make(
  <>
    <path d="M6 3h11a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
    <path d="M8 8h7M8 12h7" />
  </>,
  'JournalIcon',
);
export const CalendarIcon = make(
  <>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4M12 13v5M9.5 15.5h5" />
  </>,
  'CalendarIcon',
);
export const SyntheseIcon = make(<path d="M5 20V11M12 20V5M19 20v-6" />, 'SyntheseIcon');
export const ProgrammeIcon = make(
  <>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </>,
  'ProgrammeIcon',
);
export const LibraryIcon = make(
  <>
    <path d="M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2z" />
    <path d="M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z" />
  </>,
  'LibraryIcon',
);
export const SettingsIcon = make(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.56 1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.1 1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1z" />
  </>,
  'SettingsIcon',
);
export const MicIcon = make(
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </>,
  'MicIcon',
);
export const StopIcon = make(<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />, 'StopIcon');
export const TrashIcon = make(
  <>
    <path d="M4 7h16M10 11v6M14 11v6" />
    <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
  </>,
  'TrashIcon',
);
export const BackIcon = make(<path d="M15 6l-6 6 6 6" />, 'BackIcon');
export const ChevronIcon = make(<path d="M9 6l6 6-6 6" />, 'ChevronIcon');
export const CheckIcon = make(<path d="M5 12.5l4.5 4.5L19 7.5" />, 'CheckIcon');
export const OfflineIcon = make(
  <>
    <path d="M2 8.8a15 15 0 0 1 4.2-2.6M9.5 5.2A15 15 0 0 1 22 8.8" />
    <path d="M5 12.5a10 10 0 0 1 3.3-2M13.6 9.8A10 10 0 0 1 19 12.5" />
    <path d="M8.6 16a5 5 0 0 1 6.8 0" />
    <path d="M12 20h.01" />
    <path d="M3 3l18 18" />
  </>,
  'OfflineIcon',
);
export const LockIcon = make(
  <>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
  'LockIcon',
);
export const KeyIcon = make(
  <>
    <circle cx="8" cy="15" r="4" />
    <path d="M10.8 12.2L20 3M16 7l3 3M14 9l2 2" />
  </>,
  'KeyIcon',
);
export const DownloadIcon = make(<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />, 'DownloadIcon');
export const UploadIcon = make(<path d="M12 20V9M7 14l5-5 5 5M5 4h14" />, 'UploadIcon');
export const ShareIcon = make(
  <>
    <path d="M12 3v12M8 7l4-4 4 4" />
    <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </>,
  'ShareIcon',
);
export const AlertIcon = make(
  <>
    <path d="M12 3l10 18H2z" />
    <path d="M12 10v4M12 17.5h.01" />
  </>,
  'AlertIcon',
);
export const InfoIcon = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 7.5h.01" />
  </>,
  'InfoIcon',
);
export const RefreshIcon = make(
  <>
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
    <path d="M4 3v5h5" />
    <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
    <path d="M20 21v-5h-5" />
  </>,
  'RefreshIcon',
);
export const CopyIcon = make(
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h8" />
  </>,
  'CopyIcon',
);
export const ExternalIcon = make(
  <>
    <path d="M14 4h6v6M20 4l-9 9" />
    <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </>,
  'ExternalIcon',
);
export const SparkIcon = make(
  <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
  'SparkIcon',
);

/** Le ballon de l'app (même dessin que l'icône d'installation). */
export function BallMark({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--vt-accent)" strokeWidth="4.5" />
      <g fill="none" stroke="var(--vt-accent)" strokeWidth="4" strokeLinecap="round">
        <path d="M32 32Q23.4 19.7 48.7 12.1" />
        <path d="M32 32Q46.9 30.7 40.9 56.4" />
        <path d="M32 32Q25.7 45.6 6.4 27.5" />
      </g>
    </svg>
  );
}
export const SearchIcon = make(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </>,
  'SearchIcon',
);
export const PencilIcon = make(
  <>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="M13.5 6.5l4 4" />
  </>,
  'PencilIcon',
);
export const TrophyIcon = make(
  <>
    <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
    <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7" />
  </>,
  'TrophyIcon',
);
export const ListIcon = make(<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />, 'ListIcon');
export const EyeIcon = make(
  <>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
  'EyeIcon',
);
export const CrossIcon = make(<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />, 'CrossIcon');
export const PlayIcon = make(<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />, 'PlayIcon');
export const PauseIcon = make(<path d="M8 5v14M16 5v14" />, 'PauseIcon');
export const RotateIcon = make(<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4.5h-4.5" />, 'RotateIcon');
export const CourtIcon = make(<path d="M4 4h16v16H4zM4 12h16M4 9h16" />, 'CourtIcon');
export const FriendsIcon = make(
  <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.3 3.2-5.5 6.5-5.5s5.9 2.2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c1.9.8 3.2 2.6 3.5 5.2" />,
  'FriendsIcon',
);
export const ImageIcon = make(<path d="M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9h.01" />, 'ImageIcon');
export const FigureIcon = make(<path d="M12 4.5a1.8 1.8 0 1 0 0 .01M12 8v6M8 10.5l4-1.5 4 1.5M9.5 21l2.5-7 2.5 7" />, 'FigureIcon');
