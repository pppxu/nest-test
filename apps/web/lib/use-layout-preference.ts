'use client';

import { useCallback, useEffect, useState } from 'react';

export type AdminLayout = 'top' | 'side';

const STORAGE_KEY = 'admin-lab:layout';
// 先让导航条淡出到透明，再切换布局，避免位置跳变被看见
const SWITCH_FADE_MS = 120;

function readSaved(): AdminLayout {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'side' ? 'side' : 'top';
  } catch {
    return 'top';
  }
}

export function useLayoutPreference() {
  const [layout, setLayout] = useState<AdminLayout>('top');
  const [switching, setSwitching] = useState(false);

  // 首次挂载时读取本地偏好，这次不播放切换动画
  useEffect(() => {
    setLayout(readSaved());
  }, []);

  const toggle = useCallback(() => {
    if (switching) {
      return;
    }
    setSwitching(true);
    window.setTimeout(() => {
      const next: AdminLayout = layout === 'top' ? 'side' : 'top';
      setLayout(next);
      setSwitching(false);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // 隐私模式等场景下写不进去，只影响下次打开时的记忆
      }
    }, SWITCH_FADE_MS);
  }, [layout, switching]);

  return { layout, switching, toggle };
}
