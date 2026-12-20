import {
  Briefcase,
  Camera,
  Globe,
  MapPin,
  Megaphone,
  PinIcon,
  Play,
  Search,
  Share2,
  ThumbsUp,
  AtSign,
  type LucideIcon,
} from "lucide-react";
import type { Platform } from "@/generated/prisma/enums";
import { PLATFORM_LABELS } from "@/server/domain/task/codes";

// Generic Lucide glyphs (no third-party brand marks).
const MAP: Record<Platform, LucideIcon> = {
  INSTAGRAM: Camera,
  FACEBOOK: ThumbsUp,
  LINKEDIN: Briefcase,
  YOUTUBE: Play,
  X: AtSign,
  PINTEREST: PinIcon,
  GOOGLE_BUSINESS: MapPin,
  META_ADS: Megaphone,
  GOOGLE_ADS: Search,
  WEBSITE: Globe,
  OTHER: Share2,
};

export function PlatformIcon({
  platform,
  className = "size-3.5",
}: {
  platform: Platform;
  className?: string;
}) {
  const Icon = MAP[platform];
  return <Icon className={className} aria-label={PLATFORM_LABELS[platform]} />;
}
