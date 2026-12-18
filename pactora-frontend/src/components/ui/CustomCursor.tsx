'use client';

import { useEffect, useRef, useState } from 'react';

export function CustomCursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [clicking, setClicking] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    let mouseX = -100;
    let mouseY = -100;
    let ringX = -100;
    let ringY = -100;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      if (!visible) setVisible(true);

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
      }

      const target = e.target as HTMLElement | null;
      const isInteractive = Boolean(
        target?.closest('a, button, input, select, textarea, [role="button"], label')
      );
      setHovering(isInteractive);
    };

    const onDown = () => setClicking(true);
    const onUp = () => setClicking(false);
    const onLeave = () => setVisible(false);
    const onEnter = () => setVisible(true);

    const tick = () => {
      ringX += (mouseX - ringX) * 0.22;
      ringY += (mouseY - ringY) * 0.22;
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
      cancelAnimationFrame(rafId);
    };
  }, [visible]);

  return (
    <>
      {/* Outer thin circle ring (matches screenshot) */}
      <div
        ref={ringRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-[9999] hidden md:block rounded-full transition-[width,height,border-color,opacity] duration-150 ease-out"
        style={{
          width: clicking ? 30 : hovering ? 46 : 38,
          height: clicking ? 30 : hovering ? 46 : 38,
          border: hovering ? '1.5px solid #D4AF37' : '1px solid rgba(245, 208, 97, 0.7)',
          boxShadow: hovering ? '0 0 14px rgba(212, 175, 55, 0.35)' : '0 0 6px rgba(0, 0, 0, 0.5)',
          opacity: visible ? 1 : 0,
        }}
      />
      {/* Inner solid red center dot (matches screenshot) */}
      <div
        ref={dotRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-[9999] hidden md:block rounded-full transition-[width,height,opacity] duration-100"
        style={{
          width: clicking ? 6 : 8,
          height: clicking ? 6 : 8,
          backgroundColor: '#B91C1C',
          border: '1px solid rgba(255, 255, 255, 0.85)',
          boxShadow: '0 0 6px rgba(185, 28, 28, 0.7)',
          opacity: visible ? 1 : 0,
        }}
      />
    </>
  );
}
