import type { ScreenPoint } from '@shared/ipc';
import type { DesktopSettings } from '@shared/desktop';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export const AVATAR_SIZE = { width: 240, height: 320 } as const;
export type AvatarScale = DesktopSettings['avatarScale'];

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function parseAvatarBounds(raw: unknown): Rect | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { x, y, width, height } = raw as Record<string, unknown>;
  if (!isIntegerInRange(x, -100_000, 100_000) || !isIntegerInRange(y, -100_000, 100_000) ||
      !isIntegerInRange(width, 1, 4096) || !isIntegerInRange(height, 1, 4096)) return null;
  return { x, y, width, height };
}

export function sameBounds(a: Rect | null, b: Rect): boolean {
  return !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function contains(area: Rect, point: ScreenPoint): boolean {
  return (
    point.x >= area.x &&
    point.x < area.x + area.width &&
    point.y >= area.y &&
    point.y < area.y + area.height
  );
}

function distanceSq(area: Rect, point: ScreenPoint): number {
  const dx = Math.max(area.x - point.x, 0, point.x - (area.x + area.width));
  const dy = Math.max(area.y - point.y, 0, point.y - (area.y + area.height));
  return dx * dx + dy * dy;
}

/** Work area containing the point, or the nearest one. */
export function pickWorkArea(workAreas: readonly Rect[], point: ScreenPoint): Rect | null {
  if (workAreas.length === 0) return null;
  const hit = workAreas.find((area) => contains(area, point));
  if (hit) return hit;
  return [...workAreas].sort((a, b) => distanceSq(a, point) - distanceSq(b, point))[0] ?? null;
}

export function clampToArea(position: ScreenPoint, size: Size, area: Rect): ScreenPoint {
  const maxX = area.x + Math.max(area.width - size.width, 0);
  const maxY = area.y + Math.max(area.height - size.height, 0);
  return {
    x: Math.round(Math.min(Math.max(position.x, area.x), maxX)),
    y: Math.round(Math.min(Math.max(position.y, area.y), maxY)),
  };
}

/**
 * New window position while dragging: the window follows the pointer delta
 * and stays fully inside the work area of the display under the pointer.
 */
export function computeDragPosition(
  windowStart: ScreenPoint,
  pointerStart: ScreenPoint,
  pointerNow: ScreenPoint,
  size: Size,
  workAreas: readonly Rect[],
): ScreenPoint {
  const target = {
    x: windowStart.x + (pointerNow.x - pointerStart.x),
    y: windowStart.y + (pointerNow.y - pointerStart.y),
  };
  const area = pickWorkArea(workAreas, pointerNow);
  return area ? clampToArea(target, size, area) : target;
}

/** Default spot: bottom-right corner of the primary work area with a margin. */
export function defaultAvatarPosition(size: Size, workArea: Rect, margin = 24): ScreenPoint {
  return clampToArea(
    {
      x: workArea.x + workArea.width - size.width - margin,
      y: workArea.y + workArea.height - size.height - margin,
    },
    size,
    workArea,
  );
}

/** Electron screen rectangles and persisted bounds are in device-independent pixels. */
export function restoreAvatarBounds(
  saved: Rect | null,
  scale: AvatarScale,
  areas: readonly Rect[],
  primary: Rect,
): Rect {
  const center = saved && { x: saved.x + saved.width / 2, y: saved.y + saved.height / 2 };
  const area = (center && pickWorkArea(areas, center)) ?? primary;
  const ratio = Math.min(scale / 100, area.width / AVATAR_SIZE.width, area.height / AVATAR_SIZE.height);
  const size = {
    width: Math.max(1, Math.floor(AVATAR_SIZE.width * ratio)),
    height: Math.max(1, Math.floor(AVATAR_SIZE.height * ratio)),
  };
  const position = saved ? clampToArea(saved, size, area) : defaultAvatarPosition(size, area);
  return { ...position, ...size };
}
