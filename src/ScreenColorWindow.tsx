import { useEffect, useRef } from 'react';

export default function ScreenColorWindow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const desktop = window.desktop;
  useEffect(() => {
    let active = true;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') desktop?.finishScreenColor(null); };
    window.addEventListener('keydown', escape);
    void desktop?.getScreenColorImage().then(src => {
      if (!src || !active) return;
      const image = new Image();
      image.onload = () => {
        const canvas = canvasRef.current;
        if (!active || !canvas) return;
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d', { willReadFrequently: true })?.drawImage(image, 0, 0);
        canvas.dataset.ready = 'true';
      };
      image.onerror = () => { if (active) desktop.finishScreenColor(null); };
      image.src = src;
    }).catch(() => desktop.finishScreenColor(null));
    return () => { active = false; window.removeEventListener('keydown', escape); };
  }, [desktop]);

  return <main className="screen-color-surface" onContextMenu={event => {
    event.preventDefault();
    desktop?.finishScreenColor(null);
  }}>
    <canvas ref={canvasRef} aria-label="点选屏幕颜色" onClick={event => {
      const canvas = event.currentTarget;
      if (canvas.dataset.ready !== 'true') return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.min(canvas.width - 1, Math.floor((event.clientX - rect.left) * canvas.width / rect.width));
      const y = Math.min(canvas.height - 1, Math.floor((event.clientY - rect.top) * canvas.height / rect.height));
      const rgb = canvas.getContext('2d')?.getImageData(x, y, 1, 1).data;
      if (rgb) desktop?.finishScreenColor('#' + Array.from(rgb.slice(0, 3), byte => byte.toString(16).padStart(2, '0')).join(''));
    }} />
    <span>点选屏幕颜色 · Esc 取消</span>
  </main>;
}
