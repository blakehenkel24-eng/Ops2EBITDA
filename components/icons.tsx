/**
 * The site's icon set: Phosphor at light weight.
 *
 * Exports keep the names the components already used, so swapping the
 * library is an import-path change. Uses Phosphor's SSR entry, which works
 * in server and client components alike. `strokeWidth` from the old set is
 * accepted and ignored: Phosphor icons are filled shapes, and the weight
 * carries the stroke.
 */
import type { ComponentType } from "react";
import type React from "react";
import type { IconProps as PhosphorProps, IconWeight } from "@phosphor-icons/react";
import {
  ArrowCounterClockwise,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  ArrowUp as PhArrowUp,
  ArrowsOut,
  Bank,
  BookOpen as PhBookOpen,
  Briefcase,
  Buildings,
  CaretDown,
  ChatText,
  Check as PhCheck,
  CircleNotch,
  ClockCounterClockwise,
  CloudArrowUp,
  Compass,
  Copy as PhCopy,
  Database as PhDatabase,
  DotsThree,
  Factory as PhFactory,
  FileArrowDown,
  FileMagnifyingGlass,
  FileText as PhFileText,
  List,
  ListMagnifyingGlass,
  MagnifyingGlass,
  NotePencil,
  Path,
  PencilSimple,
  PushPin,
  Pulse,
  SealCheck,
  ShieldCheck as PhShieldCheck,
  SidebarSimple,
  ThumbsDown as PhThumbsDown,
  ThumbsUp as PhThumbsUp,
  Trash,
  UploadSimple,
  WarningCircle,
  X as PhX,
} from "@phosphor-icons/react/dist/ssr";

export type IconProps = Omit<PhosphorProps, "weight"> & {
  weight?: IconWeight;
  /** Accepted for compatibility with the previous icon set; Phosphor ignores stroke width. */
  strokeWidth?: number | string;
};

function light(Icon: ComponentType<PhosphorProps>) {
  function SiteIcon({ weight = "light", strokeWidth, ...props }: IconProps) {
    void strokeWidth;
    return <Icon weight={weight} {...props} />;
  }
  return SiteIcon;
}

// Arrows and controls
export const ArrowLeft = light(PhArrowLeft);
export const ArrowRight = light(PhArrowRight);
export const ArrowUp = light(PhArrowUp);
export const ChevronDown = light(CaretDown);
export const Maximize2 = light(ArrowsOut);
export const Menu = light(List);
export const PanelLeftClose = light(SidebarSimple);
export const RotateCcw = light(ArrowCounterClockwise);
export const X = light(PhX);

// Status
export const AlertCircle = light(WarningCircle);
export const Check = light(PhCheck);
export const Loader2 = light(CircleNotch);
export const LoaderCircle = light(CircleNotch);

// Files and actions
export const Copy = light(PhCopy);
export const ThumbsUp = light(PhThumbsUp);
export const ThumbsDown = light(PhThumbsDown);
export const FileCheck2 = light(SealCheck);
export const FileDown = light(FileArrowDown);
export const FileText = light(PhFileText);
export const Trash2 = light(Trash);
export const MoreHorizontal = light(DotsThree);
export const Pencil = light(PencilSimple);
export const Pin = light(PushPin);
export const Upload = light(UploadSimple);
export const UploadCloud = light(CloudArrowUp);

// Research and chat
export const History = light(ClockCounterClockwise);
export const MessageSquare = light(ChatText);
export const MessageSquarePlus = light(NotePencil);
export const Search = light(MagnifyingGlass);
export const SearchCheck = light(ListMagnifyingGlass);

// Knowledge base and navigation
export const Activity = light(Pulse);
export const BookOpen = light(PhBookOpen);
export const BriefcaseBusiness = light(Briefcase);
export const Building2 = light(Buildings);
export const Database = light(PhDatabase);
export const Factory = light(PhFactory);
export const Landmark = light(Bank);
export const ShieldCheck = light(PhShieldCheck);
export const Waypoints = light(Path);

// Product marks. These replace the AI tells (sparkles, a circuit brain, a stack of layers).
/**
 * Bridge's mark: an EBITDA bridge in four steps (start, two lifts, the result). PE's most familiar
 * chart, drawn as a shape so it reads at 12px. Brand asset #2 beside the operator "2"; see DESIGN.md.
 */
export function BridgeMark({ size = 16, weight, strokeWidth, color = "currentColor", ...props }: IconProps) {
  void weight;
  void strokeWidth;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} focusable="false" {...(props as React.SVGProps<SVGSVGElement>)}>
      <rect x="2.5" y="13" width="4" height="8.5" rx="0.6" />
      <rect x="7.5" y="9" width="4" height="4" rx="0.6" />
      <rect x="12.5" y="5.5" width="4" height="3.5" rx="0.6" />
      <rect x="17.5" y="3" width="4" height="18.5" rx="0.6" />
    </svg>
  );
}
/** Kept for existing imports: the product mark is the bridge. */
export const ResearchMark = BridgeMark;
/** A research report or answer. */
export const ReportMark = light(FileMagnifyingGlass);
/** AI for PE is framed as orientation. */
export const CompassMark = light(Compass);
