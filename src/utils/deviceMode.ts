export type DeviceMode = 'desktop' | 'tablet' | 'phone';

export const DEVICE_MODE_STORAGE_KEY = 'scholars_preferred_device_mode';

export const DEVICE_MODE_META: Record<
  DeviceMode,
  {
    id: DeviceMode;
    label: string;
    shortLabel: string;
    recommended?: boolean;
    summary: string;
    lockNote: string;
  }
> = {
  desktop: {
    id: 'desktop',
    label: 'Desktop / Laptop (System)',
    shortLabel: 'Desktop Mode',
    recommended: true,
    summary: 'Recommended for the full official JAMB UTME simulation with 8-key keyboard shortcuts & side question grid.',
    lockNote: 'Locks this single account to 1 Desktop / Laptop system.',
  },
  tablet: {
    id: 'tablet',
    label: 'Tablet Mode',
    shortLabel: 'Tablet Mode',
    summary: 'Fitted for iPad & Android tablets in portrait or landscape with large touch options and pop-out grid.',
    lockNote: 'Locks this single account to 1 Tablet device.',
  },
  phone: {
    id: 'phone',
    label: 'Phone Mode',
    shortLabel: 'Phone Mode',
    summary: 'Cleanly fitted for iPhone & Android screens with swipe gestures, compact top bar, and one-handed navigation.',
    lockNote: 'Locks this single account strictly to 1 Phone.',
  },
};

export function normalizeDeviceMode(value?: string | null): DeviceMode | null {
  const clean = String(value || '').toLowerCase().trim();
  if (clean === 'desktop' || clean === 'system' || clean === 'laptop' || clean === 'pc') return 'desktop';
  if (clean === 'tablet' || clean === 'ipad') return 'tablet';
  if (clean === 'phone' || clean === 'mobile' || clean === 'iphone') return 'phone';
  return null;
}

/**
 * Classifies the actual physical hardware using screen short-edge dimension
 * and touch capabilities so rotating a phone portrait <-> landscape NEVER
 * misclassifies a phone as a tablet or desktop.
 */
export function detectHardwareDeviceMode(): DeviceMode {
  if (typeof window === 'undefined') return 'desktop';
  const shortEdge = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
  const longEdge = Math.max(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
  const hasTouch = (navigator?.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  const ua = (navigator?.userAgent || '').toLowerCase();
  const isPhoneUA = /iphone|ipod|android.*mobile|windows phone|blackberry/i.test(ua);

  if (isPhoneUA || (hasTouch && shortEdge <= 520)) {
    return 'phone';
  }
  if (hasTouch && (shortEdge <= 900 || /ipad|tablet|playbook|silk/i.test(ua)) && longEdge <= 1400) {
    return 'tablet';
  }
  return 'desktop';
}

export function getStoredDeviceMode(): DeviceMode | null {
  try {
    return normalizeDeviceMode(localStorage.getItem(DEVICE_MODE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function setStoredDeviceMode(mode: DeviceMode): void {
  try {
    localStorage.setItem(DEVICE_MODE_STORAGE_KEY, mode);
  } catch {}
}
