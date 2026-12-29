// 展示层主题开关：pixel（深色像素）/ pixel-light（浅色像素）/ classic（常规浅色）/
// newspaper（复古报刊）。只切换样式表与 <html data-ui>，不碰任何联赛数据或存档 key。

import { el } from './ui.js';

export const THEME_KEY = 'efootball-ui:theme';
export const THEMES = ['pixel', 'pixel-light', 'classic', 'newspaper'];
// 默认主题：给 upstream 提 PR 时保持常规浅色；线上展示站可单独改成 pixel。
export const DEFAULT_THEME = 'classic';

// 两种像素主题共用同一套像素样式表，浅色像素额外加载 theme-light.css 做覆盖；
// 常规与复古报刊共用 styles.css 作为布局基础，报刊主题额外加载 newspaper.css。
const PIXEL_THEMES = ['pixel', 'pixel-light'];

const THEME_LABELS = {
  pixel: '深色像素',
  'pixel-light': '浅色像素',
  classic: '常规风格',
  newspaper: '复古报刊',
};

const THEME_COLORS = {
  pixel: '#101820',
  'pixel-light': '#f2ebdb',
  classic: '#eaeff8',
  newspaper: '#f4ebd8',
};

export function getTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return THEMES.includes(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : DEFAULT_THEME;
  document.documentElement.dataset.ui = next;
  document.documentElement.dataset.theme = next;
  const isPixel = PIXEL_THEMES.includes(next);
  for (const link of document.querySelectorAll('link[data-pixel-theme]')) {
    link.disabled = !isPixel;
  }
  const colorScheme = next === 'pixel' ? 'dark' : 'light';
  document.documentElement.style.colorScheme = colorScheme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_COLORS[next]);
  }
  return next;
}

export function setTheme(theme) {
  const next = applyTheme(theme);
  try {
    window.localStorage.setItem(THEME_KEY, next);
  } catch {
    // 无痕模式等场景下只切换当前页面，不持久化。
  }
  return next;
}

// 右上角的风格选择器：四种风格并排，点哪个就切到哪个，不用逐个轮换。
export function createThemePicker(onChange = null) {
  const picker = el('div', {
    className: 'ui-theme-picker',
    role: 'group',
    'aria-label': '界面风格',
  });

  const options = THEMES.map((theme) => {
    const option = el('button', {
      className: 'ui-theme-option',
      type: 'button',
      title: `切换到${THEME_LABELS[theme]}`,
      text: THEME_LABELS[theme],
      onClick: () => {
        if (getTheme() === theme) return;
        setTheme(theme);
        // 队徽、外壳与图表等按主题选源的节点需要重绘一次；CSS 本身会立即生效。
        onChange?.();
        // 重绘后把焦点落回新界面里的同一个选项，键盘操作不会丢位置。
        const fresh = document.querySelector(`.ui-theme-option[data-theme="${theme}"]`);
        (fresh ?? option).focus?.();
      },
    });
    option.setAttribute('data-theme', theme);
    return { theme, option };
  });

  const paint = () => {
    const current = getTheme();
    for (const { theme, option } of options) {
      const active = theme === current;
      option.classList.toggle('is-active', active);
      option.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  };

  picker.append(...options.map((item) => item.option));
  paint();
  return picker;
}
