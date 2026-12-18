'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export function SplashScreen() {
  const [show, setShow] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!show) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const W = () => window.innerWidth;
    const H = () => window.innerHeight;
    const cx = () => W() / 2;
    const cy = () => H() / 2 - 18;

    // Dense golden particle swarm converging toward the logo
    const COUNT = 1800;
    const particles = Array.from({ length: COUNT }, () => {
      const angle = Math.random() * Math.PI * 2;
      const dist = 60 + Math.random() * Math.max(W(), H()) * 0.65;
      const colors = ['#FDE68A', '#F5D061', '#D4AF37', '#B8860B', '#FEF08A'];
      return {
        x: cx() + Math.cos(angle) * dist,
        y: cy() + Math.sin(angle) * dist,
        angle,
        dist,
        speed: 0.018 + Math.random() * 0.032,
        pull: 0.962 + Math.random() * 0.025,
        size: 0.8 + Math.random() * 2.1,
        alpha: 0.35 + Math.random() * 0.65,
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    });

    const startTime = performance.now();

    const render = (now: number) => {
      const elapsed = now - startTime;
      ctx.fillStyle = 'rgba(8, 7, 5, 0.28)';
      ctx.fillRect(0, 0, W(), H());

      const centerX = cx();
      const centerY = cy();

      for (let i = 0; i < COUNT; i++) {
        const p = particles[i];
        p.angle += p.speed;
        // Converge inward during first 1.5s, then shimmer around logo
        const targetDist = elapsed < 1500 ? p.dist * p.pull : 38 + (p.dist % 95);
        p.dist = elapsed < 1500 ? Math.max(12, targetDist) : p.dist + (targetDist - p.dist) * 0.05;

        p.x = centerX + Math.cos(p.angle) * p.dist;
        p.y = centerY + Math.sin(p.angle) * p.dist;

        ctx.globalAlpha = p.alpha * (elapsed < 200 ? elapsed / 200 : 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    const timer = setTimeout(() => setShow(false), 2300);

    return () => {
      cancelAnimationFrame(animId);
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
    };
  }, [show]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          onClick={() => setShow(false)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, filter: 'blur(12px)', transition: { duration: 0.55, ease: 'easeOut' } }}
          className="fixed inset-0 z-[9998] bg-[#080705] flex flex-col items-center justify-center overflow-hidden select-none"
        >
          {/* Particle Canvas */}
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

          {/* Center Logo: starts blurred in particle storm, sharpens & blends into black */}
          <motion.div
            initial={{ scale: 0.65, opacity: 0, filter: 'blur(26px)' }}
            animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
            transition={{ duration: 1.15, delay: 0.25, ease: 'easeOut' }}
            className="relative z-10 flex flex-col items-center text-center"
          >
            <div className="relative flex items-center justify-center">
              <div className="absolute w-52 h-52 rounded-full bg-amber-500/20 blur-3xl animate-pulse" />
              <div className="relative w-36 h-36 flex items-center justify-center">
                <img
                  src="/naxmeet-icon.png"
                  alt="NAXMEET"
                  className="w-full h-full object-contain drop-shadow-[0_0_24px_rgba(212,175,55,0.45)]"
                />
              </div>
            </div>

            <motion.p
              initial={{ opacity: 0, y: 10, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.7, delay: 0.85 }}
              className="mt-4 text-xs font-semibold tracking-[0.38em] text-amber-300/85 uppercase"
            >
              NAXMEET
            </motion.p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
