import {
  Camera,
  Check,
  CheckCircle,
  Clock,
  Crosshair,
  Cube,
  DropSlash,
  Globe,
  GlobeHemisphereWest,
  LightningSlash,
  MapPin,
  MapTrifold,
  Megaphone,
  MoonStars,
  PencilSimple,
  Planet,
  Plus,
  Stack,
  Trash,
  Users,
  X,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";

/** Íconos de la interfaz: Phosphor (MIT), siempre en peso duotono para que todo sea coherente. */
const ICONS = {
  water: DropSlash,
  power: LightningSlash,
  restored: CheckCircle,
  check: Check,
  checkCircle: CheckCircle,
  pin: MapPin,
  locate: Crosshair,
  globe: GlobeHemisphereWest,
  lang: Globe,
  cube: Cube,
  map2d: MapTrifold,
  satellite: Planet,
  night: MoonStars,
  users: Users,
  plus: Plus,
  close: X,
  edit: PencilSimple,
  trash: Trash,
  camera: Camera,
  clock: Clock,
  layers: Stack,
  megaphone: Megaphone,
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof ICONS;

export default function Icon({
  name,
  size = 18,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const C = ICONS[name];
  return <C size={size} weight="duotone" aria-hidden className={`shrink-0 ${className}`} />;
}
