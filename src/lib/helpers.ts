import { ImageSourcePropType } from 'react-native';

export const formatBytes = (bytes?: string | number | null): string => {
  if (bytes === undefined || bytes === null || bytes === '') return '0 MB';
  const b = typeof bytes === 'string' ? parseInt(bytes, 10) : bytes;
  if (isNaN(b) || b <= 0) return '0 MB';
  if (b >= 1024 * 1024 * 1024) {
    return `${(b / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  return `${Math.floor(b / (1024 * 1024))} MB`;
};

export const cleanDisplayName = (name?: string | null, fallback = 'MikroTik'): string => {
  if (!name) return fallback;
  const trimmed = String(name).trim();
  return trimmed.length > 0 ? trimmed : fallback;
};

export const getRouterAsset = (router?: { model?: string; name?: string } | null): ImageSourcePropType | null => {
  const model = (router?.model || '').toLowerCase();
  const name = (router?.name || '').toLowerCase();
  if (model.includes('l009') || name.includes('l009')) {
    return require('../../assets/routers/l009.png');
  }
  if (model.includes('hap') || name.includes('hap') || model.includes('ax')) {
    return require('../../assets/routers/hap_ax2.png');
  }
  return require('../../assets/routers/hap_ax2.png');
};

export const formatRelativeAge = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  const ts = Date.parse(dateStr);
  if (isNaN(ts)) return dateStr;
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return 'just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
};

export const formatCurrency = (val: number): string => {
  if (isNaN(val) || val === 0) return '$0';
  const absVal = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (absVal >= 1_000_000) {
    const num = absVal / 1_000_000;
    return `${sign}$${num % 1 === 0 ? num.toFixed(0) : num.toFixed(1)}M`;
  }
  if (absVal >= 1_000) {
    const num = absVal / 1_000;
    const formatted = num >= 10 ? num.toFixed(0) : num % 1 === 0 ? num.toFixed(0) : num.toFixed(1);
    return `${sign}$${formatted}k`;
  }
  if (absVal >= 100) return `${sign}$${Math.round(absVal)}`;
  if (absVal % 1 === 0) return `${sign}$${absVal.toFixed(0)}`;
  return `${sign}$${absVal.toFixed(2)}`;
};

export const formatDurationSeconds = (seconds?: number | null): string => {
  if (seconds == null || isNaN(seconds) || seconds <= 0) return '';
  const totalMins = Math.floor(seconds / 60);
  const days = Math.floor(totalMins / (60 * 24));
  const hrs = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return hrs > 0 ? `${days}d ${hrs}h` : `${days}d`;
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  if (mins > 0) return `${mins}m`;
  return `${Math.floor(seconds)}s`;
};
