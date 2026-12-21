"use client";

import { gsap } from "gsap";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function usePageMotion<T extends HTMLElement>() {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !window.matchMedia) return;

    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", context => {
      const enter = {
        opacity: 0.15, y: 14, duration: 0.48, ease: "power3.out",
        clearProps: "opacity,transform",
      };
      const timeline = gsap.timeline({ defaults: enter });
      const reveal = (selector: string, at: number, options: gsap.TweenVars = {}) => {
        const targets = root.querySelectorAll(selector);
        if (targets.length) timeline.from(targets, { stagger: 0.055, ...options }, at);
      };

      reveal("header > div:first-child", 0, { y: -8 });
      reveal(".intro-copy > *", 0.04);
      reveal(".intro-art img", 0.06, {
        rotationY: -14, transformPerspective: 900, scale: 0.94, duration: 0.85,
      });
      reveal(".intro-art .score", 0.28);
      reveal(".score i", 0.44, { scaleX: 0, y: 0, duration: 1.15, ease: "power2.inOut" });
      reveal(".intro-art .paid", 1.08);
      reveal("#home li", 0.38);
      reveal("[id^='role-tab-']", 0.12);
      reveal("#siws-auth-btn", 0.25);
      reveal(".desk-rail .desk-group a", 0, { x: -8, y: 0, stagger: 0.025 });
      reveal(".desk-heading, .desk-wallet", 0.06);

      // Leave server-rendered content visible until it enters the viewport.
      if (!("IntersectionObserver" in window)) return;
      const observer = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          observer.unobserve(target);
          const items = target.matches("[data-reveal-group], footer .crypto-container")
            ? Array.from(target.children) : [target];
          context.add(() => {
            gsap.from(items, { ...enter, opacity: 0.4, stagger: 0.07 });
          });
        }
      });
      root.querySelectorAll("[data-reveal], [data-reveal-group], footer .crypto-container")
        .forEach(element => observer.observe(element));
      return () => observer.disconnect();
    });

    return () => media.revert();
  }, []);

  return ref;
}

export function LandingShell({ children }: { children: ReactNode }) {
  const ref = usePageMotion<HTMLDivElement>();
  return <div ref={ref} className="site-shell bg-surface">{children}</div>;
}
