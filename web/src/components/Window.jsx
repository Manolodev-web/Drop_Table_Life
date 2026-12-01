import { useState, useRef, useEffect } from 'preact/hooks';

const MENUBAR_H = 28;

export default function Window({
  appId,
  title,
  isActive,
  zIndex,
  scenario = 1,
  onClose,
  onFocus,
  onMinimize,
  defaultSize,
  children,
}) {
  const seed = appId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const [pos, setPos] = useState({ x: 48 + (seed % 96), y: 44 + (seed % 52) });
  const [size] = useState(defaultSize || { w: 640, h: 460 });
  const [maximized, setMaximized] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const windowRef = useRef(null);

  const isLight = scenario === 1;

  const handleTitleMouseDown = (e) => {
    if (e.target.closest('.window-controls')) return;
    onFocus?.();
    if (maximized) return;
    setIsDragging(true);
    const rect = windowRef.current.getBoundingClientRect();
    dragOffset.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  useEffect(() => {
    if (!isDragging) return;
    const move = (e) => {
      const nextX = e.clientX - dragOffset.current.x;
      const nextY = Math.max(MENUBAR_H, e.clientY - dragOffset.current.y);
      setPos({ x: nextX, y: nextY });
    };
    const up = () => setIsDragging(false);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [isDragging]);

  const style = maximized
    ? { left: 8, right: 8, top: MENUBAR_H + 6, bottom: 78, width: 'auto', height: 'auto', zIndex }
    : { left: pos.x, top: pos.y, width: size.w, height: size.h, zIndex };

  const containerClass = isLight
    ? `window-enter absolute max-w-[95vw] max-h-[86vh] flex flex-col overflow-hidden rounded-2xl light-glass transition-shadow duration-150 ${
        isActive
          ? 'shadow-[0_30px_70px_-15px_rgba(0,0,0,0.5),0_0_0_1px_rgba(0,0,0,0.08)]'
          : 'shadow-[0_20px_50px_-12px_rgba(0,0,0,0.4),0_0_0_1px_rgba(0,0,0,0.06)]'
      }`
    : `window-enter absolute max-w-[95vw] max-h-[86vh] flex flex-col overflow-hidden rounded-[10px] bg-[#1e1e1e]/85 backdrop-blur-2xl backdrop-saturate-150 border transition-shadow duration-150 ${
        isActive
          ? 'border-white/[0.12] shadow-[0_24px_64px_-8px_rgba(0,0,0,0.65),0_0_0_0.5px_rgba(0,0,0,0.75)]'
          : 'border-white/[0.08] shadow-[0_10px_30px_-6px_rgba(0,0,0,0.5),0_0_0_0.5px_rgba(0,0,0,0.65)]'
      }`;

  // Semáforo: gris cuando la ventana está inactiva; recupera color al hover del grupo
  const lightBase =
    'w-3 h-3 rounded-full flex items-center justify-center border border-black/[0.14] transition-colors';

  return (
    <div
      ref={windowRef}
      onMouseDown={() => onFocus?.()}
      class={containerClass}
      style={style}
    >
      {/* Barra de título */}
      <div
        onMouseDown={handleTitleMouseDown}
        onDblClick={() => setMaximized((m) => !m)}
        class={`relative flex items-center px-[13px] cursor-default select-none shrink-0 ${
          isLight
            ? 'h-11 border-b border-black/[0.06]'
            : `h-7 border-b border-black/40 ${
                isActive ? 'bg-[#2d2d2f]/80' : 'bg-[#252527]/80'
              }`
        }`}
      >
        {/* Semáforos */}
        <div class="group/tl flex items-center gap-2 window-controls z-10">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onClose?.(); }}
            class={`${lightBase} ${
              isActive ? 'bg-[#ff5f57]' : 'bg-white/20 group-hover/tl:bg-[#ff5f57]'
            }`}
            title="Cerrar"
            aria-label="Cerrar ventana"
          >
            <svg class="traffic-glyph w-[8px] h-[8px] text-[#4d0000]" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
              <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onMinimize?.(); }}
            class={`${lightBase} ${
              isActive ? 'bg-[#febc2e]' : 'bg-white/20 group-hover/tl:bg-[#febc2e]'
            }`}
            title="Minimizar"
            aria-label="Minimizar ventana"
          >
            <svg class="traffic-glyph w-[8px] h-[8px] text-[#5c3c00]" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
              <path d="M2 5h6" />
            </svg>
          </button>

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setMaximized((m) => !m); }}
            class={`${lightBase} ${
              isActive ? 'bg-[#28c840]' : 'bg-white/20 group-hover/tl:bg-[#28c840]'
            }`}
            title={maximized ? 'Restaurar' : 'Maximizar'}
            aria-label={maximized ? 'Restaurar ventana' : 'Maximizar ventana'}
          >
            <svg class="traffic-glyph w-[8px] h-[8px] text-[#004d0f]" viewBox="0 0 10 10" fill="currentColor">
              {maximized ? (
                <path d="M5.4 5.4H2V2zM4.6 4.6H8V8z" />
              ) : (
                <path d="M2 2h3.4L2 5.4zM8 8H4.6L8 4.6z" />
              )}
            </svg>
          </button>
        </div>

        {/* Título centrado */}
        <span
          class={`text-[13px] font-medium tracking-[-0.01em] absolute left-1/2 -translate-x-1/2 pointer-events-none truncate max-w-[60%] ${
            isLight
              ? isActive ? 'text-neutral-600' : 'text-neutral-400'
              : isActive ? 'text-white/[0.85]' : 'text-white/[0.45]'
          }`}
        >
          {title}
        </span>
      </div>

      {/* Contenido */}
      <div class={`flex-1 overflow-auto ${isLight ? 'light-scroll' : ''}`}>
        {children}
      </div>
    </div>
  );
}